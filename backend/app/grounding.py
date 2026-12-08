"""Shared grounding rule for every LLM agent.

Single source of truth for the no-fabrication guardrail. Each agent still states
its OWN source of truth (the ME/resume + roster, or the solicitation text); this
clause is the universal "never invent" rule appended to the system prompt so the
behavior is consistent and maintained in one place.

TODO (feature-flagged, NOT yet implemented — see settings.llm_self_ground):
    Self-grounding when unsure. When an agent is low-confidence about an answer,
    have it re-call itself with an extra pass that re-grounds the draft answer to
    the topic's goals/requirements (e.g. the objectives / program-office agent
    output) before returning. Gate behind `settings.llm_self_ground` (default
    OFF) until the current workflow has been evaluated, so we don't change
    behavior or spend extra tokens by default.
"""

GROUNDING_RULE = (
    "GROUNDING (non-negotiable): Use ONLY the material provided to you in this "
    "request as your source of truth. Never invent personnel, past performance, "
    "customers, contract or award numbers, certifications, clearances, prior art, "
    "citations, or capabilities that are not present in that material. If a claim "
    "cannot be substantiated from what you were given, say so plainly instead of "
    "fabricating — an honest gap is more useful than a confident invention."
)


def with_grounding(system: str) -> str:
    """Append the shared grounding rule to an agent's system prompt."""
    base = (system or "").rstrip()
    return f"{base}\n\n{GROUNDING_RULE}"
