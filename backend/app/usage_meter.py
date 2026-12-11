"""Lightweight per-operation usage accounting for cost visibility and guardrails.

Two ledgers per company in the vault:
  usage/{YYYY-MM-DD}/{company}.json   event log for the day (ops)
  usage/months/{YYYY-MM}/{company}.json  running month totals: op counts and
                                          LLM tokens + estimated USD per model
"""
from __future__ import annotations

import threading
import time
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone
from typing import Any, Iterator

from .vault import get_vault

# USD per 1M tokens (input, output), Bedrock on-demand list prices. Unknown
# models fall back to the gpt-oss-120b rate so cost is never silently zero.
_PRICES: dict[str, tuple[float, float]] = {
    "gpt-oss-120b": (0.15, 0.60),
    "gpt-oss-20b": (0.07, 0.30),
    "nova-micro": (0.035, 0.14),
    "nova-lite": (0.06, 0.24),
    "nova-pro": (0.80, 3.20),
    "claude-3-5-haiku": (0.80, 4.00),
    "claude-3-5-sonnet": (3.00, 15.00),
    "gemma": (0.20, 0.40),
    "qwen3-32b": (0.15, 0.60),
    "llama3-3-70b": (0.72, 0.72),
    "mistral-large": (2.00, 6.00),
    "deepseek": (1.35, 5.40),
    "titan-embed": (0.02, 0.0),
}
_DEFAULT_PRICE = _PRICES["gpt-oss-120b"]

_OP: ContextVar[str] = ContextVar("scout_llm_op", default="")
_LOCK = threading.Lock()


def _day_key(ts: float | None = None) -> str:
    now = datetime.fromtimestamp(ts or time.time(), tz=timezone.utc)
    return now.strftime("%Y-%m-%d")


def _month_key(ts: float | None = None) -> str:
    return _day_key(ts)[:7]


def _month_path(company_id: str, month: str | None = None) -> str:
    return f"usage/months/{month or _month_key()}/{company_id}.json"


def price_for(model: str) -> tuple[float, float]:
    low = (model or "").lower()
    for key, price in _PRICES.items():
        if key in low:
            return price
    return _DEFAULT_PRICE


def estimate_usd(model: str, input_tokens: int, output_tokens: int) -> float:
    pin, pout = price_for(model)
    return (input_tokens * pin + output_tokens * pout) / 1_000_000


@contextmanager
def metered(op: str) -> Iterator[None]:
    """Label every LLM call inside this block with `op` in the token ledger."""
    token = _OP.set(op)
    try:
        yield
    finally:
        _OP.reset(token)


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
    with _LOCK:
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

        mkey = _month_path(company_id)
        month = v.read_json(mkey) or {}
        ops = dict(month.get("ops") or {})
        ops[op] = int(ops.get(op) or 0) + 1
        month["ops"] = ops
        v.write_json(mkey, month, compact=True)


def record_tokens(model: str, input_tokens: int, output_tokens: int) -> None:
    """Add one LLM call's token usage to the caller's company month ledger."""
    if not (input_tokens or output_tokens):
        return
    try:
        from .identity import current_identity

        ident = current_identity()
        company_id = ident.company_id if ident else "_system"
        op = _OP.get() or "other"
        usd = estimate_usd(model, input_tokens, output_tokens)
        v = get_vault()
        mkey = _month_path(company_id)
        with _LOCK:
            month = v.read_json(mkey) or {}
            tokens = dict(month.get("tokens") or {})
            row = dict(tokens.get(model) or {})
            row["calls"] = int(row.get("calls") or 0) + 1
            row["input"] = int(row.get("input") or 0) + int(input_tokens)
            row["output"] = int(row.get("output") or 0) + int(output_tokens)
            row["usd"] = round(float(row.get("usd") or 0.0) + usd, 6)
            tokens[model] = row
            by_op = dict(month.get("usd_by_op") or {})
            by_op[op] = round(float(by_op.get(op) or 0.0) + usd, 6)
            month["tokens"] = tokens
            month["usd_by_op"] = by_op
            month["usd"] = round(float(month.get("usd") or 0.0) + usd, 6)
            v.write_json(mkey, month, compact=True)
    except Exception:
        pass


def month_usage(company_id: str, month: str | None = None) -> dict[str, Any]:
    cur = get_vault().read_json(_month_path(company_id, month)) or {}
    return {
        "month": month or _month_key(),
        "company_id": company_id,
        "ops": cur.get("ops") or {},
        "tokens": cur.get("tokens") or {},
        "usd_by_op": cur.get("usd_by_op") or {},
        "usd": float(cur.get("usd") or 0.0),
    }


def count_month(*, op: str, company_id: str, month: str | None = None) -> int:
    cur = get_vault().read_json(_month_path(company_id, month)) or {}
    return int((cur.get("ops") or {}).get(op) or 0)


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


def count_forced(*, company_id: str, topic_id: str, day: str | None = None) -> int:
    """Forced (cache-bypassing) council runs on one topic today."""
    v = get_vault()
    cur = v.read_json(f"usage/{day or _day_key()}/{company_id}.json") or {}
    return sum(
        1
        for e in cur.get("events") or []
        if e.get("op") == "council_run"
        and e.get("topic_id") == topic_id
        and (e.get("meta") or {}).get("forced")
    )
