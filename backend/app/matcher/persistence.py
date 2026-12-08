"""Per-LLM match caches: fingerprinting, persistence, and read/merge helpers.

Each LLM model keeps its own set of OpportunityMatch rows for a resume; these
functions write, read, and average those caches without clobbering each other.
"""
from __future__ import annotations

import json
from typing import Any, Optional

from sqlmodel import Session, select

from ..models import MatchScan, OpportunityMatch, Resume


def norm_llm_key(llm_model: Optional[str]) -> str:
    """Stable storage key for per-LLM match caches (empty → default)."""
    return (llm_model or "").strip() or "default"


def pack_fingerprint(
    *,
    mode: str,
    employee_id: Optional[str] = None,
    include_company: bool = True,
    llm_model: Optional[str] = None,
    user_id: str = "",
    company_id: str = "",
) -> str:
    """Stable key: same ME pack + company blend + LLM ⇒ safe to reuse match rows."""
    from ..me_versions import content_sha, current_meta
    from ..vault import get_vault

    v = get_vault()
    mode_n = (mode or "me").lower()
    uid = (user_id or "").strip()
    cid = (company_id or "").strip()
    emp = (employee_id or "").strip() if mode_n == "employee" else ""

    if mode_n == "employee" and emp:
        me_src = emp
    elif mode_n == "company":
        me_src = ""
    else:
        me_src = uid

    me_sha = ""
    if me_src:
        cur = current_meta(me_src)
        me_sha = str(cur.get("sha") or "")
        if not me_sha:
            text = v.read_text(f"users/{me_src}/me.md") or ""
            me_sha = content_sha(text) if text.strip() else ""

    company_sha = ""
    if include_company or mode_n == "company":
        blob = (v.read_text(f"companies/{cid}/mission.txt") or "") + "\n" + (
            v.read_text(f"companies/{cid}/products.md") or ""
        )
        company_sha = content_sha(blob) if blob.strip() else ""

    llm = norm_llm_key(llm_model)
    return "|".join(
        [
            mode_n,
            emp,
            "1" if include_company else "0",
            me_sha or "-",
            company_sha or "-",
            llm,
        ]
    )


def persist_scan(
    session: Session,
    resume: Resume,
    profile: dict[str, Any],
    scored: list[dict[str, Any]],
    model: str,
    *,
    fingerprint: str = "",
    llm_model: str = "",
) -> MatchScan:
    """Replace match rows for this resume+LLM only — other models' caches stay."""
    llm_key = norm_llm_key(llm_model)
    old = session.exec(
        select(OpportunityMatch).where(OpportunityMatch.resume_id == resume.id)
    ).all()
    for row in old:
        raw = (getattr(row, "llm_model", None) or "").strip()
        if not raw:
            # Unscoped legacy row — claim into this write so we don't duplicate.
            session.delete(row)
        elif norm_llm_key(raw) == llm_key:
            session.delete(row)

    for item in scored:
        topic = item["topic"]
        row = OpportunityMatch(
            topic_id=item["topic_id"],
            resume_id=resume.id,
            llm_model=llm_key,
            topic_code=topic.get("topicCode") or topic.get("finalTopicCode"),
            title=topic.get("topicTitle") or topic.get("title"),
            component=topic.get("component"),
            program=topic.get("program"),
            topic_status=topic.get("topicStatus"),
            score=item["score"],
            reasons_json=json.dumps(item["reasons"]),
            llm_reason=item.get("llm_reason") or None,
            queries_json=json.dumps(item["queries"]),
            tags_json=json.dumps(item.get("phrases") or []),
            raw_json=json.dumps(topic),
        )
        session.add(row)

    top_ids = [item["topic_id"] for item in scored[:50] if item.get("topic_id")]
    scan = MatchScan(
        resume_id=resume.id,
        queries_json=json.dumps(profile.get("search_queries") or []),
        match_count=len(scored),
        model=model,
        # "" = env default in API; rows use "default"
        llm_model="" if llm_key == "default" else llm_key,
        fingerprint=fingerprint or "",
        top_ids_json=json.dumps(top_ids),
    )
    session.add(scan)
    session.commit()
    session.refresh(scan)
    return scan


def matches_for_llm(
    session: Session,
    resume_id: int,
    llm_model: Optional[str] = None,
) -> list[OpportunityMatch]:
    """Rows for one LLM cache (includes empty-key legacy as fallback)."""
    llm_key = norm_llm_key(llm_model)
    rows = session.exec(
        select(OpportunityMatch)
        .where(OpportunityMatch.resume_id == resume_id)
        .order_by(OpportunityMatch.score.desc())
    ).all()
    scoped = [
        r
        for r in rows
        if norm_llm_key(getattr(r, "llm_model", None) or "") == llm_key
        or (
            llm_key == "default"
            and not (getattr(r, "llm_model", None) or "").strip()
        )
    ]
    if scoped:
        return scoped
    # Fallback: only unscoped legacy rows if nothing tagged yet for this LLM.
    legacy = [r for r in rows if not (getattr(r, "llm_model", None) or "").strip()]
    return legacy if legacy and not any((getattr(r, "llm_model", None) or "").strip() for r in rows) else []


def list_cached_llm_keys(session: Session, resume_id: int) -> list[str]:
    """Distinct LLM keys that have match rows for this resume."""
    rows = session.exec(
        select(OpportunityMatch).where(OpportunityMatch.resume_id == resume_id)
    ).all()
    keys: set[str] = set()
    for r in rows:
        raw = (getattr(r, "llm_model", None) or "").strip()
        keys.add(norm_llm_key(raw) if raw else "default")
    return sorted(keys)


def average_matches(
    session: Session,
    resume_id: int,
) -> tuple[list[dict[str, Any]], list[str]]:
    """Mean score across LLM caches per topic. Returns (serialized matches, llm keys used)."""
    rows = session.exec(
        select(OpportunityMatch).where(OpportunityMatch.resume_id == resume_id)
    ).all()
    by_topic: dict[str, list[OpportunityMatch]] = {}
    keys_used: set[str] = set()
    for r in rows:
        raw = (getattr(r, "llm_model", None) or "").strip()
        key = norm_llm_key(raw) if raw else "default"
        keys_used.add(key)
        by_topic.setdefault(r.topic_id, []).append(r)

    out: list[dict[str, Any]] = []
    for tid, group in by_topic.items():
        scores = [float(g.score or 0) for g in group]
        avg = round(sum(scores) / len(scores), 1) if scores else 0.0
        best = max(group, key=lambda g: float(g.score or 0))
        base = serialize_match(best)
        by_model: dict[str, float] = {}
        reasons_union: list[str] = []
        seen_r: set[str] = set()
        for g in group:
            k = norm_llm_key((getattr(g, "llm_model", None) or "").strip() or "default")
            by_model[k] = float(g.score or 0)
            try:
                rs = json.loads(g.reasons_json or "[]")
            except json.JSONDecodeError:
                rs = []
            if isinstance(rs, list):
                for x in rs:
                    s = str(x)
                    if s and s not in seen_r:
                        seen_r.add(s)
                        reasons_union.append(s)
        base["score"] = avg
        base["score_by_model"] = by_model
        base["llm_models"] = sorted(by_model.keys())
        base["reasons"] = reasons_union[:12]
        # Prefer reason from the strongest single-model hit.
        base["llm_reason"] = best.llm_reason or None
        out.append(base)
    out.sort(key=lambda m: (-float(m.get("score") or 0), str(m.get("topic_code") or "")))
    return out, sorted(keys_used)


def serialize_match(row: OpportunityMatch) -> dict[str, Any]:
    try:
        reasons = json.loads(row.reasons_json or "[]")
    except json.JSONDecodeError:
        reasons = []
    try:
        queries = json.loads(row.queries_json or "[]")
    except json.JSONDecodeError:
        queries = []
    try:
        raw = json.loads(row.raw_json or "{}")
    except json.JSONDecodeError:
        raw = {}
    try:
        phrases = json.loads(row.tags_json or "[]")
    except json.JSONDecodeError:
        phrases = []
    return {
        "id": row.id,
        "topic_id": row.topic_id,
        "topic_code": row.topic_code,
        "title": row.title,
        "component": row.component,
        "program": row.program,
        "topic_status": row.topic_status,
        "score": row.score,
        "reasons": reasons,
        "llm_reason": row.llm_reason or None,
        "queries": queries,
        "phrases": phrases if isinstance(phrases, list) else [],
        "topic": raw,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }
