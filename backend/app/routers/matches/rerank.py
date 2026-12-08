"""GET /rerank/options — sources (company-mates + models) for the rerank dialog."""
from __future__ import annotations

from fastapi import APIRouter

from ...identity import current_identity
from ...llm_override import rerank_model_options
from ...vault import get_vault

router = APIRouter(prefix="/api/matches", tags=["matches"])


@router.get("/rerank/options")
def rerank_options():
    """Sources the user can pick from in the rerank dialog. Company-mates only."""
    ident = current_identity()
    v = get_vault()
    if not ident:
        return {"identity": None, "you": None, "coworkers": [], "company_id": None}
    cid = ident.company_id
    coworkers = []
    for uid in v.company_employees(cid):
        if uid == ident.user_id:
            continue
        display = v.read_text(f"users/{uid}/display_name.txt").strip() or uid
        me_chars = len(v.read_text(f"users/{uid}/me.md") or "")
        coworkers.append(
            {
                "user_id": uid,
                "display_name": display,
                "me_chars": me_chars,
                "has_resume": me_chars > 0,
            }
        )
    you_display = v.read_text(f"users/{ident.user_id}/display_name.txt").strip() or ident.user_id
    you_chars = len(v.read_text(f"users/{ident.user_id}/me.md") or "")
    models = rerank_model_options(ident)
    return {
        "identity": {"user_id": ident.user_id, "company_id": cid},
        "company_id": cid,
        "you": {
            "user_id": ident.user_id,
            "display_name": you_display,
            "me_chars": you_chars,
            "has_resume": you_chars > 0,
        },
        "coworkers": sorted(coworkers, key=lambda c: c["display_name"].lower()),
        "company": {
            "mission_chars": len(v.read_text(f"companies/{cid}/mission.txt") or ""),
            "product_chars": len(v.read_text(f"companies/{cid}/products.md") or ""),
        },
        **models,
    }
