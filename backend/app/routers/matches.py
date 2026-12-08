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
from ..llm_override import override_model, rerank_model_options, validate_rerank_model
from ..matcher import (
    average_matches,
    explain_match_reason,
    list_cached_llm_keys,
    matches_for_llm,
    norm_llm_key,
    pack_fingerprint,
    run_scan,
    serialize_match,
)
from ..llm_override import MASTER_RERANK_MODELS
from ..models import MatchScan, OpportunityMatch, Resume
from ..resume_service import get_resume_text
from ..usage_meter import record_event
from ..vault import get_vault

router = APIRouter(prefix="/api/matches", tags=["matches"])


class ScanRequest(BaseModel):
    resume_id: Optional[int] = None
    force_extract: bool = False
    # When True (default), skip recompute if latest scan fingerprint matches.
    reuse_cache: bool = True
    # New: pick who we're ranking for.
    mode: str = "me"  # "me" | "employee" | "company"
    employee_id: Optional[str] = None
    include_company: bool = True
    # Master override: Bedrock/Mantle model id for this scan (reasons + extract).
    llm_model: Optional[str] = None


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


def _model_label(mid: str) -> str:
    key = norm_llm_key(mid)
    if key == "default":
        return "Env default"
    for m in MASTER_RERANK_MODELS:
        if m.get("id") == key:
            return str(m.get("label") or key)
    return key


def _available_models(session: Session, resume_id: int) -> list[dict]:
    keys = list_cached_llm_keys(session, resume_id)
    out: list[dict] = []
    for k in keys:
        scan = _latest_scan(session, resume_id, "" if k == "default" else k)
        rows = matches_for_llm(session, resume_id, "" if k == "default" else k)
        out.append(
            {
                "id": "" if k == "default" else k,
                "key": k,
                "label": _model_label(k),
                "match_count": len(rows),
                "scanned_at": scan.created_at.isoformat() if scan else None,
            }
        )
    return out


def _payload(
    session: Session,
    resume: Optional[Resume],
    llm_model: Optional[str] = None,
) -> dict:
    """Build Topics payload.

    ``llm_model``:
      - ``None`` / ``\"average\"`` → mean score across all cached LLMs (default view)
      - concrete id / ``\"\"`` → that model's cache only
    """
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
            "view": "average",
            "available_models": [],
        }

    if llm_model is None:
        use_average = True
        view_raw = "average"
    else:
        view_raw = str(llm_model)
        use_average = view_raw.strip().lower() in ("average", "avg", "all", "*")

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

    available = _available_models(session, resume.id) if resume.id else []

    if use_average:
        matches, keys_used = average_matches(session, resume.id) if resume.id else ([], [])
        # If only one model cached, average == that model; still label as average.
        latest = _latest_scan(session, resume.id)
        scanned_ats = [m.get("scanned_at") for m in available if m.get("scanned_at")]
        return {
            "resume": {
                "id": resume.id,
                "name": resume.name,
                "chars": len(resume.text or ""),
                "updated_at": resume.updated_at.isoformat() if resume.updated_at else None,
            },
            "profile": profile,
            "scanned_at": max(scanned_ats) if scanned_ats else (
                latest.created_at.isoformat() if latest else None
            ),
            "queries": json.loads(latest.queries_json) if latest and latest.queries_json else [],
            "match_count": len(matches),
            "model": "average",
            "llm_model": "average",
            "fingerprint": "",
            "catalog": cat,
            "new_since": None,
            "new_topic_ids": [],
            "matches": matches,
            "view": "average",
            "averaged_models": keys_used,
            "available_models": available,
        }

    # Single-model view
    active_llm = view_raw if view_raw != "default" else ""
    scan = _latest_scan(session, resume.id, active_llm)
    rows = matches_for_llm(session, resume.id, active_llm) if resume.id else []
    new_ids, prev_scan = _new_ids(session, resume.id, active_llm)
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
        "match_count": scan.match_count if scan else len(matches),
        "model": scan.model if scan else "",
        "llm_model": (scan.llm_model if scan else "") or (active_llm or ""),
        "fingerprint": (scan.fingerprint if scan else "") or "",
        "catalog": cat,
        "new_since": prev_scan.created_at.isoformat() if prev_scan else None,
        "new_topic_ids": new_ids,
        "matches": matches,
        "view": norm_llm_key(active_llm),
        "available_models": available,
    }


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


def _cache_hit(
    session: Session,
    resume: Resume,
    *,
    fingerprint: str,
    llm_model: Optional[str] = None,
) -> Optional[dict]:
    """Return list payload if a prior scan for this pack+LLM still has rows."""
    if not fingerprint or not resume.id:
        return None
    scan = _find_scan_for_pack(
        session, resume.id, fingerprint=fingerprint, llm_model=llm_model
    )
    if not scan:
        return None
    rows = matches_for_llm(session, resume.id, llm_model)
    if not rows:
        return None
    # Stamp fingerprint on legacy hits so the next check is exact.
    if not (scan.fingerprint or "").strip():
        scan.fingerprint = fingerprint
        scan.llm_model = (llm_model or "").strip()
        session.add(scan)
        session.commit()
        session.refresh(scan)
    # Also stamp unscoped match rows with this LLM key.
    llm_key = norm_llm_key(llm_model)
    dirty = False
    for row in rows:
        if not (getattr(row, "llm_model", None) or "").strip():
            row.llm_model = llm_key
            session.add(row)
            dirty = True
    if dirty:
        session.commit()
    # Cache load returns that model's table (not the average blend).
    payload = _payload(session, resume, llm_model if llm_model is not None else "")
    payload["cached"] = True
    return payload


@router.get("")
def list_matches(
    resume_id: Optional[int] = None,
    llm_model: Optional[str] = None,
    session: Session = Depends(get_session),
):
    """Topics ranking. Default ``llm_model=average`` (mean across cached LLMs)."""
    rid, text = get_resume_text(session, resume_id)
    if rid is None or not text.strip():
        return _payload(session, None)
    resume = session.get(Resume, rid)
    # Default view is the average of every cached model.
    view = llm_model if llm_model is not None else "average"
    return _payload(session, resume, view)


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
