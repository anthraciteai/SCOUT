"""Lightweight per-operation usage accounting for cost visibility and guardrails."""
from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any

from .vault import get_vault


def _day_key(ts: float | None = None) -> str:
    now = datetime.fromtimestamp(ts or time.time(), tz=timezone.utc)
    return now.strftime("%Y-%m-%d")


def record_event(
    *,
    op: str,
    company_id: str,
    user_id: str,
    topic_id: str = "",
    model: str = "",
    meta: dict[str, Any] | None = None,
) -> None:
    v = get_vault()
    day = _day_key()
    key = f"usage/{day}/{company_id}.json"
    cur = v.read_json(key) or {}
    events = list(cur.get("events") or [])
    row = {
        "at": datetime.now(tz=timezone.utc).isoformat().replace("+00:00", "Z"),
        "op": op,
        "company_id": company_id,
        "user_id": user_id,
        "topic_id": topic_id,
        "model": model,
        "meta": meta or {},
    }
    events.append(row)
    # Keep one-day file bounded.
    v.write_json(key, {"events": events[-5000:]}, compact=True)


def count_events(
    *,
    op: str,
    company_id: str,
    user_id: str | None = None,
    day: str | None = None,
) -> int:
    v = get_vault()
    d = day or _day_key()
    key = f"usage/{d}/{company_id}.json"
    cur = v.read_json(key) or {}
    events = list(cur.get("events") or [])
    n = 0
    for e in events:
        if str(e.get("op") or "") != op:
            continue
        if user_id and str(e.get("user_id") or "") != user_id:
            continue
        n += 1
    return n

