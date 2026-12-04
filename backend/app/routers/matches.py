"""Inbox matches: scan DSIP against the active resume, list ranked results.

The council never runs here. Deep-score is a separate Analysis call from the UI.
"""
import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from .. import catalog, jobs
from ..db import engine, get_session
from ..identity import current_identity
from ..matcher import explain_match_reason, run_scan, serialize_match
from ..models import MatchScan, OpportunityMatch, Resume
from ..resume_service import get_resume_text
from ..usage_meter import record_event
from ..vault import get_vault

router = APIRouter(prefix="/api/matches", tags=["matches"])


class ScanRequest(BaseModel):
    resume_id: Optional[int] = None
    force_extract: bool = False
    # New: pick who we're ranking for.
    mode: str = "me"  # "me" | "employee" | "company"
    employee_id: Optional[str] = None
    include_company: bool = True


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


def _latest_scan(session: Session, resume_id: Optional[int]) -> Optional[MatchScan]:
    q = select(MatchScan).order_by(MatchScan.created_at.desc())
    if resume_id is not None:
        q = select(MatchScan).where(MatchScan.resume_id == resume_id).order_by(
            MatchScan.created_at.desc()
        )
    return session.exec(q).first()


def _new_ids(session: Session, resume_id: int) -> tuple[list[str], Optional[MatchScan]]:
    """topic_ids that were NOT in the previous scan's top-50 (excluding the
    very first scan for this resume, which would flag everything as new)."""
    scans = session.exec(
        select(MatchScan)
        .where(MatchScan.resume_id == resume_id)
        .order_by(MatchScan.created_at.desc())
    ).all()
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


def _payload(session: Session, resume: Optional[Resume]) -> dict:
    if not resume:
        return {
            "resume": None,
            "profile": None,
            "scanned_at": None,
            "queries": [],
            "match_count": 0,
            "model": "",
            "matches": [],
            "new_since": None,
            "new_topic_ids": [],
        }
    scan = _latest_scan(session, resume.id)
    rows = session.exec(
        select(OpportunityMatch)
        .where(OpportunityMatch.resume_id == resume.id)
        .order_by(OpportunityMatch.score.desc())
    ).all()
    new_ids, prev_scan = _new_ids(session, resume.id)
    profile = None
    if resume.extract_json:
        try:
            profile = json.loads(resume.extract_json)
        except json.JSONDecodeError:
            profile = None
    if isinstance(profile, dict):
        profile = {k: v for k, v in profile.items() if k != "_embedding"}
    last_cat = catalog.latest_pass(session)
    cat = catalog.serialize_pass(last_cat) if last_cat else None
    if cat:
        cat.pop("open_ids", None)
    matches = [serialize_match(r) for r in rows]
    new_set = set(new_ids)
    for m in matches:
        m["is_new"] = m["topic_id"] in new_set
    return {
        "resume": {
            "id": resume.id,
            "name": resume.name,
            "chars": len(resume.text or ""),
            "updated_at": resume.updated_at.isoformat() if resume.updated_at else None,
        },
        "profile": profile,
        "scanned_at": scan.created_at.isoformat() if scan else None,
        "queries": json.loads(scan.queries_json) if scan and scan.queries_json else [],
        "match_count": scan.match_count if scan else 0,
        "model": scan.model if scan else "",
        "catalog": cat,
        "new_since": prev_scan.created_at.isoformat() if prev_scan else None,
        "new_topic_ids": new_ids,
        "matches": matches,
    }


@router.get("")
def list_matches(resume_id: Optional[int] = None, session: Session = Depends(get_session)):
    rid, text = get_resume_text(session, resume_id)
    if rid is None or not text.strip():
        return _payload(session, None)
    resume = session.get(Resume, rid)
    return _payload(session, resume)


@router.post("/scan")
async def scan_matches(
    body: Optional[ScanRequest] = None,
    resume_id: Optional[int] = None,
    force_extract: bool = False,
    session: Session = Depends(get_session),
):
    """Run a scan. `body` selects the source (self / another employee / company only)."""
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
    owner = f"{(ident.company_id if ident else '') or ''}:{(ident.user_id if ident else '') or ''}"
    scope_key = f"{mode}:{body.employee_id or ''}:{rid}"

    async def work():
        with Session(engine) as s:
            r = s.get(Resume, rid)
            result = await run_scan(
                s,
                r,
                force_extract=body.force_extract or (mode != "me") or (not body.include_company),
                mode=mode,
                employee_id=body.employee_id,
                include_company=body.include_company,
            )
            result["resume"] = {
                "id": r.id,
                "name": r.name,
                "chars": len(r.text or ""),
                "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            }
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


def _profile_from_resume(resume: Optional[Resume]) -> dict:
    if not resume or not resume.extract_json:
        return {}
    try:
        data = json.loads(resume.extract_json)
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}


@router.post("/{topic_id}/reason")
async def match_reason(
    topic_id: str,
    force: bool = False,
    session: Session = Depends(get_session),
):
    """LLM reason for one match. Re-rank writes these for the top hits;
    opening a card that doesn't have one yet fills it in and stores it."""
    row = session.exec(
        select(OpportunityMatch).where(OpportunityMatch.topic_id == topic_id)
    ).first()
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
    }
