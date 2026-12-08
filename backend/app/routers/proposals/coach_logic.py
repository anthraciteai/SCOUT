"""Pure logic for the per-requirement drafting coach (no I/O, unit-tested)."""
from typing import Any

from .schemas import CoachRequest


def _coach_roster_block(roster: list) -> str:
    lines: list[str] = []
    for m in (roster or [])[:25]:
        if not isinstance(m, dict):
            continue
        nm = m.get("display_name") or m.get("user_id") or ""
        sk = m.get("skills")
        sk = ", ".join(str(s) for s in sk) if isinstance(sk, list) else (sk or "")
        lines.append(f"- {nm}: {sk}".rstrip().rstrip(":"))
    return "\n".join(lines) or "(no roster on file)"


def _build_coach_prompt(body: CoachRequest, me_text: str, roster: list, topic_ctx: str) -> str:
    answer = (body.user_answer or "").strip()
    mode = "JUDGE_AND_IMPROVE" if answer else "RECOMMEND"
    me_block = (me_text or "(no resume on file)")[:6000]
    parts: list[str] = [f"MODE: {mode}", topic_ctx or ""]
    parts.append("\nREQUIREMENT TO ADDRESS:")
    parts.append(f"- Need: {body.need}")
    parts.append(f"- Current fit status (from Fit scoring vs the writer's experience): {body.status}")
    if body.matched_capability:
        parts.append(f"- What the writer already has (matched capability): {body.matched_capability}")
    if body.evidence:
        parts.append(f"- Evidence found in their experience: {body.evidence}")
    if body.vol2_section:
        parts.append(f"- Volume 2 section this maps to: {body.vol2_section}")
    parts.append(
        "\nWRITER'S REAL EXPERIENCE (ME / resume — the ONLY source of truth for their capabilities):\n"
        + me_block
    )
    parts.append("\nTEAMMATE ROSTER (names + skills — may be cited by name):\n" + _coach_roster_block(roster))
    if answer:
        parts.append("\nWRITER'S PROPOSED ANSWER FOR THIS REQUIREMENT:\n" + answer[:4000])
        parts.append(
            "\nTASK: Judge (advisory) whether this answer specifically and credibly addresses the "
            "requirement, substantiated by the experience above. Then provide an improved, fully "
            "grounded version in `suggestion`. Set sufficient=true only if the answer genuinely "
            "stands on its own; otherwise list exactly what is still missing."
        )
    else:
        parts.append(
            "\nTASK: The writer has not answered yet. Recommend how THEY — given the experience and "
            "roster above — should address this requirement. Put concrete, grounded, Volume-2-ready "
            "text in `suggestion`. Set sufficient=false and make `verdict` a short 'starting point' note."
        )
    parts.append(
        "\nReturn ONLY this JSON object:\n"
        "{\n"
        '  "sufficient": true,\n'
        '  "verdict": "one plain-language sentence",\n'
        '  "missing": ["specific thing still needed"],\n'
        '  "suggestion": "concrete Volume-2-ready text grounded ONLY in the experience/roster above",\n'
        '  "grounded": true,\n'
        '  "is_true_gap": false,\n'
        '  "confidence": 0.0\n'
        "}\n"
        "If nothing in the experience substantiates this requirement, set is_true_gap=true and "
        "grounded=false and make `suggestion` an honest teaming / Phase-I-standup recommendation — "
        "do NOT fabricate experience."
    )
    return "\n".join(p for p in parts if p)


def _coach_bool(x: Any, default: bool = False) -> bool:
    if isinstance(x, bool):
        return x
    if x is None:
        return default
    return str(x).strip().lower() in ("true", "yes", "1")


def _normalize_coach(data: dict) -> dict:
    missing = data.get("missing")
    if isinstance(missing, str):
        missing = [missing] if missing.strip() else []
    elif not isinstance(missing, list):
        missing = []
    missing = [str(m).strip() for m in missing if str(m).strip()][:6]
    try:
        conf = max(0.0, min(1.0, float(data.get("confidence"))))
    except (TypeError, ValueError):
        conf = 0.0
    return {
        "sufficient": _coach_bool(data.get("sufficient")),
        "verdict": str(data.get("verdict") or "").strip(),
        "missing": missing,
        "suggestion": str(data.get("suggestion") or "").strip(),
        "grounded": _coach_bool(data.get("grounded")),
        "is_true_gap": _coach_bool(data.get("is_true_gap")),
        "confidence": conf,
    }
