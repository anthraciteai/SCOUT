"""The working conversation with an agent (prose, not the structured JSON run)."""
from __future__ import annotations

import json
from typing import Any

from .. import ollama_client
from ._common import _agent_prompt
from .personas import AGENTS, PRODUCT_LENS, canonical_agent
from .prompts import CHAT_ADDENDUM


def opening_message(name: str, result: dict[str, Any]) -> str:
    """Turn a structured agent run into the first bubble of the working log."""
    if not result:
        return ""
    if name == "Flint":
        lines = [
            "Here is what I would pitch from tools on your ME resume — not the company brochure.",
            "",
        ]
        for i, spark in enumerate(result.get("sparks") or [], 1):
            if not isinstance(spark, dict):
                continue
            title = spark.get("title") or f"Spark {i}"
            hook = spark.get("hook") or ""
            tools = ", ".join(str(t) for t in (spark.get("tools") or []) if t)
            lines.append(f"{i}. {title}" + (f" — {hook}" if hook else ""))
            if tools:
                lines.append(f"   Tools: {tools}")
        if result.get("left_field"):
            lines.append(f"\nLeft field: {result['left_field']}")
        fake = result.get("do_not_fake") or []
        if fake:
            lines.append("Do not fake: " + "; ".join(str(x) for x in fake))
        lines.append(
            "\nPush back if a license, ITAR, or missing skill kills a spark. I will substitute."
        )
        return "\n".join(lines).strip()
    if name == "Hewer":
        lift = result.get("heavy_lift")
        plan = result.get("adaptation_plan") or []
        lines = [
            f"Lift to adapt what you already have: {lift}/10." if lift is not None else "Lift notes:",
            result.get("lift_rationale") or "",
        ]
        if plan:
            lines.append("Adaptation plan:")
            lines.extend(f"- {step}" for step in plan[:6])
        lines.append("Tell me what you cannot ship (license, ITAR, missing kit) and I will re-plan.")
        return "\n".join(p for p in lines if p).strip()
    if name == "Collier":
        roles = result.get("roles_to_add") or []
        lines = ["Who to add so this bid is staffed:"]
        for r in roles[:5]:
            if isinstance(r, dict):
                why = r.get("why") or ""
                lines.append(f"- {r.get('role', 'role')}" + (f": {why}" if why else ""))
            else:
                lines.append(f"- {r}")
        lines.append("Say who you already have, or cannot bring, and I will restack the crew.")
        return "\n".join(lines).strip()
    if name == "Davy":
        take = result.get("quick_take") or ""
        caps = result.get("capabilities_in_play") or []
        lines = [
            f"Signal: {result.get('signal', '—')}. {take}",
            "Davy is the voice-activated C2 product — this is whether those capabilities meet the SBIR.",
        ]
        if caps:
            lines.append("In play: " + "; ".join(str(c) for c in caps[:6]))
        return "\n".join(lines).strip()
    if name == "Canari":
        return (
            f"Signal: {result.get('signal', '—')}. {result.get('quick_take') or ''}\n"
            "This is whether the SBIR maps to Canari’s goals and objectives, not a branch-mission check."
        ).strip()
    if name in ("Vein", "Vien"):
        return (
            f"{result.get('technical_summary') or 'Vein product take on file.'}\n"
            "Vein as a product — if a required approach is something VEIN does not ship, say so."
        ).strip()
    if name == "Anthracite":
        return (
            f"{result.get('customer_need') or result.get('strategic_value') or 'Business take on file.'}\n"
            "Constraints (license, teaming limits, transition) belong in this thread."
        ).strip()
    # generic fallback
    take = result.get("quick_take") or result.get("raw") or json.dumps(result)[:800]
    return str(take)


def _clip_history(history: list[dict[str, Any]], *, max_msgs: int = 24, max_chars: int = 14000) -> list[dict[str, Any]]:
    rows = [m for m in history if isinstance(m, dict) and (m.get("text") or m.get("content"))]
    rows = rows[-max_msgs:]
    total = 0
    kept: list[dict[str, Any]] = []
    for m in reversed(rows):
        text = str(m.get("text") or m.get("content") or "")
        total += len(text)
        if total > max_chars and kept:
            break
        kept.append(m)
    kept.reverse()
    return kept


async def chat_with_agent(
    name: str,
    topic_text: str,
    resume_text: str,
    history: list[dict[str, Any]],
    user_message: str,
    extra: str = "",
) -> str:
    """Continue a working conversation. Returns assistant prose (not JSON)."""
    name = canonical_agent(name)
    spec = AGENTS[name]
    try:
        temperature = min(0.7, float(spec.get("temperature") or 0.4) + 0.1)
    except (TypeError, ValueError):
        temperature = 0.4
    lens = PRODUCT_LENS.get(name, "")
    extra = f"{extra}\n\n{lens}".strip() if lens else extra
    briefing = _agent_prompt(topic_text, resume_text, extra)
    system = spec["system"].split("Return ONLY JSON")[0].strip() + "\n\n" + CHAT_ADDENDUM
    system += "\n\nWORKING CONTEXT (topic + resume + current draft):\n" + briefing[:9000]
    messages: list[dict[str, str]] = [{"role": "system", "content": system}]
    for m in _clip_history(history):
        role = "assistant" if str(m.get("role") or "").lower() in ("assistant", "agent") else "user"
        text = str(m.get("text") or m.get("content") or "").strip()
        if text:
            messages.append({"role": role, "content": text})
    messages.append({"role": "user", "content": user_message.strip()})
    return await ollama_client.chat_messages(messages, temperature=temperature, format_json=False)
