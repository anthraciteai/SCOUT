"""Cheap SCOUT ranker: extract a profile, search DSIP, score keyword overlap.

No council agents run here. The LLM turns a resume into search queries, then
writes a short reason for the topics that actually score. If Ollama is down, a
stopword fallback still scans and the keyword tags remain.

This package was split from a single matcher.py; the public surface is
unchanged and re-exported here. Submodules:
  - profile_extract : resume text -> search profile (pure)
  - profile_source  : resolve me/employee/company source + persist profile
  - scoring         : topic vs profile scoring (keyword + Jaccard + cosine)
  - search          : gather candidate topics from DSIP
  - reasons         : LLM "why match" generation for the top topics
  - persistence     : per-LLM match caches (write/read/average)
  - scan            : run_scan orchestration
"""
from __future__ import annotations

# Portable text helpers now live in app.commons; keep the historical private
# names importable (tests + any legacy callers) as drop-in aliases.
from ..commons.text import dedupe as _uniq
from ..commons.text import strip_html as _strip_html
from ..commons.text import tokenize as _tokens
from .persistence import (
    average_matches,
    list_cached_llm_keys,
    matches_for_llm,
    norm_llm_key,
    pack_fingerprint,
    persist_scan,
    serialize_match,
)
from .profile_extract import (
    PROFILE_SYSTEM,
    canned_queries,
    extract_profile,
    fallback_profile,
    overlay_canned,
)
from .profile_source import (
    _bundle_for,
    _company_only_text,
    _profile_source,
    ensure_profile,
    profile_is_stale,
)
from .reasons import (
    REASON_LIMIT,
    REASON_MIN_SCORE,
    REASON_SYSTEM,
    explain_match_reason,
    parse_match_reason,
    topics_for_reasons,
    write_match_reasons,
)
from .scan import run_scan
from .scoring import (
    _contains,
    _cos_signal,
    _term_weight,
    _topic_blob,
    _topic_id,
    score_catalog_row,
    score_topic,
)
from .search import gather_candidates

__all__ = [
    # profile
    "PROFILE_SYSTEM",
    "fallback_profile",
    "extract_profile",
    "canned_queries",
    "overlay_canned",
    "profile_is_stale",
    "ensure_profile",
    "_company_only_text",
    "_bundle_for",
    "_profile_source",
    # scoring
    "score_topic",
    "score_catalog_row",
    "_topic_blob",
    "_contains",
    "_term_weight",
    "_cos_signal",
    "_topic_id",
    # search
    "gather_candidates",
    # reasons
    "topics_for_reasons",
    "parse_match_reason",
    "explain_match_reason",
    "write_match_reasons",
    "REASON_MIN_SCORE",
    "REASON_LIMIT",
    "REASON_SYSTEM",
    # persistence
    "norm_llm_key",
    "pack_fingerprint",
    "persist_scan",
    "matches_for_llm",
    "list_cached_llm_keys",
    "average_matches",
    "serialize_match",
    # scan
    "run_scan",
    # text helper aliases (legacy private names)
    "_strip_html",
    "_tokens",
    "_uniq",
]
