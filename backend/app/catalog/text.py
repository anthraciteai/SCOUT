"""Open-vocabulary phrase extraction + the similarity math used for scoring.

Phrases are open vocabulary; kinds are optional display labels, never a closed
enum. `_ALIASES` folds Anthracite-specific synonyms so e.g. ULog still hits
"flight log" without a rigid taxonomy.
"""
from __future__ import annotations

import math
import re
from typing import Any, Optional

from .. import agents, ollama_client
from ..commons.text import strip_html as _strip_html

TAG_SYSTEM = (
    "You extract matching phrases from a DoD SBIR/STTR topic so a small-business "
    "capability statement can be compared to it. OPEN VOCABULARY: invent precise "
    "phrases from the text. Do not force the topic into a fixed taxonomy. If it is "
    "about something unusual, say that unusual thing.\n"
    "Return ONLY JSON: "
    '{"phrases": [string], '
    '"kinds": {"<phrase>": "mission|platform|capability|constraint|customer|other"}}.\n'
    "phrases: 8-25 short phrases (1-5 words). Include official keywords plus terms "
    "the listing buried in the objective/description. "
    "kinds is OPTIONAL grouping for display. Every phrase must stay in phrases even "
    "if you do not know a kind — use other. Never drop a phrase because it does not fit."
)

# Additive synonyms so Ken's ULog still hits "flight log" without a rigid enum.
_ALIASES: dict[str, list[str]] = {
    "ulog": ["flight log", "ulog", "px4 log", "black box"],
    "tak": ["tak", "atak", "wintak"],
    "cop": ["cop", "common operating picture", "situational awareness"],
    "ddil": ["ddil", "disconnected", "denied", "intermittent", "air-gapped", "air gapped"],
    "cuas": ["c-uas", "cuas", "counter-uas", "counter uas"],
    "jetson": ["jetson", "orin", "edge gpu", "nvidia"],
    "ollama": ["ollama", "on-device llm", "local llm", "air-gapped llm"],
    "mqtt": ["mqtt", "message bus"],
    "px4": ["px4", "autopilot", "ardupilot"],
}

_STOP = {
    "the", "and", "for", "with", "from", "that", "this", "are", "not", "our", "you",
    "your", "into", "onto", "than", "then", "also", "only", "have", "has", "was",
    "were", "will", "can", "any", "all", "use", "used", "using", "via",
}


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def fallback_phrases(topic: dict[str, Any]) -> dict[str, Any]:
    """No LLM: keywords, alias hits, product names — not a dump of every token."""
    phrases: list[str] = []
    raw_kw = topic.get("keywords") or ""
    if isinstance(raw_kw, list):
        phrases.extend(str(x) for x in raw_kw)
    else:
        phrases.extend(re.split(r"[,;|/]+", str(raw_kw)))
    for k in ("component", "command", "program", "technologyAreas", "modernizationPriorities"):
        v = topic.get(k)
        if isinstance(v, list):
            phrases.extend(str(x) for x in v)
        elif v:
            phrases.append(str(v))
    title = str(topic.get("topicTitle") or topic.get("title") or "")
    phrases.extend(re.findall(r"[A-Za-z][A-Za-z0-9+\-]{2,}", title))
    blob = _strip_html(
        " ".join(
            str(topic.get(k) or "")
            for k in ("description", "objective", "topicObjective", "topicDescription")
        )
    )
    lower = blob.lower()
    for syns in _ALIASES.values():
        if any(s.lower() in lower for s in syns):
            phrases.append(syns[0])
    phrases.extend(re.findall(r"\*\*([^*]{2,40})\*\*", blob))
    cleaned: list[str] = []
    seen: set[str] = set()
    for p in phrases:
        s = " ".join(str(p).strip().split())
        key = _norm(s)
        if len(key) < 3 or key in seen or key in _STOP:
            continue
        seen.add(key)
        cleaned.append(s[:60])
        if len(cleaned) >= 24:
            break
    return {"phrases": cleaned, "kinds": {}, "source": "fallback"}


async def extract_phrases(topic: dict[str, Any], full_text: str = "") -> dict[str, Any]:
    obj = _strip_html(str(topic.get("objective") or topic.get("topicObjective") or ""))
    desc = _strip_html(str(topic.get("description") or topic.get("topicDescription") or ""))
    title = str(topic.get("topicTitle") or topic.get("title") or "")
    body = _strip_html(str(full_text or "")).strip()
    # Prefer the full OCR'd solicitation when we have it: it carries tech areas,
    # modernization priorities, phases, requirements and buried capability terms
    # that the DSIP objective/description JSON omits. Fall back to the JSON body.
    if len(body) >= 200:
        src_block = f"FULL SOLICITATION TEXT (OCR of the official PDF):\n{body[:6000]}"
    elif len(obj) + len(desc) >= 80:
        src_block = f"OBJECTIVE:\n{obj[:2500]}\n\nDESCRIPTION:\n{desc[:3500]}"
    else:
        return fallback_phrases(topic)
    prompt = (
        f"TITLE: {title}\n"
        f"COMPONENT: {topic.get('component') or ''}\n"
        f"DSIP KEYWORDS: {topic.get('keywords') or ''}\n"
        f"{src_block}\n\n"
        "Respond with ONLY the JSON described."
    )
    try:
        out = await ollama_client.chat(TAG_SYSTEM, prompt, temperature=0.1, format_json=True, light=True)
        data = agents._safe_json(out)
        if not isinstance(data, dict) or data.get("raw"):
            return fallback_phrases(topic)
        phrases = []
        seen: set[str] = set()
        for p in data.get("phrases") or []:
            s = " ".join(str(p).strip().split())
            key = _norm(s)
            if len(key) < 3 or key in seen:
                continue
            seen.add(key)
            phrases.append(s[:80])
        kinds = {}
        if isinstance(data.get("kinds"), dict):
            kinds = {str(k): str(v) for k, v in data["kinds"].items() if k}
        if not phrases:
            return fallback_phrases(topic)
        fb = fallback_phrases(topic)
        for p in fb["phrases"]:
            key = _norm(p)
            if key not in seen:
                phrases.append(p)
                seen.add(key)
        return {"phrases": phrases[:30], "kinds": kinds, "source": "llm"}
    except Exception:
        return fallback_phrases(topic)


def expand_phrases(phrases: list[str]) -> set[str]:
    out: set[str] = set()
    for p in phrases or []:
        n = _norm(p)
        if n:
            out.add(n)
        for canon, alts in _ALIASES.items():
            if canon in n or any(_norm(a) in n or n in _norm(a) for a in alts):
                out.add(canon)
                out.update(_norm(a) for a in alts if _norm(a))
    return out


def jaccard(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / max(len(a | b), 1)


def cosine(a: Optional[list[float]], b: Optional[list[float]]) -> Optional[float]:
    if not a or not b or len(a) != len(b):
        return None
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return None
    return max(0.0, min(1.0, dot / (na * nb)))


def embed_text(phrases: list[str], title: str = "", extra: str = "") -> str:
    return " ".join([title] + list(phrases or []) + [extra])[:4000]
