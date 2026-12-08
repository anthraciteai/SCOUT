"""Lightweight text normalization for keyword overlap / search.

Portable: stdlib only, no SCOUT-domain knowledge. Behavior matches the original
matcher helpers exactly so adoption is a drop-in.
"""
from __future__ import annotations

import re
from typing import Optional

#: Common English + resume filler words dropped before overlap scoring.
STOPWORDS: set[str] = {
    "a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "with", "by",
    "from", "as", "at", "is", "are", "was", "were", "be", "been", "being",
    "this", "that", "these", "those", "it", "its", "we", "our", "you", "your",
    "i", "my", "me", "they", "them", "their", "he", "she", "his", "her",
    "have", "has", "had", "do", "does", "did", "will", "would", "can", "could",
    "should", "may", "might", "must", "not", "no", "yes", "if", "then", "than",
    "so", "such", "into", "over", "after", "before", "about", "between",
    "through", "during", "without", "within", "also", "more", "most", "other",
    "new", "used", "using", "use", "including", "include", "based", "work",
    "working", "worked", "experience", "experienced", "skills", "skill",
    "responsible", "responsibilities", "team", "teams", "project", "projects",
    "role", "roles", "years", "year", "strong", "ability", "able", "well",
    "across", "various", "related", "etc", "via", "per", "all", "any",
    "company", "inc", "llc", "ltd", "university", "bachelor", "master",
    "resume", "summary", "objective", "professional", "position", "positions",
}


def strip_html(s: Optional[str]) -> str:
    """Drop HTML tags, leaving the text (tolerant of None)."""
    return re.sub(r"<[^>]+>", " ", s or "")


def tokenize(text: Optional[str]) -> list[str]:
    """Lowercase content words (>=3 chars), minus stopwords and bare digits."""
    words = re.findall(r"[a-zA-Z][a-zA-Z0-9+\-/]{2,}", (text or "").lower())
    return [w for w in words if w not in STOPWORDS and not w.isdigit()]


def dedupe(items: list[str], limit: Optional[int] = None) -> list[str]:
    """Case-insensitive de-dup preserving order, dropping stopwords/blanks."""
    out: list[str] = []
    seen: set[str] = set()
    for raw in items:
        s = " ".join(str(raw).strip().split())
        if not s:
            continue
        key = s.lower()
        if key in seen or key in STOPWORDS:
            continue
        seen.add(key)
        out.append(s)
        if limit and len(out) >= limit:
            break
    return out
