"""Keep weak local models honest: clamp scores, dedupe, coerce misfiled fields.

Pure functions over already-parsed dicts — no I/O.
"""
from __future__ import annotations

from typing import Any, Optional

from ..commons.coerce import clamp_int

_BRIEF_PRODUCTS = ("Canari", "Vein", "Davy")


def _clamp_trl(v: Any, default: int) -> int:
    return clamp_int(v, 1, 9, default)


def _normalize_brief(brief: dict[str, Any], products: dict[str, Any]) -> dict[str, Any]:
    """Keep the model honest: a real product name, sane TRLs, clamped score."""
    if not isinstance(brief, dict) or brief.get("raw"):
        return brief if isinstance(brief, dict) else {"raw": str(brief)}
    rp = str(brief.get("recommended_product") or "").strip()
    rp_canon = next((p for p in _BRIEF_PRODUCTS if p.lower() == rp.lower()), None)
    brief["recommended_product"] = rp_canon or ("none" if rp.lower() in ("", "none") else rp)
    cur = _clamp_trl(brief.get("trl_current"), 3)
    tgt = _clamp_trl(brief.get("trl_target"), max(cur, 4))
    brief["trl_current"] = cur
    brief["trl_target"] = max(cur, tgt)  # target can't be below where we are
    brief["confidence"] = clamp_int(brief.get("confidence"), 0, 100, 0)
    # Surface each product's own signal/fit so the UI can show the comparison.
    signals: dict[str, Any] = {}
    for name, res in products.items():
        if isinstance(res, dict):
            signals[name] = {
                "signal": res.get("signal"),
                "maps": res.get("maps_to_canari"),
                "fit": res.get("technical_fit_score") or res.get("confidence"),
            }
    brief["product_signals"] = signals

    # Completion odds drive the comparison donut. Clamp to 0-100 and, when the
    # model omits a product, fall back to that product's own fit/confidence.
    raw_odds = brief.get("completion_odds") if isinstance(brief.get("completion_odds"), dict) else {}
    odds: dict[str, int] = {}
    for p in _BRIEF_PRODUCTS:
        v = raw_odds.get(p)
        if v is None:
            v = (signals.get(p) or {}).get("fit")
        odds[p] = clamp_int(v, 0, 100, 0)
    brief["completion_odds"] = odds
    return brief


def _flint_score(v: Any) -> Optional[int]:
    return clamp_int(v, 0, 10, None)


def _str_list(v: Any) -> list[str]:
    """Flatten a messy value into clean strings (small models often put tool
    objects where a list of strings belongs)."""
    out: list[str] = []
    for x in v if isinstance(v, list) else ([v] if v else []):
        if isinstance(x, dict):
            s = x.get("tool") or x.get("name") or x.get("text") or x.get("step") or ""
        else:
            s = x
        s = str(s or "").strip()
        if s:
            out.append(s)
    return out


def _dedup_ci(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for s in items:
        key = s.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(s)
    return out


def _normalize_flint(result: dict[str, Any]) -> dict[str, Any]:
    """Clean Flint's output so a weak local model can't produce a wall of
    duplicated, misfiled text: dedupe tools, coerce misplaced objects, and
    normalize scores to ints or None."""
    if not isinstance(result, dict) or result.get("raw"):
        return result

    # tools_in_play: dedupe by tool name (case-insensitive), trim fields.
    tools: list[dict[str, str]] = []
    seen: set[str] = set()
    for it in result.get("tools_in_play") or []:
        if isinstance(it, dict):
            tool = str(it.get("tool") or it.get("name") or "").strip()
            frm = str(it.get("from_resume") or "").strip()
            role = str(it.get("role_in_this_bid") or "").strip()
        else:
            tool, frm, role = str(it or "").strip(), "", ""
        if not tool or tool.lower() in seen:
            continue
        seen.add(tool.lower())
        tools.append({"tool": tool, "from_resume": frm, "role_in_this_bid": role})
    result["tools_in_play"] = tools

    # sparks: how = concrete steps (strings), tools = deduped names, int scores.
    sparks: list[dict[str, Any]] = []
    for s in result.get("sparks") or []:
        if not isinstance(s, dict):
            continue
        sparks.append(
            {
                **s,
                "how": _str_list(s.get("how")),
                "tools": _dedup_ci(_str_list(s.get("tools"))),
                "originality": _flint_score(s.get("originality")),
                "feasibility": _flint_score(s.get("feasibility")),
            }
        )
    result["sparks"] = sparks
    result["do_not_fake"] = _str_list(result.get("do_not_fake"))
    return result
