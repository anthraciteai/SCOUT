"""Company-level endpoints: profile, mission, products, per-product build-prompts."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from ... import catalog
from ...identity import Identity, get_identity
from ...usage_meter import month_usage
from ...vault import get_vault
from ..analysis.policy import plan_limits
from ._common import _assert_company
from .products import (
    _coerce_profiles,
    _clean_keywords,
    _parse_products_md,
    _profiles_to_md,
    _slug,
)
from .schemas import ProductProfilesBody, TextBody

router = APIRouter(prefix="/api/org", tags=["org"])


def _groups(v, cid: str) -> list[dict]:
    found = {}
    for key in v.list_prefix(f"groups/{cid}/"):
        parts = key.split("/")
        if len(parts) < 4:
            continue
        gid = parts[2]
        found.setdefault(gid, {"group_id": gid, "members": [], "sbirs": []})
        if parts[-1] == "members.txt":
            found[gid]["members"] = v.lines(key)
        if parts[-1] == "sbir.txt":
            found[gid]["sbirs"] = v.lines(key)
    return list(found.values())


@router.get("/company")
def company(ident: Identity = Depends(get_identity), company_id: Optional[str] = None):
    v = get_vault()
    cid = _assert_company(ident, company_id)
    prof = v.read_json(f"companies/{cid}/profile.json") or {}
    return {
        "company_id": cid,
        "company_name": prof.get("company_name") or cid,
        "cage_code": prof.get("cage_code"),
        "verification_status": prof.get("verification_status") or "pending_manual_review",
        "mission": v.read_text(f"companies/{cid}/mission.txt"),
        "products": v.read_text(f"companies/{cid}/products.md"),
        "employees": v.roster(cid),
        "groups": _groups(v, cid),
        "sbirs": v.federated_sbirs(ident),
    }


@router.put("/company/mission")
def put_mission(body: TextBody, ident: Identity = Depends(get_identity)):
    cid = _assert_company(ident)
    v = get_vault()
    v.write_text(f"companies/{cid}/mission.txt", body.text)
    catalog.refresh_company_tags_from_vault(cid)
    for uid in v.company_employees(cid):
        catalog.refresh_resume_tags_from_bundle(uid, cid)
    return {"ok": True}


@router.put("/company/products")
def put_products(body: TextBody, ident: Identity = Depends(get_identity)):
    cid = _assert_company(ident)
    v = get_vault()
    v.write_text(f"companies/{cid}/products.md", body.text)
    catalog.refresh_company_tags_from_vault(cid)
    for uid in v.company_employees(cid):
        catalog.refresh_resume_tags_from_bundle(uid, cid)
    return {"ok": True}


@router.get("/company/usage")
def company_usage(ident: Identity = Depends(get_identity), company_id: Optional[str] = None, month: Optional[str] = None):
    """This month's plan, Council runs used, and LLM tokens / estimated USD."""
    cid = _assert_company(ident, company_id)
    usage = month_usage(cid, month)
    limits = plan_limits(cid)
    return {
        **usage,
        "plan": limits,
        "council_runs": int(usage["ops"].get("council_run") or 0),
    }


@router.get("/company/product-profiles")
def get_product_profiles(ident: Identity = Depends(get_identity), company_id: Optional[str] = None):
    """Structured per-product build-prompts. Migrates the legacy products.md on
    first read so existing orgs get a starting list to enrich."""
    cid = _assert_company(ident, company_id)
    v = get_vault()
    stored = v.read_json(f"companies/{cid}/products.json")
    profiles = _coerce_profiles(stored)
    if profiles is None:
        profiles = _parse_products_md(v.read_text(f"companies/{cid}/products.md"))
    return {"company_id": cid, "products": profiles}


@router.put("/company/product-profiles")
def put_product_profiles(body: ProductProfilesBody, ident: Identity = Depends(get_identity)):
    """Save the structured products. Also regenerates products.md (so display +
    tagging keep working) and re-tags the company/people so matching reflects the
    new per-product build-prompts immediately."""
    cid = _assert_company(ident)
    v = get_vault()
    profiles: list[dict] = []
    seen: set[str] = set()
    for p in body.products:
        name = (p.name or "").strip()
        if not name:
            continue
        pid = (p.id or "").strip() or _slug(name)
        while pid in seen:
            pid = f"{pid}-x"
        seen.add(pid)
        profiles.append(
            {
                "id": pid,
                "name": name,
                "summary": (p.summary or "").strip(),
                "prompt": (p.prompt or "").strip(),
                "keywords": _clean_keywords(p.keywords),
                "enabled": bool(p.enabled),
            }
        )
    limits = plan_limits(cid)
    enabled = sum(1 for p in profiles if p["enabled"])
    if limits["max_products"] > 0 and enabled > limits["max_products"]:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Your {limits['plan']} plan allows {limits['max_products']} active products; "
                f"{enabled} are enabled. Disable some or upgrade the plan."
            ),
        )
    v.write_json(f"companies/{cid}/products.json", {"products": profiles})
    v.write_text(f"companies/{cid}/products.md", _profiles_to_md(profiles))
    catalog.refresh_company_tags_from_vault(cid)
    for uid in v.company_employees(cid):
        catalog.refresh_resume_tags_from_bundle(uid, cid)
    return {"ok": True, "company_id": cid, "products": profiles}
