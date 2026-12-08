"""POST /{topic_id}/reason — fill (and cache) one match's LLM 'why match' line."""
from __future__ import annotations

import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from ...db import get_session
from ...identity import current_identity
from ...matcher import explain_match_reason, norm_llm_key
from ...models import OpportunityMatch, Resume
from ...usage_meter import record_event
from .payload import _profile_from_resume
from .scans import _latest_scan, _scan_llm_key

router = APIRouter(prefix="/api/matches", tags=["matches"])


@router.post("/{topic_id}/reason")
async def match_reason(
    topic_id: str,
    force: bool = False,
    llm_model: Optional[str] = None,
    session: Session = Depends(get_session),
):
    """LLM reason for one match. Re-rank writes these for the top hits;
    opening a card that doesn't have one yet fills it in and stores it."""
    rows = session.exec(
        select(OpportunityMatch).where(OpportunityMatch.topic_id == topic_id)
    ).all()
    row: Optional[OpportunityMatch] = None
    if llm_model is not None:
        want = norm_llm_key(llm_model)
        row = next(
            (r for r in rows if norm_llm_key(getattr(r, "llm_model", None) or "") == want),
            None,
        )
    if row is None and rows:
        # Prefer the LLM from the latest overall scan when unspecified.
        latest = _latest_scan(session, rows[0].resume_id)
        if latest:
            want = _scan_llm_key(latest)
            row = next(
                (r for r in rows if norm_llm_key(getattr(r, "llm_model", None) or "") == want),
                None,
            )
        if row is None:
            row = rows[0]
    if not row:
        raise HTTPException(status_code=404, detail="No cached match for this topic. Run a scan first.")
    if row.llm_reason and not force:
        return {"topic_id": topic_id, "llm_reason": row.llm_reason}

    try:
        reasons = json.loads(row.reasons_json or "[]")
    except json.JSONDecodeError:
        reasons = []
    try:
        phrases = json.loads(row.tags_json or "[]")
    except json.JSONDecodeError:
        phrases = []
    try:
        topic = json.loads(row.raw_json or "{}")
    except json.JSONDecodeError:
        topic = {}
    if not isinstance(topic, dict):
        topic = {}
    resume: Optional[Resume] = session.get(Resume, row.resume_id) if row.resume_id else None
    reason = await explain_match_reason(
        {
            "topic": topic,
            "topic_id": row.topic_id,
            "score": row.score,
            "reasons": reasons if isinstance(reasons, list) else [],
            "phrases": phrases if isinstance(phrases, list) else [],
        },
        _profile_from_resume(resume),
    )
    if not reason:
        raise HTTPException(
            status_code=502,
            detail="The model did not return a reason. The keyword tags on the card are still the overlap.",
        )
    row.llm_reason = reason
    session.add(row)
    session.commit()
    ident = current_identity()
    if ident:
        record_event(
            op="reason",
            company_id=ident.company_id,
            user_id=ident.user_id,
            topic_id=topic_id,
            meta={"force": force, "score": row.score},
        )
    return {"topic_id": topic_id, "llm_reason": reason}
