"""Turn resume / capability text into a search profile (pure text → profile).

The LLM converts a resume into DSIP search queries + overlap keywords. If Ollama
is down, a deterministic stopword fallback keeps scans working.
"""
from __future__ import annotations

import re
from typing import Any, Optional

from .. import agents, catalog, ollama_client
from ..commons.text import STOPWORDS, dedupe, tokenize

PROFILE_SYSTEM = (
    "You extract a search profile from a resume or capability statement so it can "
    "be matched against DoD SBIR/STTR topic listings. Be concrete: prefer technologies, "
    "mission domains, and product nouns that would appear in a topic title "
    "(e.g. 'unmanned aerial systems', 'computer vision', 'C-UAS', 'RF sensing') "
    "over generic terms like 'engineering' or 'leadership'.\n"
    "Return ONLY JSON with keys: "
    '{"summary": string, '
    '"skills": [string], '
    '"domains": [string], '
    '"search_queries": [string], '
    '"keywords": [string]}. '
    "search_queries: 3-6 short DSIP search strings (2-4 words each). "
    "keywords: 12-30 lowercase phrases used for overlap scoring."
)


def fallback_profile(resume_text: str) -> dict[str, Any]:
    """Deterministic profile when the LLM is unavailable."""
    toks = tokenize(resume_text)
    counts: dict[str, int] = {}
    for t in toks:
        counts[t] = counts.get(t, 0) + 1
    ranked = sorted(counts, key=lambda w: (-counts[w], -len(w), w))
    keywords = [w for w in ranked if 3 < len(w) < 24][:24]
    queries: list[str] = []
    for i in range(0, min(len(keywords), 10), 2):
        pair = " ".join(keywords[i : i + 2])
        if pair:
            queries.append(pair)
    return {
        "summary": "Fallback keyword profile (LLM extract unavailable).",
        "skills": keywords[:12],
        "domains": [],
        "search_queries": queries[:5] or keywords[:3],
        "keywords": keywords,
        "_source": "fallback",
    }


async def extract_profile(resume_text: str) -> dict[str, Any]:
    text = (resume_text or "").strip()
    if not text:
        return fallback_profile("")
    try:
        out = await ollama_client.chat(
            PROFILE_SYSTEM,
            "RESUME / CAPABILITY STATEMENT:\n"
            f"{text[:8000]}\n\nRespond with ONLY the JSON described in your instructions.",
            temperature=0.2,
            format_json=True,
            light=True,
        )
        data = agents._safe_json(out)
        if data.get("raw") or not isinstance(data, dict):
            return fallback_profile(text)
        skills = dedupe([str(x) for x in (data.get("skills") or [])], 20)
        domains = dedupe([str(x) for x in (data.get("domains") or [])], 12)
        queries = dedupe([str(x) for x in (data.get("search_queries") or [])], 6)
        keywords = dedupe(
            [str(x) for x in (data.get("keywords") or [])] + skills + domains,
            40,
        )
        if not queries and not keywords:
            return fallback_profile(text)
        if not queries:
            queries = keywords[:4]
        profile = {
            "summary": str(data.get("summary") or "")[:800],
            "skills": skills,
            "domains": domains,
            "search_queries": queries,
            "keywords": keywords,
            "phrases": dedupe(keywords + skills + domains, 40),
            "_source": "llm",
        }
        try:
            # Embed the full resume/company text so it compares like-for-like
            # against the full-solicitation topic embeddings.
            body = (text or "").strip()
            embed_src = body[:6000] if len(body) >= 200 else catalog.embed_text(profile["phrases"], profile["summary"])
            vec = await ollama_client.embed(embed_src)
            if vec:
                profile["_embedding"] = vec
        except Exception:
            pass
        return profile
    except Exception:
        return fallback_profile(text)


def canned_queries(resume_text: str) -> list[str]:
    """Pull bullet lines under a '## Scout queries' heading, if present."""
    text = resume_text or ""
    lower = text.lower()
    marker = "## scout queries"
    idx = lower.find(marker)
    if idx == -1:
        return []
    rest = text[idx + len(marker) :]
    nxt = re.search(r"\n##\s+", rest)
    block = rest[: nxt.start()] if nxt else rest
    found: list[str] = []
    for line in block.splitlines():
        s = line.strip().lstrip("-*").strip()
        if s:
            found.append(s)
    return dedupe(found, 10)


def overlay_canned(resume_text: str, profile: dict[str, Any]) -> dict[str, Any]:
    extra = canned_queries(resume_text)
    if not extra:
        return profile
    tokens: list[str] = list(extra)
    for phrase in extra:
        for tok in re.findall(r"[A-Za-z][A-Za-z0-9+\-]{1,}", phrase):
            if tok.lower() not in STOPWORDS and len(tok) >= 3:
                tokens.append(tok)
    profile["search_queries"] = dedupe(extra, 8)
    profile["keywords"] = dedupe(tokens + list(profile.get("keywords") or []), 40)
    profile["_canned"] = True
    return profile
