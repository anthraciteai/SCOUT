"""Shared LLM summary of a solicitation: TL;DR + requirement extraction.

Topic-intrinsic, so computed once and reused across every org/user (big token
and DSIP savings).
"""
from __future__ import annotations

import time
from typing import Any

from fastapi import HTTPException

from ... import agents, ollama_client, jobs
from .source import _ensure_text
from .storage import _read_shared, _write_shared

_SUMMARY_SYSTEM = (
    "You condense a DoD SBIR/STTR solicitation into a scannable brief for a small "
    "business deciding whether to bid. Use ONLY the provided topic text. Do not invent "
    "requirements. Quote the topic's own words for each requirement.\n"
    "Return ONLY JSON with keys: "
    '{"tldr": string (<=50 words), '
    '"problem": string (the unmet need / gap), '
    '"objective": string (what the government wants built), '
    '"who_cares": string (sponsor / end user / transition), '
    '"phases": [string], '
    '"requirements": [{"need": string, "evidence": string (exact phrase from the topic)}], '
    '"keywords": [string]}. '
    "Give 4-10 requirements. Keep each field tight."
)


async def _ensure_summary(topic_id: str, force: bool = False) -> dict[str, Any]:
    if not force:
        cached = _read_shared(topic_id, "summary")
        if cached:
            return cached
    text_blob = await _ensure_text(topic_id, force=force)
    raw = (text_blob.get("text") or "").strip()
    if not raw:
        raise HTTPException(status_code=502, detail="No topic text available to summarize.")
    jobs.progress("Summarizing the topic & pulling out requirements…", 45)
    model = ""
    try:
        out = await ollama_client.chat(
            _SUMMARY_SYSTEM,
            "TOPIC TEXT:\n" + raw[:8000] + "\n\nReturn ONLY the JSON described above.",
            temperature=0.2,
            format_json=True,
            light=True,
        )
        model = await ollama_client.resolve_model()
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Summary model call failed: {e}") from e
    data = agents._safe_json(out)
    if not isinstance(data, dict) or data.get("raw"):
        raise HTTPException(status_code=502, detail="Model did not return usable JSON.")
    payload = {
        "topic_id": topic_id,
        "source": text_blob.get("source"),
        "chars": text_blob.get("chars"),
        "model": model,
        "cached_at": time.time(),
        "tldr": str(data.get("tldr") or "")[:600],
        "problem": str(data.get("problem") or "")[:800],
        "objective": str(data.get("objective") or "")[:800],
        "who_cares": str(data.get("who_cares") or "")[:600],
        "phases": [str(p) for p in (data.get("phases") or [])][:6],
        "requirements": [
            {
                "need": str(r.get("need") or "")[:300],
                "evidence": str(r.get("evidence") or "")[:400],
            }
            for r in (data.get("requirements") or [])
            if isinstance(r, dict) and r.get("need")
        ][:10],
        "keywords": [str(k) for k in (data.get("keywords") or [])][:20],
    }
    _write_shared(topic_id, "summary", payload)
    return payload
