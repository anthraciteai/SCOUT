"""Collier: the only LLM pass on the desk. Sees approach cards + the
deterministic overlap report (never private drafts) and names the split.
"""
from __future__ import annotations

import json

from ..agents import _safe_json

COLLIER_DESK = (
    "You are Collier on the SCOUT group desk. You see APPROACH CARDS (sparks, tools, "
    "section names) — never private draft prose. A deterministic overlap report is included. "
    "Suggest how the named people should split work and what to promote into the shared "
    "proposal. Overlap is usually a feature (one bid, two hands), not a conflict.\n"
    "Return ONLY JSON with keys: "
    '{"overlaps": [{"theme": string, "who": [user_id], "split": string}], '
    '"gaps": [string], '
    '"promote": [string]}.'
)


def _merge_llm(det: dict, llm: dict) -> dict:
    by_who = {}
    for row in llm.get("overlaps") or []:
        if not isinstance(row, dict):
            continue
        key = tuple(sorted(str(x) for x in (row.get("who") or [])))
        by_who[key] = row
    merged = []
    for row in det.get("overlaps") or []:
        extra = by_who.get(tuple(sorted(row.get("who") or []))) or {}
        item = dict(row)
        if extra.get("theme"):
            item["theme"] = extra["theme"]
        if extra.get("split"):
            item["split"] = extra["split"]
        merged.append(item)
    gaps = [str(g) for g in (llm.get("gaps") or det.get("gaps") or []) if g]
    promote = [str(p) for p in (llm.get("promote") or []) if p][:8]
    return {"overlaps": merged, "gaps": gaps, "promote": promote}


async def suggest(cards: list[dict], det: dict) -> dict:
    from .. import ollama_client

    slim = [
        {
            "user_id": c.get("user_id"),
            "display_name": c.get("display_name"),
            "tools": c.get("tools"),
            "sparks": c.get("sparks"),
            "sections": c.get("sections"),
            "claims": c.get("claims"),
        }
        for c in cards
    ]
    prompt = (
        "APPROACH CARDS (org-visible, not private drafts):\n"
        + json.dumps(slim, ensure_ascii=False)[:3500]
        + "\n\nDETERMINISTIC OVERLAP:\n"
        + json.dumps(det, ensure_ascii=False)[:2000]
        + "\n\nName overlap, split the work, and give paste-ready promote bullets for shared/proposal.md."
    )
    raw = await ollama_client.chat(COLLIER_DESK, prompt, temperature=0.2, format_json=True)
    parsed = _safe_json(raw)
    if not isinstance(parsed, dict) or parsed.get("raw"):
        return {**det, "promote": []}
    return _merge_llm(det, parsed)
