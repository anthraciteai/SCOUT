"""Model-agnostic JSON extraction from LLM replies.

Works whether the model puts the answer in `content`, `thinking`, fences, or
truncates mid-object. This is the canonical implementation; `app.json_extract`
re-exports it for back-compat.

Portable: stdlib only, no SCOUT-domain knowledge.
"""
from __future__ import annotations

import json
import re
from typing import Any, Optional

_FENCE = re.compile(r"```(?:json)?\s*([\s\S]*?)```", re.IGNORECASE)


def strip_code_fence(text: str) -> str:
    """Remove a surrounding ```/```json code fence, returning the inner text.

    Tolerant of a fence that was opened but never closed (stream cut off).
    """
    t = (text or "").strip()
    if not t.startswith("```"):
        return t
    t = t.strip("`").strip()
    if "\n" in t:
        t = t.split("\n", 1)[1]
    if t.endswith("```"):
        t = t[: t.rfind("```")].strip()
    return t.strip()


def payload_empty(obj: Any) -> bool:
    """True when parsed JSON has no useful fields (e.g. {})."""
    if not isinstance(obj, dict):
        return False
    if obj.get("raw") and len(obj) == 1:
        return True
    for v in obj.values():
        if isinstance(v, str) and v.strip():
            return False
        if isinstance(v, list) and v:
            return False
        if isinstance(v, dict) and v:
            return False
        if isinstance(v, bool):
            return False
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            return False
    return True


def _loads(text: str) -> Optional[Any]:
    try:
        return json.loads(text)
    except (json.JSONDecodeError, TypeError):
        return None


def _close_truncated(text: str) -> Optional[dict]:
    """Best-effort close of a truncated JSON object (common when num_predict hits)."""
    start = text.find("{")
    if start < 0:
        return None
    chunk = text[start:].rstrip()
    chunk = re.sub(r",\s*$", "", chunk)

    stack: list[str] = []
    in_string = False
    escape = False
    for ch in chunk:
        if in_string:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_string = False
            continue
        if ch == '"':
            in_string = True
        elif ch in "{[":
            stack.append(ch)
        elif ch == "}" and stack and stack[-1] == "{":
            stack.pop()
        elif ch == "]" and stack and stack[-1] == "[":
            stack.pop()

    if in_string:
        chunk += '"'
    closers = {"{": "}", "[": "]"}
    while stack:
        chunk += closers[stack.pop()]

    obj = _loads(chunk)
    return obj if isinstance(obj, dict) else None


def extract_json_object(text: str) -> dict[str, Any]:
    """Pull a JSON object out of model text. Never raises.

    Preference order: whole string → fenced block → outermost {...} →
    truncated-close → ``{"raw": original}``.
    """
    raw = (text or "").strip()
    if not raw:
        return {}

    candidates: list[str] = [raw]
    for m in _FENCE.finditer(raw):
        inner = (m.group(1) or "").strip()
        if inner:
            candidates.append(inner)
    # Strip a leading fence without a close (stream cut off).
    if raw.startswith("```"):
        rest = raw.strip("`")
        if "\n" in rest:
            candidates.append(rest.split("\n", 1)[1].strip())

    for cand in candidates:
        obj = _loads(cand)
        if isinstance(obj, dict):
            return obj
        if isinstance(obj, list):
            return {"items": obj}

    for cand in candidates:
        start = cand.find("{")
        end = cand.rfind("}")
        if start != -1 and end > start:
            obj = _loads(cand[start : end + 1])
            if isinstance(obj, dict):
                return obj

    for cand in candidates:
        closed = _close_truncated(cand)
        if closed is not None:
            return closed

    return {"raw": raw}
