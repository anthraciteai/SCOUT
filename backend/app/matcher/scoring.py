"""Score a topic against a profile: keyword overlap + phrase Jaccard + cosine.

No I/O beyond reading the catalog row. `score_topic` is the cheap keyword core;
`score_catalog_row` blends in tag Jaccard and the embedding cosine.
"""
from __future__ import annotations

import json
import re
from typing import Any, Optional

from .. import catalog
from ..commons.text import dedupe, strip_html
from ..config import settings
from ..identity import current_identity


def _topic_blob(topic: dict[str, Any]) -> tuple[str, str]:
    title = " ".join(
        str(topic.get(k) or "")
        for k in ("topicTitle", "title", "topicCode", "finalTopicCode")
    )
    body_parts = [
        topic.get("keywords"),
        topic.get("objective"),
        topic.get("topicObjective"),
        topic.get("description"),
        topic.get("topicDescription"),
        topic.get("component"),
        topic.get("command"),
        topic.get("technologyAreas"),
        topic.get("modernizationPriorities"),
        topic.get("program"),
    ]
    body = " ".join(strip_html(str(p)) for p in body_parts if p)
    return title, f"{title} {body}"


def _contains(haystack: str, needle: str) -> bool:
    n = needle.strip().lower()
    if len(n) < 3:
        return False
    if " " in n or "-" in n or "/" in n:
        return n in haystack
    return bool(re.search(rf"\b{re.escape(n)}\b", haystack))


# Tokens that match almost every topic in the DoD UAS / defense corpus. They
# carry little signal on their own, so they're heavily downweighted in scoring
# and never shown as a match reason. (A title ending in "…for Unmanned Aerial
# Systems" should NOT out-rank a topic that is actually about your tech.)
_DOMAIN_STOP = {
    "unmanned", "aerial", "air", "system", "systems", "vehicle", "vehicles",
    "technology", "technologies", "capability", "capabilities", "solution",
    "solutions", "platform", "platforms", "device", "devices", "data",
    "software", "hardware", "sensor", "sensors", "development", "design",
    "advanced", "novel", "defense", "military", "operational", "mission",
    "performance", "support", "integration", "analysis", "management", "small",
    "based", "enabled", "autonomous",
}


def _term_weight(term: str) -> float:
    """How discriminating a profile term is. Generic corpus words barely count;
    specific multi-word phrases and acronyms (C-UAS, PX4, ROS2, TAK) count more.
    This is a cheap stand-in for IDF without needing a corpus."""
    t = term.strip()
    low = t.lower()
    if low in _DOMAIN_STOP:
        return 0.3
    if " " in low or "-" in low or "/" in low:
        words = [w for w in re.split(r"[ \-/]+", low) if w]
        if words and all(w in _DOMAIN_STOP for w in words):
            return 0.4  # phrase built only from generic words, e.g. "unmanned aerial systems"
        return 2.0
    if len(t) <= 6 and (t.isupper() or any(c.isdigit() for c in t)):
        return 1.6  # acronym / model number: PX4, TAK, ROS2, LLM
    return 1.0


def score_topic(topic: dict[str, Any], profile: dict[str, Any]) -> tuple[float, list[str]]:
    title, blob = _topic_blob(topic)
    hay_title = title.lower()
    hay_all = blob.lower()
    terms = dedupe(
        list(profile.get("keywords") or [])
        + list(profile.get("skills") or [])
        + list(profile.get("domains") or []),
        40,
    )
    if not terms:
        return 0.0, []
    total_w = sum(_term_weight(t) for t in terms)
    hit_w = 0.0
    title_w = 0.0
    hits: list[str] = []
    title_hits: list[str] = []
    for term in terms:
        w = _term_weight(term)
        if _contains(hay_all, term):
            hits.append(term)
            hit_w += w
        if _contains(hay_title, term):
            title_hits.append(term)
            title_w += w
    # Reward absolute specific signal, not fraction-of-whole-profile (dividing
    # by the full profile size punishes people with broad resumes). Cap the
    # denominator so matching a handful of your *strong* terms already reads as
    # a strong match, while a pile of generic-word hits does not.
    denom = min(max(total_w, 1.0), 10.0)
    overlap = min(1.0, hit_w / denom)
    title_frac = min(title_w / 4.0, 1.0)
    score = 65.0 * overlap + 35.0 * title_frac
    score = max(0.0, min(100.0, round(score, 1)))
    # Cite specific matches only — generic corpus words (weight < 1) are noise.
    reasons: list[str] = []
    for t in title_hits:
        if _term_weight(t) >= 1.0:
            reasons.append(f"Title mentions “{t}”")
        if len(reasons) >= 4:
            break
    for t in hits:
        if t in title_hits or _term_weight(t) < 1.0:
            continue
        reasons.append(f"Matched “{t}”")
        if len(reasons) >= 6:
            break
    return score, reasons


def _cos_signal(cos: float) -> float:
    """Stretch the meaningful band of embedding cosine into 0..1.

    We embed the *full* solicitation text against the full resume/company text
    (nomic-embed-text). On that full-text basis the floor for unrelated pairs
    sits around ~0.55 and a genuinely on-point match tops out near ~0.80, so raw
    cosine badly understates real fit. Empirical band over the open window:
    min ~0.55, median ~0.69, max ~0.81. Map [0.55, 0.80] -> [0, 1], clamped.
    (Phrase-bag embeddings used to floor near 0.42; full text raised that.)"""
    lo, hi = 0.55, 0.80
    return max(0.0, min(1.0, (cos - lo) / (hi - lo)))


def score_catalog_row(row, profile: dict[str, Any]) -> tuple[float, list[str], list[str]]:
    """Blend keyword overlap, open-vocab phrase Jaccard, and optional cosine."""
    try:
        topic = json.loads(row.raw_json or "{}")
    except json.JSONDecodeError:
        topic = {}
    kw_score, reasons = score_topic(topic, profile)
    tags = catalog.parse_tags(row.tags_json)
    phrases = [str(p) for p in (tags.get("phrases") or []) if p]
    ident = current_identity()
    side = catalog.load_side_phrases(
        (ident.company_id if ident else None) or settings.default_company,
        ident.user_id if ident else None,
    )
    prof = (
        list(profile.get("phrases") or [])
        + list(profile.get("keywords") or [])
        + list(profile.get("skills") or [])
        + list(profile.get("domains") or [])
        + list(side)
    )
    shared = catalog.expand_phrases(prof) & catalog.expand_phrases(phrases)
    jac = catalog.jaccard(catalog.expand_phrases(prof), catalog.expand_phrases(phrases))
    tag_score = round(100.0 * jac, 1)
    vec_t = catalog.parse_embedding(row.embedding_json)
    vec_r = profile.get("_embedding") if isinstance(profile.get("_embedding"), list) else None
    cos = catalog.cosine(vec_t, vec_r)
    if cos is None:
        score = 0.6 * kw_score + 0.4 * tag_score
    else:
        # Lean on semantic similarity: it catches "Counter-Unmanned Aerial
        # Systems" ≈ "C-UAS" that literal keyword overlap misses, and resists
        # the generic-word inflation that keyword overlap is prone to. The
        # cosine is stretched first (see _cos_signal) because nomic-embed-text
        # never drops near 0 — raw cosine badly understates real fit.
        cs = _cos_signal(cos)
        score = 0.4 * kw_score + 0.15 * tag_score + 0.45 * (cs * 100.0)
        reasons.append(f"Embedding {cos:.2f}")
    for p in list(shared)[:4]:
        reasons.insert(0, f"Tag “{p}”")
    score = max(0.0, min(100.0, round(score, 1)))
    return score, reasons[:8], phrases


def _topic_id(topic: dict[str, Any]) -> Optional[str]:
    tid = topic.get("topicId") or topic.get("id")
    return str(tid) if tid else None
