"""Manage the applicant's resume / capabilities used by the matcher and agents.

Split from a single resume.py router; endpoints and behavior are unchanged.
``me_routes`` owns the literal ``/me*`` paths and is included first so the typed
``GET /{rid}`` (int) in ``crud_routes`` never shadows them.
"""
from __future__ import annotations

from fastapi import APIRouter

from .crud_routes import router as _crud
from .me_routes import router as _me

router = APIRouter()
router.include_router(_me)
router.include_router(_crud)

__all__ = ["router"]
