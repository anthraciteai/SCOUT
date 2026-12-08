"""Council gating: match-score threshold, company verification, and daily caps."""
from __future__ import annotations

from typing import Optional

from fastapi import HTTPException
from sqlmodel import Session, select

from ...config import settings
from ...identity import Identity, can_master_override, current_identity
from ...models import OpportunityMatch
from ...usage_meter import count_events
from ...vault import get_vault


def _topic_match_score(session: Session, topic_id: str, resume_id: Optional[int]) -> Optional[float]:
    row = None
    if resume_id is not None:
        row = session.exec(
            select(OpportunityMatch)
            .where(OpportunityMatch.topic_id == topic_id)
            .where(OpportunityMatch.resume_id == resume_id)
            .order_by(OpportunityMatch.created_at.desc())
        ).first()
    if row is None:
        row = session.exec(
            select(OpportunityMatch)
            .where(OpportunityMatch.topic_id == topic_id)
            .order_by(OpportunityMatch.created_at.desc())
        ).first()
    return float(row.score) if row is not None else None


def _enforce_council_policy(session: Session, req, resume_id: Optional[int]) -> dict:
    ident = current_identity()
    if not ident:
        return {"gate_enabled": False}
    if not settings.council_gate_enabled:
        return {
            "gate_enabled": False,
            "reason": "gate disabled by config",
            "override": can_master_override(ident),
            "roles": ident.roles,
        }
    override = can_master_override(ident)
    prof = get_vault().read_json(f"companies/{ident.company_id}/profile.json") or {}
    vstate = str(prof.get("verification_status") or "pending_manual_review")
    if vstate != "verified" and not override:
        raise HTTPException(
            status_code=403,
            detail=(
                f"Company verification status is '{vstate}'. Full council is blocked "
                "until manual CAGE verification is complete."
            ),
        )
    threshold = float(settings.council_min_score)
    blocked: list[dict] = []
    for tid in req.topic_ids:
        score = _topic_match_score(session, tid, resume_id)
        if score is None:
            if not override:
                blocked.append({"topic_id": tid, "score": None, "threshold": threshold})
            continue
        if score < threshold and not override:
            blocked.append({"topic_id": tid, "score": score, "threshold": threshold})

    if blocked:
        b = blocked[0]
        raise HTTPException(
            status_code=403,
            detail=(
                f"Council requires match score >= {threshold:.0f}. "
                f"Topic {b['topic_id']} score={b['score']} is below threshold. "
                "Ask an admin with Master/user_Master/super_admin role to run override."
            ),
        )
    return {
        "gate_enabled": True,
        "threshold": threshold,
        "override": override,
        "roles": ident.roles,
        "verification_status": vstate,
    }


def _enforce_council_caps(ident: Optional[Identity]) -> None:
    if not ident:
        return
    if settings.council_daily_user_cap > 0:
        used = count_events(op="council_run", company_id=ident.company_id, user_id=ident.user_id)
        if used >= settings.council_daily_user_cap:
            raise HTTPException(
                status_code=429,
                detail=f"Daily council cap reached for user ({used}/{settings.council_daily_user_cap}).",
            )
    if settings.council_daily_company_cap > 0:
        used = count_events(op="council_run", company_id=ident.company_id)
        if used >= settings.council_daily_company_cap:
            raise HTTPException(
                status_code=429,
                detail=f"Daily council cap reached for company ({used}/{settings.council_daily_company_cap}).",
            )
