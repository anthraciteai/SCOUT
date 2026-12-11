"""run_scan: the end-to-end inbox ranking pass that ties the pieces together.

Profile → refresh catalog → score every open topic → LLM reasons on the top
few → persist per-LLM match rows → return serialized results.
"""
from __future__ import annotations

import json
from typing import Any

from sqlmodel import Session

from .. import catalog, ollama_client
from ..identity import current_identity
from ..models import Resume
from .persistence import matches_for_llm, pack_fingerprint, persist_scan, serialize_match
from .profile_source import ensure_profile
from .reasons import write_match_reasons
from .scoring import score_catalog_row, score_topic
from .search import gather_candidates


async def run_scan(
    session: Session,
    resume: Resume,
    force_extract: bool = False,
    *,
    mode: str = "me",
    employee_id: Any = None,
    include_company: bool = True,
    fingerprint: str = "",
    llm_model: str = "",
) -> dict[str, Any]:
    from .. import jobs  # local import avoids a cycle (jobs imports identity only)

    jobs.progress("Reading your resume & building a search profile…", 10)
    profile = await ensure_profile(
        session,
        resume,
        force=force_extract,
        mode=mode,
        employee_id=employee_id,
        include_company=include_company,
    )
    model = ""
    try:
        model = await ollama_client.resolve_model()
    except Exception:
        model = profile.get("_source") or ""
    if not fingerprint:
        ident = current_identity()
        fingerprint = pack_fingerprint(
            mode=mode,
            employee_id=employee_id,
            include_company=include_company,
            llm_model=llm_model or None,
            user_id=(ident.user_id if ident else "") or "",
            company_id=(ident.company_id if ident else "") or "",
        )

    queries = list(profile.get("search_queries") or [])
    catalog_info: dict[str, Any] = {}
    scored: list[dict[str, Any]] = []
    # Inbox ranking must list the whole open window. LLM phrase enrich is a
    # separate catalog pass — do not block Scan on 24 Ollama calls.
    jobs.progress("Refreshing the open-topic catalog from DSIP…", 30)
    try:
        catalog_info = await catalog.refresh_catalog(session, enrich_limit=0)
    except Exception:
        catalog_info = {"error": "catalog refresh failed; using live DSIP sample"}
    rows = catalog.open_rows(session, catalog_info.get("open_ids") or [])
    if rows:
        jobs.progress(f"Scoring {len(rows)} open topics against your profile…", 60)
        if not profile.get("_embedding"):
            try:
                vec = await ollama_client.embed(
                    catalog.embed_text(
                        list(profile.get("phrases") or profile.get("keywords") or []),
                        str(profile.get("summary") or ""),
                    )
                )
                if vec:
                    profile["_embedding"] = vec
            except Exception:
                pass
        for row in rows:
            score, reasons, phrases = score_catalog_row(row, profile)
            try:
                topic = json.loads(row.raw_json or "{}")
            except json.JSONDecodeError:
                topic = {}
            if not topic:
                topic = {
                    "topicId": row.topic_id,
                    "topicTitle": row.title,
                    "topicCode": row.topic_code,
                    "component": row.component,
                    "program": row.program,
                    "topicStatus": row.topic_status,
                    "topicStartDate": row.open_ms,
                    "topicEndDate": row.close_ms,
                }
            scored.append(
                {
                    "topic_id": row.topic_id,
                    "topic": topic,
                    "score": score,
                    "reasons": reasons,
                    "queries": queries[:4] or ["(catalog)"],
                    "phrases": phrases,
                }
            )
    else:
        found = await gather_candidates(queries)
        if not found:
            raise RuntimeError(
                "DSIP returned no topics for the profile queries. Check the DSIP proxy and try again."
            )
        for tid, bundle in found.items():
            topic = bundle["topic"]
            score, reasons = score_topic(topic, profile)
            targeted = [q for q in bundle["queries"] if not str(q).startswith("(open")]
            if targeted:
                score = min(100.0, round(score + 8.0, 1))
                reasons.append("Search: " + "; ".join(targeted[:2]))
            scored.append(
                {
                    "topic_id": tid,
                    "topic": topic,
                    "score": score,
                    "reasons": reasons[:8],
                    "queries": bundle["queries"],
                    "phrases": [],
                }
            )

    if not scored:
        raise RuntimeError(
            "DSIP returned no topics for the profile queries. Check the DSIP proxy and try again."
        )
    # Show the honest ABSOLUTE score — no forced rescale to 100. The weighted
    # overlap + capped denominator (see score_topic) keeps real spread without
    # pinning the top match to a fake "100% match". Ordering is unchanged.
    scored.sort(key=lambda x: (-x["score"], str(x.get("topic_code") or "")))
    # Anyone can bid anything — rank high to low, do not hide the long tail.
    kept = scored
    # Keyword tags stay on every row. The model writes a reason only for the
    # ones that clear the noise floor, so a re-rank does not queue 80 calls.
    await write_match_reasons(kept, profile)

    scan = persist_scan(
        session,
        resume,
        profile,
        kept,
        model,
        fingerprint=fingerprint,
        llm_model=llm_model or "",
    )
    catalog_info["enrich_started"] = catalog.schedule_enrich_all(throttle=True)
    catalog_info["enrich_running"] = catalog.enrich_running()
    rows = matches_for_llm(session, resume.id, llm_model)
    pub = {k: v for k, v in profile.items() if k != "_embedding"}
    return {
        "profile": pub,
        "scanned_at": scan.created_at.isoformat(),
        "queries": json.loads(scan.queries_json or "[]"),
        "match_count": scan.match_count,
        "model": scan.model,
        "llm_model": scan.llm_model or llm_model or "",
        "fingerprint": scan.fingerprint or fingerprint,
        "cached": False,
        "catalog": {k: v for k, v in catalog_info.items() if k != "open_ids"},
        "matches": [serialize_match(r) for r in rows],
    }
