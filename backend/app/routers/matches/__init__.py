"""Inbox matches: scan DSIP against the active resume, list ranked results.

The council never runs here. Deep-score is a separate Analysis call from the UI.

Split from a single matches.py router; endpoints and behavior are unchanged.
Helper modules: scans (MatchScan selection) + payload (ranking payload + cache).
Sub-routers all carry the ``/api/matches`` prefix.
"""
from __future__ import annotations

from fastapi import APIRouter

from .listing import router as _listing
from .reason import router as _reason
from .rerank import router as _rerank
from .scan import router as _scan

router = APIRouter()
router.include_router(_listing)
router.include_router(_scan)
router.include_router(_rerank)
router.include_router(_reason)

__all__ = ["router"]
