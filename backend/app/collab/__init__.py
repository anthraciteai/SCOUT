"""Group-desk collaboration: shareable approach cards, cheap overlap, cached Collier.

Private draft.md never goes on the desk. Flint sparks + heading skeletons become
sbir/{topic}/{company}/shared/approaches/{user}.json. Set-diff flags overlap;
Collier only sees the cards plus that report.

Split from a single collab.py module; public API is unchanged. Hashes now come
from ScoutCommonsLibs (``commons.sha16`` / ``sha_hex``) via ``_util``.
"""
from __future__ import annotations

from ._util import content_sha, fingerprint
from .cards import extract_card, publish_card, sync_cards
from .desk import load_cached, promote_into_shared, refresh_collab, workspace_collab
from .llm import COLLIER_DESK, suggest
from .overlap import overlap_report

__all__ = [
    "content_sha",
    "fingerprint",
    "extract_card",
    "publish_card",
    "sync_cards",
    "overlap_report",
    "COLLIER_DESK",
    "suggest",
    "load_cached",
    "workspace_collab",
    "refresh_collab",
    "promote_into_shared",
]
