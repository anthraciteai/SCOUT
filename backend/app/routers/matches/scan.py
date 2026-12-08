"""Scan endpoints: cache probe, run the scan (tracked job), and progress."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session

from ... import jobs
from ...db import engine, get_session
from ...identity import current_identity
from ...llm_override import override_model, validate_rerank_model
from ...matcher import matches_for_llm, pack_fingerprint, run_scan
from ...models import Resume
from .payload import _cache_hit
from .scans import _active_resume, _find_scan_for_pack, _latest_scan
from .schemas import ScanRequest

router = APIRouter(prefix="/api/matches", tags=["matches"])


@router.get("/scan/cache")
def scan_cache(
    mode: str = "me",
    employee_id: Optional[str] = None,
    include_company: bool = True,
    llm_model: Optional[str] = None,
    resume_id: Optional[int] = None,
    session: Session = Depends(get_session),
):
    """Did we already re-rank this pack+model? UI uses this before confirming."""
    resume = _active_resume(session, resume_id)
    mode_n = (mode or "me").lower()
    if mode_n not in ("me", "employee", "company"):
        raise HTTPException(status_code=400, detail=f"Unknown mode '{mode_n}'")
    ident = current_identity()
    try:
        mid = validate_rerank_model(llm_model, ident)
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    fp = pack_fingerprint(
        mode=mode_n,
        employee_id=employee_id,
        include_company=include_company,
        llm_model=mid,
        user_id=(ident.user_id if ident else "") or "",
        company_id=(ident.company_id if ident else "") or "",
    )
    scan = _find_scan_for_pack(
        session, resume.id, fingerprint=fp, llm_model=mid
    )
    rows = matches_for_llm(session, resume.id, mid) if resume.id else []
    hit = bool(scan and rows)
    latest = _latest_scan(session, resume.id)
    return {
        "hit": hit,
        "fingerprint": fp,
        "scanned_at": scan.created_at.isoformat() if scan and hit else None,
        "model": (scan.model if scan and hit else "") or "",
        "llm_model": (
            ((scan.llm_model if scan and hit else "") or (scan.model if scan and hit else "") or mid or "")
        ),
        "match_count": scan.match_count if scan and hit else 0,
        "row_count": len(rows) if hit else 0,
        "latest_fingerprint": (latest.fingerprint if latest else "") or "",
        "latest_scanned_at": latest.created_at.isoformat() if latest else None,
        "latest_llm_model": (latest.llm_model if latest else "") or "",
        "latest_model": (latest.model if latest else "") or "",
    }


@router.post("/scan")
async def scan_matches(
    body: Optional[ScanRequest] = None,
    resume_id: Optional[int] = None,
    force_extract: bool = False,
    session: Session = Depends(get_session),
):
    """Run a scan. `body` selects the source (self / another employee / company only).

    If ``reuse_cache`` is true and the latest scan fingerprint matches (same ME
    pack + company blend + LLM), return the cached Topics ranking immediately.
    """
    if body is None:
        body = ScanRequest(resume_id=resume_id, force_extract=force_extract)
    # Validate up-front with the request session (fast, proper 400/404). The
    # heavy scan then runs in a background task with its OWN session so it keeps
    # going — and keeps caching — even if the client navigates away.
    resume = _active_resume(session, body.resume_id)
    rid = resume.id
    mode = (body.mode or "me").lower()
    if mode not in ("me", "employee", "company"):
        raise HTTPException(status_code=400, detail=f"Unknown mode '{mode}'")
    if mode == "employee" and not body.employee_id:
        raise HTTPException(status_code=400, detail="employee_id is required for mode=employee")

    ident = current_identity()
    try:
        llm_model = validate_rerank_model(body.llm_model, ident)
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e

    fp = pack_fingerprint(
        mode=mode,
        employee_id=body.employee_id,
        include_company=body.include_company,
        llm_model=llm_model,
        user_id=(ident.user_id if ident else "") or "",
        company_id=(ident.company_id if ident else "") or "",
    )

    # Cache hit: same model + pack already ranked — do not burn GPU/Bedrock again.
    if body.reuse_cache and not body.force_extract:
        cached = _cache_hit(session, resume, fingerprint=fp, llm_model=llm_model)
        if cached is not None:
            return cached

    owner = f"{(ident.company_id if ident else '') or ''}:{(ident.user_id if ident else '') or ''}"
    scope_key = f"{mode}:{body.employee_id or ''}:{rid}:{llm_model or 'default'}:{fp[:16]}"

    async def work():
        with Session(engine) as s:
            r = s.get(Resume, rid)
            with override_model(llm_model):
                result = await run_scan(
                    s,
                    r,
                    force_extract=body.force_extract or (mode != "me") or (not body.include_company),
                    mode=mode,
                    employee_id=body.employee_id,
                    include_company=body.include_company,
                    fingerprint=fp,
                    llm_model=llm_model or "",
                )
            result["resume"] = {
                "id": r.id,
                "name": r.name,
                "chars": len(r.text or ""),
                "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            }
            if llm_model:
                result["llm_model"] = llm_model
            result["fingerprint"] = fp
            result["cached"] = False
            return result

    job = jobs.start("scan", scope_key, owner, work, identity=ident)
    await job.task
    if job.state == "error":
        # run_scan raises ValueError for access problems (e.g. not that person's
        # company-mate); keep the 403 vs 502 distinction the UI relied on.
        detail = job.error or "Match scan failed"
        raise HTTPException(status_code=403 if "permission" in detail.lower() else 502, detail=detail)
    return job.result


@router.get("/scan/status")
async def scan_status():
    """Progress of the caller's in-flight (or just-finished) inbox scan.

    A scan is one-at-a-time per user, so the UI can poll without echoing the
    scan's internal scope key. Because the job lives on the server the bar
    reconnects across reloads/tabs; nothing new is computed here."""
    ident = current_identity()
    owner = f"{(ident.company_id if ident else '') or ''}:{(ident.user_id if ident else '') or ''}"
    job = jobs.find_running("scan", owner)
    if job is None:
        return {"state": "idle", "stage": "idle", "pct": 0}
    return job.public()
