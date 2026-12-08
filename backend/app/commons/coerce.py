"""Defensive coercion of loosely-typed (often LLM-authored) values.

Portable: stdlib only, no SCOUT-domain knowledge.
"""
from __future__ import annotations

from typing import Any, Optional


def to_bool(x: Any, default: bool = False) -> bool:
    """Truthy from bools, None, or strings like "true"/"yes"/"1"."""
    if isinstance(x, bool):
        return x
    if x is None:
        return default
    return str(x).strip().lower() in ("true", "yes", "1")


def clamp(x: Any, lo: float, hi: float, default: Optional[float] = None) -> float:
    """Clamp x into [lo, hi]; non-numeric -> default (or lo)."""
    try:
        v = float(x)
    except (TypeError, ValueError):
        return default if default is not None else lo
    return max(lo, min(hi, v))


def clamp01(x: Any, default: float = 0.0) -> float:
    """Clamp into [0.0, 1.0] (e.g. a model confidence)."""
    return clamp(x, 0.0, 1.0, default)


def clamp_int(x: Any, lo: int, hi: int, default: Optional[int] = None) -> Optional[int]:
    """Round x to an int clamped into [lo, hi]; non-numeric -> default.

    `default=None` is explicitly allowed (returns None on bad input) — handy for
    optional scores where "no value" is distinct from a clamped number.
    """
    try:
        n = int(round(float(x)))
    except (TypeError, ValueError):
        return default
    return max(lo, min(hi, n))


def clean_str_list(value: Any, limit: Optional[int] = None) -> list[str]:
    """Coerce a str or list into a trimmed, non-empty list of strings.

    A bare string becomes a one-element list; anything else non-list -> []. With
    `limit`, the result is truncated.
    """
    if isinstance(value, str):
        value = [value] if value.strip() else []
    elif not isinstance(value, list):
        value = []
    out = [str(v).strip() for v in value if str(v).strip()]
    return out[:limit] if limit else out
