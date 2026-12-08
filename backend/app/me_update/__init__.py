"""Hard-capped ME update: slot heuristics → confirm → one polish LLM call.

Split from a single me_update.py module; the public API is unchanged.
``slots`` holds the pure heuristics; ``thread`` the stateful update flow.
"""
from __future__ import annotations

from .slots import (
    QUESTIONS,
    SLOTS,
    build_facts,
    detect_slots,
    missing_slots,
    omitted_slots,
)
from .thread import (
    accept_update,
    answer_update,
    confirm_update,
    reject_update,
    start_update,
)

__all__ = [
    "SLOTS",
    "QUESTIONS",
    "detect_slots",
    "missing_slots",
    "build_facts",
    "omitted_slots",
    "start_update",
    "answer_update",
    "confirm_update",
    "accept_update",
    "reject_update",
]
