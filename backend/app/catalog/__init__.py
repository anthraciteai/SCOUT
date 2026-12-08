"""Incremental open-window catalog: paginate DSIP, cache tags, optional embeddings.

Monthly solicitation drops show up as new topic_ids / changed fingerprints.
We only call details + LLM on the delta. Phrases are open vocabulary — kinds
are optional labels, never a closed enum.

Split from a single catalog.py; the public surface is unchanged and re-exported
here. Submodules:
  - text        : phrase extraction + similarity (jaccard/cosine/expand)
  - fingerprints: fingerprint / content_sha change detection
  - tags        : tag packs — parse + persist (topic/company/resume)
  - retag       : re-run tagging / a global agent (curation)
  - refresh     : the incremental catalog pass over the open window
  - query       : read-side serialization
  - enrich      : background full-window enrichment scheduling
"""
from __future__ import annotations

from .enrich import _enrich_all_job, enrich_running, schedule_enrich_all
from .fingerprints import _ms, content_sha, fingerprint
from .query import latest_pass, open_rows, serialize_index, serialize_pass
from .refresh import (
    _enrich,
    _enrich_cap,
    _row_from_summary,
    _topic_id,
    paginate_open_window,
    refresh_catalog,
)
from .retag import retag_topic, run_topic_agent
from .tags import (
    apply_published_tags,
    load_side_phrases,
    parse_embedding,
    parse_tags,
    refresh_company_tags_from_vault,
    refresh_resume_tags_from_bundle,
    refresh_resume_tags_from_text,
    write_company_tags,
    write_resume_tags,
    write_topic_tags,
)
from .text import (
    TAG_SYSTEM,
    cosine,
    embed_text,
    expand_phrases,
    extract_phrases,
    fallback_phrases,
    jaccard,
)

__all__ = [
    # text / similarity
    "TAG_SYSTEM",
    "fallback_phrases",
    "extract_phrases",
    "expand_phrases",
    "jaccard",
    "cosine",
    "embed_text",
    # fingerprints
    "fingerprint",
    "content_sha",
    # tags
    "parse_tags",
    "parse_embedding",
    "write_topic_tags",
    "write_company_tags",
    "apply_published_tags",
    "write_resume_tags",
    "load_side_phrases",
    "refresh_company_tags_from_vault",
    "refresh_resume_tags_from_text",
    "refresh_resume_tags_from_bundle",
    # retag
    "retag_topic",
    "run_topic_agent",
    # refresh pass
    "paginate_open_window",
    "refresh_catalog",
    # query
    "serialize_pass",
    "serialize_index",
    "open_rows",
    "latest_pass",
    # enrich
    "enrich_running",
    "schedule_enrich_all",
]
