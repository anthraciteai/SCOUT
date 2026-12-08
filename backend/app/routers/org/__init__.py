"""Org desk + per-SBIR workspace. Cached council/Flint live in the vault.

Split from a single org.py router; endpoints and behavior are unchanged.
Sub-routers (all under ``/api/org``): company (profile/mission/products),
employees (roster), workspace (per-SBIR). Shared: schemas, _common, products.
"""
from __future__ import annotations

from fastapi import APIRouter

from .company import router as _company
from .employees import router as _employees
from .workspace import router as _workspace

router = APIRouter()
router.include_router(_company)
router.include_router(_employees)
router.include_router(_workspace)

__all__ = ["router"]
