"""Scout Commons (a.k.a. ScoutCommonsLibs) — portable utility library.

Product-agnostic helpers that were previously reimplemented across SCOUT
modules. Everything here is stdlib-only and carries NO SCOUT-domain knowledge,
so it can be lifted into other products as-is. Domain-specific shared code
(grounding rule, topic summarization, roster formatting) deliberately lives
elsewhere.

See LEDGER.md for the running inventory of consolidated duplicates and the
migration backlog.
"""
from .coerce import clamp, clamp01, clamp_int, clean_str_list, to_bool
from .hashing import sha16, sha_hex
from .jsonx import extract_json_object, payload_empty, strip_code_fence
from .text import STOPWORDS, dedupe, strip_html, tokenize

__all__ = [
    # jsonx
    "extract_json_object",
    "payload_empty",
    "strip_code_fence",
    # coerce
    "to_bool",
    "clamp",
    "clamp01",
    "clamp_int",
    "clean_str_list",
    # hashing
    "sha16",
    "sha_hex",
    # text
    "strip_html",
    "tokenize",
    "dedupe",
    "STOPWORDS",
]
