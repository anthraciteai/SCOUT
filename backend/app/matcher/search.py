"""Gather candidate topics from DSIP: a wide open-window sample + targeted queries."""
from __future__ import annotations

from typing import Any

from .. import dsip
from ..commons.text import dedupe
from .scoring import _topic_id

# Open + pre-release (same as topics.SCOPE_MAP["open"])
_OPEN_CYCLES = ["openTopics"]
_OPEN_STATUSES = [591, 592]


async def _search_query(query: str, size: int = 25, page: int = 0) -> list[dict[str, Any]]:
    param = dsip.build_search_param(
        search_text=query or None,
        solicitation_cycle_names=_OPEN_CYCLES,
        topic_release_status=_OPEN_STATUSES,
        sort_by="finalTopicCode,asc",
    )
    res = await dsip.search_topics(param, size=size, page=page)
    data = res.get("data") if isinstance(res, dict) else res
    if not isinstance(data, list):
        return []
    return [t for t in data if isinstance(t, dict)]


def _ingest(
    found: dict[str, dict[str, Any]], rows: list[dict[str, Any]], label: str
) -> None:
    for topic in rows:
        tid = _topic_id(topic)
        if not tid:
            continue
        if tid not in found:
            found[tid] = {"topic": topic, "queries": [label]}
        elif label not in found[tid]["queries"]:
            found[tid]["queries"].append(label)


async def gather_candidates(queries: list[str], size_per: int = 25) -> dict[str, dict[str, Any]]:
    """topic_id -> {topic, queries: [str]}.

    Always score a wide open-window sample, then overlay targeted DSIP searches.
    """
    found: dict[str, dict[str, Any]] = {}
    for page in range(4):
        try:
            rows = await _search_query("", size=50, page=page)
        except Exception:
            break
        if not rows:
            break
        _ingest(found, rows, "(open window)")
        if len(rows) < 50:
            break
    for q in dedupe(queries, 8):
        try:
            rows = await _search_query(q, size=size_per, page=0)
        except Exception:
            continue
        _ingest(found, rows, q)
    return found
