"""Resolve WHICH text to profile (me / employee / company) and persist it.

Pure profile extraction lives in profile_extract; this module owns the vault +
DB side effects of turning a Resume into a cached, tagged profile.
"""
from __future__ import annotations

import json
from datetime import datetime
from typing import Any, Optional

from sqlmodel import Session

from .. import catalog
from ..config import settings
from ..identity import current_identity
from ..models import Resume
from ..vault import get_vault
from .profile_extract import (
    canned_queries,
    extract_profile,
    fallback_profile,
    overlay_canned,
)


def profile_is_stale(resume: Resume) -> bool:
    if not resume.extract_json:
        return True
    if resume.extracted_at is None:
        return True
    if resume.updated_at and resume.extracted_at < resume.updated_at:
        return True
    return False


def _bundle_for(user_id: str, company_id: str) -> str:
    """ME + mission + products for a specific (user, company). Same layout as
    `Vault.bundle_resume` but without requiring the caller's identity."""
    v = get_vault()
    parts: list[str] = []
    me = v.read_text(f"users/{user_id}/me.md").strip()
    if me:
        parts.append(f"=== ME (this person — tools, jobs, stack) ===\n{me}")
    mission = v.read_text(f"companies/{company_id}/mission.txt").strip()
    products = v.read_text(f"companies/{company_id}/products.md").strip()
    company = "\n\n".join(p for p in (mission, products) if p)
    if company:
        parts.append(f"=== COMPANY / PRODUCTS ===\n{company}")
    return "\n\n".join(parts)


def _company_only_text(company_id: str) -> str:
    v = get_vault()
    mission = v.read_text(f"companies/{company_id}/mission.txt").strip()
    products = v.read_text(f"companies/{company_id}/products.md").strip()
    parts: list[str] = []
    if mission:
        parts.append(f"=== COMPANY MISSION ===\n{mission}")
    if products:
        parts.append(f"=== COMPANY / PRODUCTS ===\n{products}")
    return "\n\n".join(parts)


def _profile_source(
    resume: Resume,
    *,
    mode: str = "me",
    employee_id: Optional[str] = None,
    include_company: bool = True,
) -> tuple[str, str, dict[str, str]]:
    """Return (llm_text, tag_text, breakdown).

    Modes:
      - "me"        : signed-in user's bundle (their ME + company).
      - "employee"  : a specific coworker's bundle (their ME + company).
      - "company"   : just the company pack, no personal ME.

    `include_company=False` on "me" or "employee" trims to just the personal
    ME text — useful for "rank me as-if I had no company", eg a solo bid.
    """
    ident = current_identity()
    kind = (resume.kind or "company").lower()
    raw = resume.text or ""
    breakdown: dict[str, str] = {"kind": kind, "mode": mode, "include_company": include_company}
    v = get_vault()

    if mode == "company":
        cid = (ident.company_id if ident else None) or settings.default_company
        text = _company_only_text(cid)
        if text:
            breakdown["source"] = "company"
            breakdown["company_id"] = cid
            return text, text, breakdown
        breakdown["source"] = "raw"
        return raw, raw, breakdown

    if mode == "employee" and employee_id:
        uid = employee_id.strip().lower()
        cid = (ident.company_id if ident else None) or settings.default_company
        # Auth check — only same-company members can rank-as another employee.
        if ident and not v.exists(v.employee_key(cid, uid)):
            raise ValueError(f"{uid} is not in {cid}")
        text = _bundle_for(uid, cid) if include_company else v.read_text(f"users/{uid}/me.md").strip()
        if text:
            breakdown["source"] = "employee_bundle" if include_company else "employee_me"
            breakdown["company_id"] = cid
            breakdown["user_id"] = uid
            return text, text, breakdown
        breakdown["source"] = "raw"
        return raw, raw, breakdown

    # Default: "me" — signed-in user's own bundle.
    if ident and kind == "me":
        try:
            if include_company:
                bundle = v.bundle_resume(ident).strip()
            else:
                bundle = v.read_text(f"users/{ident.user_id}/me.md").strip() or raw
        except Exception:
            bundle = ""
        if bundle:
            breakdown["source"] = "bundle" if include_company else "me_only"
            breakdown["company_id"] = ident.company_id
            breakdown["user_id"] = ident.user_id
            return bundle, raw, breakdown
    breakdown["source"] = "raw"
    return raw, raw, breakdown


async def ensure_profile(
    session: Session,
    resume: Resume,
    force: bool = False,
    *,
    mode: str = "me",
    employee_id: Optional[str] = None,
    include_company: bool = True,
) -> dict[str, Any]:
    # Overrides ALWAYS force a re-extract because the cached profile came
    # from a different source text.
    override = mode != "me" or not include_company
    if not force and not override and not profile_is_stale(resume):
        try:
            return json.loads(resume.extract_json or "{}")
        except json.JSONDecodeError:
            pass
    llm_text, tag_text, breakdown = _profile_source(
        resume, mode=mode, employee_id=employee_id, include_company=include_company,
    )
    # Packs with explicit Scout queries skip the LLM so scheduled scans stay fast.
    if canned_queries(llm_text) and not force:
        profile = overlay_canned(llm_text, fallback_profile(llm_text))
    else:
        profile = overlay_canned(llm_text, await extract_profile(llm_text))
    profile["_source_breakdown"] = breakdown
    resume.extract_json = json.dumps(profile)
    resume.extracted_at = datetime.utcnow()
    session.add(resume)
    session.commit()
    session.refresh(resume)
    ident = current_identity()
    phrases = {
        "phrases": list(profile.get("phrases") or profile.get("keywords") or []),
        "kinds": {},
        "source": profile.get("_source") or "",
    }
    try:
        if (resume.kind or "company") == "me" and ident:
            # Store the bundled tags under this user's resume version so
            # score_catalog_row's side_phrases pick them up on every match.
            catalog.write_resume_tags(ident.user_id, phrases, tag_text, kind="me")
        else:
            cid = (ident.company_id if ident else None) or settings.default_company
            catalog.write_company_tags(cid, phrases)
    except Exception:
        pass
    return profile
