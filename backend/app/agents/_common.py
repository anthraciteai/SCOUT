"""Shared helpers: JSON parse, DSIP topic summary, and the applicant prompt.

`summarize_topic` is SCOUT-domain (it knows the DSIP topic shape) so it stays
here; `_safe_json` is a thin alias over the portable commons extractor.
"""
from __future__ import annotations

from typing import Any

from ..commons.jsonx import extract_json_object


def _safe_json(text: str) -> dict[str, Any]:
    """Parse model text into a dict. Model-agnostic (fences, truncation, raw)."""
    return extract_json_object(text)


def summarize_topic(topic: dict[str, Any]) -> str:
    """Build a compact prompt-friendly description of a DSIP topic."""
    def g(*keys, default="N/A"):
        for k in keys:
            v = topic.get(k)
            if v not in (None, "", []):
                return v
        return default

    objective = g("objective", "topicObjective", default="")
    description = g("description", "topicDescription", default="")
    # These can be very long HTML blobs; trim.
    def trim(s, n=2500):
        s = str(s)
        return s[:n] + ("..." if len(s) > n else "")

    parts = [
        f"Topic Code: {g('topicCode', 'finalTopicCode')}",
        f"Title: {g('topicTitle', 'title')}",
        f"Component/Command: {g('component')} / {g('command')}",
        f"Program: {g('program')}   Status: {g('topicStatus')}",
        f"Solicitation: {g('solicitationTitle')} ({g('solicitationNumber')})",
        f"Technology Areas: {g('technologyAreas', default='')}",
        f"Modernization Priorities: {g('modernizationPriorities', default='')}",
        "",
        f"Objective:\n{trim(objective)}",
        "",
        f"Description:\n{trim(description)}",
    ]
    return "\n".join(str(p) for p in parts)


def _agent_prompt(topic_text: str, resume_text: str, extra: str = "") -> str:
    resume_block = resume_text.strip() or "(No resume provided. Ask them to upload ME.)"
    return (
        "APPLICANT PROFILE (prefer the ME section for personal tools; COMPANY is the product line):\n"
        f"{resume_block[:8000]}\n\n"
        "DoD SBIR/STTR TOPIC:\n"
        f"{topic_text}\n"
        f"{extra}\n\n"
        "Respond with ONLY the JSON described in your instructions."
    )
