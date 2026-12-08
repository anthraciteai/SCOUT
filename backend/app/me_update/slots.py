"""Slot heuristics for the ME update flow: detect tools/outcome/why in a note,
figure out what's missing, and assemble the confirmed-facts list."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Optional

SLOTS = ("tools", "outcome", "why")

QUESTIONS = {
    "tools": "Which tools, languages, or platforms did you actually use?",
    "outcome": "What shipped or changed (metric, deliverable, or concrete result)?",
    "why": "Why does this matter for DoD / SBIR-style work (domain or mission)?",
}

_TOOL_HINTS = re.compile(
    r"\b("
    r"python|typescript|javascript|react|node\.?js|docker|kubernetes|helm|aws|eks|ecs|"
    r"lambda|s3|postgres|postgresql|redis|android|ndk|sdk|px4|mavlink|atak|ros2?|"
    r"opencv|whisper|ollama|llm|nlp|cv|c\+\+|java|go|rust|terraform|nginx|"
    r"triton|pytorch|tensorflow|onnx|jetson|qualcomm|nvidia|nxp|fastapi|vite"
    r")\b",
    re.I,
)
_OUTCOME_HINTS = re.compile(
    r"\b("
    r"shipped|deployed|reduced|improved|built|launched|delivered|cut|increased|"
    r"%\s*|\d+\s*%|latency|throughput|production|prototype|mvp"
    r")\b",
    re.I,
)
_WHY_HINTS = re.compile(
    r"\b("
    r"dod|sbir|sttr|tactical|edge|ddil|contested|logistics|c2|ugv|uav|drone|"
    r"mission|defense|govcloud|clearance|atak|autonom"
    r")\b",
    re.I,
)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def detect_slots(note: str) -> dict[str, bool]:
    text = note or ""
    return {
        "tools": bool(_TOOL_HINTS.search(text)),
        "outcome": bool(_OUTCOME_HINTS.search(text)),
        "why": bool(_WHY_HINTS.search(text)),
    }


def missing_slots(note: str) -> list[str]:
    filled = detect_slots(note)
    return [s for s in SLOTS if not filled.get(s)]


def build_facts(note: str, answers: Optional[dict[str, str]] = None) -> list[str]:
    facts: list[str] = []
    note = (note or "").strip()
    if note:
        facts.append(note)
    answers = answers or {}
    for slot in SLOTS:
        val = (answers.get(slot) or "").strip()
        if val:
            label = {"tools": "Tools", "outcome": "Outcome", "why": "Why it matters"}[slot]
            facts.append(f"{label}: {val}")
    # dedupe while preserving order
    seen: set[str] = set()
    out: list[str] = []
    for f in facts:
        key = f.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(f)
    return out


def omitted_slots(note: str, answers: Optional[dict[str, str]] = None, *, skip: bool = False) -> list[str]:
    if skip:
        return []
    answers = answers or {}
    filled = detect_slots(note)
    for slot in SLOTS:
        if (answers.get(slot) or "").strip():
            filled[slot] = True
    return [s for s in SLOTS if not filled.get(s)]
