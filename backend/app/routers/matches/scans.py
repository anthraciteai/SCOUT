"""Selecting the right MatchScan row: per-LLM keys, latest, pack reuse, deltas."""
from __future__ import annotations

import json
from typing import Optional

from fastapi import HTTPException
from sqlmodel import Session, select

from ...matcher import norm_llm_key
from ...models import MatchScan, Resume


def _active_resume(session: Session, resume_id: Optional[int]) -> Resume:
    if resume_id is not None:
        r = session.get(Resume, resume_id)
        if not r:
            raise HTTPException(status_code=404, detail="Resume not found")
        return r
    r = session.exec(select(Resume).where(Resume.is_active == True)).first()  # noqa: E712
    if not r:
        r = session.exec(select(Resume)).first()
    if not r:
        raise HTTPException(status_code=400, detail="No resume on file. Add a profile first.")
    if not (r.text or "").strip():
        raise HTTPException(status_code=400, detail="Active resume is empty.")
    return r


def _scan_llm_key(scan: MatchScan) -> str:
    raw = (getattr(scan, "llm_model", None) or "").strip()
    if raw:
        return norm_llm_key(raw)
    # Legacy scans stored the resolved id on ``model`` only.
    return norm_llm_key(scan.model or "") if (scan.model or "").strip() else "default"


def _latest_scan(
    session: Session,
    resume_id: Optional[int],
    llm_model: Optional[str] = None,
) -> Optional[MatchScan]:
    """Latest scan overall, or latest for one LLM when ``llm_model`` is set."""
    q = select(MatchScan).order_by(MatchScan.created_at.desc())
    if resume_id is not None:
        q = select(MatchScan).where(MatchScan.resume_id == resume_id).order_by(
            MatchScan.created_at.desc()
        )
    rows = list(session.exec(q).all())
    if not rows:
        return None
    if llm_model is None:
        return rows[0]
    want = norm_llm_key(llm_model)
    for sc in rows:
        if _scan_llm_key(sc) == want:
            return sc
        # Legacy: no llm_model column value — match resolve model id.
        if not (getattr(sc, "llm_model", None) or "").strip() and not (sc.fingerprint or "").strip():
            if want != "default" and (sc.model or "").strip() == want:
                return sc
            if want == "default" and not (sc.model or "").strip():
                return sc
    return None


def _scan_matches_pack(
    scan: MatchScan,
    *,
    fingerprint: str,
    llm_model: Optional[str],
) -> bool:
    """True if this MatchScan is reusable for the requested pack+model.

    New scans store ``fingerprint``. Legacy rows (pre-fingerprint) still match
    when the stored resolve/override model id equals the requested LLM.
    """
    stored_fp = (scan.fingerprint or "").strip()
    if stored_fp:
        return stored_fp == fingerprint
    # Legacy: no fingerprint — match on model id only (best effort).
    want = norm_llm_key(llm_model)
    have = _scan_llm_key(scan)
    return want == have


def _find_scan_for_pack(
    session: Session,
    resume_id: int,
    *,
    fingerprint: str,
    llm_model: Optional[str],
) -> Optional[MatchScan]:
    """Find a prior scan for this pack+model (not necessarily the global latest)."""
    rows = list(
        session.exec(
            select(MatchScan)
            .where(MatchScan.resume_id == resume_id)
            .order_by(MatchScan.created_at.desc())
        ).all()
    )
    for sc in rows:
        if _scan_matches_pack(sc, fingerprint=fingerprint, llm_model=llm_model):
            return sc
    return None


def _new_ids(
    session: Session,
    resume_id: int,
    llm_model: Optional[str] = None,
) -> tuple[list[str], Optional[MatchScan]]:
    """topic_ids that were NOT in the previous scan's top-50 for this LLM."""
    want = norm_llm_key(llm_model) if llm_model is not None else None
    scans = list(
        session.exec(
            select(MatchScan)
            .where(MatchScan.resume_id == resume_id)
            .order_by(MatchScan.created_at.desc())
        ).all()
    )
    if want is not None:
        scans = [s for s in scans if _scan_llm_key(s) == want]
    if len(scans) < 2:
        return [], None
    curr = scans[0]
    prev = scans[1]
    try:
        curr_top = set(json.loads(curr.top_ids_json or "[]"))
        prev_top = set(json.loads(prev.top_ids_json or "[]"))
    except json.JSONDecodeError:
        return [], prev
    new = curr_top - prev_top
    return list(new), prev
