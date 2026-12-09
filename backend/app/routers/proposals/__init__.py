"""Proposals API — drafts, persona reviews, drafting coach, task plans, cost.

This package splits what used to be one 1200-line router into focused modules:

    schemas.py      request/response data contracts
    prompts.py      LLM system prompts + persona catalog
    coach_logic.py  pure coach prompt-build + normalizers (unit-tested)
    cost_logic.py   pure BOM parsing + deterministic cost rollup
    _common.py      shared helpers (topic context, stream, sha)
    crud.py         proposal CRUD routes
    reviews.py      persona reviewer routes
    drafting.py     live feedback + huddle + coach routes
    tasks.py        technical-approach task-plan routes
    cost.py         Cost Studio routes (Dynomite + Budget Man)

`router` is the single aggregate mounted by main.py; endpoint paths are
unchanged. A few names are re-exported for back-compat (tests + imports).
"""
from fastapi import APIRouter

from . import cost, crud, drafting, past, reviews, tasks
from .coach_logic import _build_coach_prompt, _coach_bool, _normalize_coach
from .prompts import COACH_SYSTEM, PERSONAS, REVIEWER_SYSTEM
from .schemas import CoachRequest

router = APIRouter()

# Order matters: literal routes (/personas, /reviews/*) must register before
# crud's "/{pid}" so FastAPI doesn't try to parse them as an int pid.
# (Each sub-router carries the /api/proposals prefix + tags.)
router.include_router(past.router)
router.include_router(reviews.router)
router.include_router(drafting.router)
router.include_router(tasks.router)
router.include_router(cost.router)
router.include_router(crud.router)

__all__ = [
    "router",
    "PERSONAS",
    "REVIEWER_SYSTEM",
    "COACH_SYSTEM",
    "CoachRequest",
    "_build_coach_prompt",
    "_coach_bool",
    "_normalize_coach",
]
