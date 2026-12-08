"""Build the Topics ranking payload (average view + single-model view) + cache hit."""
from __future__ import annotations

import json
from typing import Optional

from sqlmodel import Session

from ... import catalog
from ...llm_override import MASTER_RERANK_MODELS
from ...matcher import (
    average_matches,
    list_cached_llm_keys,
    matches_for_llm,
    norm_llm_key,
    serialize_match,
)
from ...models import Resume
from .scans import _find_scan_for_pack, _latest_scan, _new_ids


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


def _profile_from_resume(resume: Optional[Resume]) -> dict:
    if not resume or not resume.extract_json:
        return {}
    try:
        data = json.loads(resume.extract_json)
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}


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
