"""MASTER curation: review, edit, version and publish the GLOBAL solicitation
artifacts (OCR text, LLM tags, LLM summary, objectives, program office).

Every artifact is a list of immutable versions in the vault with a `published`
pointer (what everyone reads) and an optional `draft` (staged here). Publishing
also syncs the legacy/flat key the rest of SCOUT already reads, so consumers need
no change. Admin-gated: global artifacts are cross-tenant.

Split from a single curation.py router; endpoints and behavior are unchanged.
Read endpoints live in ``read_routes``; mutating ones in ``write_routes``; shared
key/model helpers in ``keys`` and manifest/examine logic in ``state``.
"""
from __future__ import annotations

from fastapi import APIRouter

from .read_routes import router as _read
from .write_routes import router as _write

router = APIRouter()
router.include_router(_read)
router.include_router(_write)

__all__ = ["router"]
