"""LLM-written "why this matched" reasons for the top-scoring topics only.

One model at a time on a 12 GB card, so the reason pass is capped. Parsing is
tolerant of fenced / truncated JSON (via app.commons.jsonx).
"""
from __future__ import annotations

from typing import Any

from .. import ollama_client
from ..commons.jsonx import extract_json_object, strip_code_fence
from ..commons.text import dedupe
from .scoring import _topic_blob

# Topics below this barely overlap the resume. Don't spend a GPU slot on them.
REASON_MIN_SCORE = 8.0
# One model at a time on a 12 GB card. Cap the reason pass so re-rank stays minutes.
REASON_LIMIT = 8
_VERDICTS = ("write today", "worth a look", "stretch")

REASON_SYSTEM = (
    "You explain why a DoD SBIR/STTR topic matched this applicant. "
    "Use only the profile and the overlap listed. Do not invent experience they do not have. "
    "If the topic is really about something else, say that stretch plainly. "
    "Write 2-3 sentences a capture lead could say out loud. "
    "End with one line, exactly one of: "
    "Verdict: write today    Verdict: worth a look    Verdict: stretch."
)


def topics_for_reasons(scored: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The rows that look like matches: highest scores, above the noise floor."""
    ranked = sorted(scored, key=lambda x: -float(x.get("score") or 0))
    out: list[dict[str, Any]] = []
    for item in ranked:
        if float(item.get("score") or 0) < REASON_MIN_SCORE:
            break
        out.append(item)
        if len(out) >= REASON_LIMIT:
            break
    return out


def parse_match_reason(text: str) -> str:
    """Pull a usable reason out of model JSON or plain sentences.

    Empty string means the model did not actually answer.
    """
    text = strip_code_fence(text or "")
    if not text:
        return ""
    if "{" in text:
        parsed = _parse_reason_json(text)
        if parsed:
            return parsed
    if len(text) < 40:
        return ""
    return text


def _parse_reason_json(text: str) -> str:
    data = extract_json_object(text)
    if not isinstance(data, dict) or data.get("raw"):
        return ""
    reason = ""
    for key in ("reason", "match_reason", "explanation", "why"):
        candidate = str(data.get(key) or "").strip()
        if len(candidate) >= 40:
            reason = candidate
            break
    if len(reason) < 40:
        return ""
    verdict = str(data.get("verdict") or "").lower().replace("verdict:", "").strip().rstrip(".")
    if verdict not in _VERDICTS:
        tail = text[text.rfind("}") + 1 :].lower()
        verdict = next((name for name in _VERDICTS if name in tail), "")
    if verdict in _VERDICTS and "verdict:" not in reason.lower():
        return f"{reason} Verdict: {verdict}."
    return reason


def _reason_prompt(item: dict[str, Any], profile: dict[str, Any]) -> str:
    topic = item.get("topic") if isinstance(item.get("topic"), dict) else {}
    title = topic.get("topicTitle") or topic.get("title") or item.get("topic_id") or ""
    code = topic.get("topicCode") or topic.get("finalTopicCode") or ""
    _, blob = _topic_blob(topic)
    objective = blob[:900]
    terms = dedupe(
        list(profile.get("phrases") or [])
        + list(profile.get("keywords") or [])
        + list(profile.get("skills") or [])
        + list(profile.get("domains") or []),
        16,
    )
    summary = str(profile.get("summary") or "")[:500]
    reasons = [str(r) for r in (item.get("reasons") or [])][:8]
    phrases = [str(p) for p in (item.get("phrases") or [])][:8]
    return (
        f"TOPIC: {code} — {title}\n"
        f"SCORE: {item.get('score')}\n"
        f"KEYWORD HITS: {reasons}\n"
        f"TOPIC PHRASES: {phrases}\n"
        f"APPLICANT SUMMARY: {summary or '(none)'}\n"
        f"APPLICANT TERMS: {terms}\n"
        f"TOPIC TEXT:\n{objective}\n\n"
        "Say why this matched, in the JSON shape you were given."
    )


async def explain_match_reason(
    item: dict[str, Any], profile: dict[str, Any]
) -> str:
    """One short LLM reason. Empty string if the model returns nothing usable."""
    out = await ollama_client.chat_final(
        REASON_SYSTEM,
        _reason_prompt(item, profile),
        temperature=0.2,
        think=False,
        num_predict=1600,
        light=True,
    )
    return parse_match_reason(out)


async def write_match_reasons(
    scored: list[dict[str, Any]], profile: dict[str, Any]
) -> None:
    """Fill llm_reason on the topics that seem to match. Leaves the rest alone."""
    from .. import jobs  # local import avoids a cycle

    targets = topics_for_reasons(scored)
    total = len(targets)
    for i, item in enumerate(targets):
        jobs.progress(f"Writing why match {i + 1} of {total} fits…", 72 + int(18 * i / max(total, 1)))
        try:
            reason = await explain_match_reason(item, profile)
        except Exception:
            reason = ""
        if reason:
            item["llm_reason"] = reason
