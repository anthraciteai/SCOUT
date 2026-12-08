"""Run the agent council on selected topics.

Split from a single analysis.py router; endpoints and behavior are unchanged.
Each sub-router carries the ``/api/analysis`` prefix; the aggregate includes
them so literal routes register BEFORE listing's int ``/{run_id}`` (which must
come last or it would shadow ``/agents``).
"""
from __future__ import annotations

from fastapi import APIRouter

from .agent import router as _agent
from .brief import router as _brief
from .chat import router as _chat
from .council import router as _council
from .listing import router as _listing

router = APIRouter()
router.include_router(_council)
router.include_router(_agent)
router.include_router(_chat)
router.include_router(_brief)
router.include_router(_listing)  # last: owns int /{run_id}

__all__ = ["router"]
