"""Pure cost-studio logic: BOM parsing/cleaning + the deterministic rollup.

No DB or LLM here — just data in, data out — so it's easy to reason about and
test. The Dynomite/Budget-Man prompts live in prompts.py; the routes in cost.py.
"""
import json
import re
from typing import Any, Optional

PHASE_CAPS = {
    "phase1": 314_363,
    "phase2": 2_095_748,
    "direct_to_phase2": 2_095_748,
}

PHASE_LABELS = {
    "phase1": "Phase I",
    "phase2": "Phase II",
    "direct_to_phase2": "Direct to Phase II",
}

DEFAULT_RATES = {
    "fringe_pct": 32.0,       # applied to labor
    "overhead_pct": 45.0,     # applied to labor + fringe
    "ga_pct": 12.0,           # applied to (direct + fringe + overhead)
    "fee_pct": 7.0,           # applied to subtotal (DoD SBIR cap 7%)
}

_OK_CATEGORIES = ("labor", "materials", "equipment", "travel", "subcontract", "odc")


def _looks_like_bom_line(item: Any) -> bool:
    if not isinstance(item, dict):
        return False
    return "name" in item and ("category" in item or "unit_cost" in item or "qty" in item)


def _as_bom(parsed: Any) -> Optional[list[dict]]:
    """Coerce whatever the model returned into a BOM list, if plausible."""
    if isinstance(parsed, dict):
        if isinstance(parsed.get("bom"), list):
            return parsed["bom"]
        # Some models emit {"items": [...]} or top-level line-items dict-of-dicts
        if isinstance(parsed.get("items"), list):
            return parsed["items"]
    if isinstance(parsed, list) and all(_looks_like_bom_line(x) for x in parsed):
        return parsed
    return None


def _extract_bom_block(text: str) -> Optional[list[dict]]:
    """Pull the last JSON block out of Dynomite's reply. Accepts both the
    documented `{"bom": [...]}` shape and bare `[...]` arrays of line items
    (models forget the wrapper about half the time).
    """
    if not text:
        return None
    # 1) any fenced block (with or without a ```json tag), scanned last-first
    fenced = list(
        re.finditer(r"```(?:json)?\s*([\{\[].*?[\}\]])\s*```", text, re.DOTALL)
    )
    for m in reversed(fenced):
        try:
            parsed = json.loads(m.group(1))
        except json.JSONDecodeError:
            continue
        bom = _as_bom(parsed)
        if bom is not None:
            return bom
    # 2) trailing raw JSON (no fence) — try `{...}` and `[...]` at the tail
    tail = text.rstrip()
    for opener, closer in (("{", "}"), ("[", "]")):
        start = tail.rfind(opener)
        end = tail.rfind(closer)
        if start >= 0 and end > start:
            try:
                parsed = json.loads(tail[start : end + 1])
            except json.JSONDecodeError:
                continue
            bom = _as_bom(parsed)
            if bom is not None:
                return bom
    return None


def _clean_bom(raw: list[dict]) -> list[dict]:
    out: list[dict] = []
    for i, ln in enumerate(raw or [], start=1):
        if not isinstance(ln, dict):
            continue
        cat = str(ln.get("category") or "odc").lower()
        if cat not in _OK_CATEGORIES:
            cat = "odc"
        try:
            qty = float(ln.get("qty") or 0)
            unit_cost = float(ln.get("unit_cost") or 0)
        except (TypeError, ValueError):
            qty, unit_cost = 0.0, 0.0
        out.append(
            {
                "id": str(ln.get("id") or f"L{i}"),
                "category": cat,
                "name": str(ln.get("name") or "")[:200],
                "qty": qty,
                "unit": str(ln.get("unit") or "each")[:20],
                "unit_cost": unit_cost,
                "notes": str(ln.get("notes") or "")[:400],
            }
        )
    return out


def _rollup(bom: list[dict], rates: dict, phase: str) -> dict:
    fringe_pct = float(rates.get("fringe_pct", 0)) / 100.0
    overhead_pct = float(rates.get("overhead_pct", 0)) / 100.0
    ga_pct = float(rates.get("ga_pct", 0)) / 100.0
    fee_pct = min(float(rates.get("fee_pct", 0)) / 100.0, 0.07)  # DoD cap 7%

    by_cat: dict[str, float] = {c: 0.0 for c in _OK_CATEGORIES}
    lines: list[dict] = []
    for ln in bom:
        subtotal = float(ln.get("qty", 0)) * float(ln.get("unit_cost", 0))
        by_cat[ln.get("category", "odc")] = by_cat.get(ln.get("category", "odc"), 0.0) + subtotal
        lines.append({**ln, "subtotal": round(subtotal, 2)})

    labor = by_cat["labor"]
    fringe = labor * fringe_pct
    overhead = (labor + fringe) * overhead_pct
    direct_ex_labor = (
        by_cat["materials"]
        + by_cat["equipment"]
        + by_cat["travel"]
        + by_cat["subcontract"]
        + by_cat["odc"]
    )
    total_direct_indirect = labor + fringe + overhead + direct_ex_labor
    ga = total_direct_indirect * ga_pct
    subtotal_before_fee = total_direct_indirect + ga
    fee = subtotal_before_fee * fee_pct
    total = subtotal_before_fee + fee

    cap = PHASE_CAPS.get(phase)
    warnings: list[str] = []
    if cap and total > cap:
        warnings.append(
            f"Total ${total:,.0f} exceeds the {PHASE_LABELS.get(phase, phase)} cap of ${cap:,}."
        )
    if labor and (total_direct_indirect > 0) and labor / total_direct_indirect > 0.75:
        warnings.append(
            "Labor is >75% of direct+indirect -- reviewers may want more materials/travel justification."
        )
    if float(rates.get("fee_pct", 0)) > 7.0:
        warnings.append("DoD SBIR fee is typically capped at 7%. Rate was clamped for the rollup.")
    if bom and not any(ln.get("category") == "travel" for ln in bom):
        warnings.append("No travel line -- most DoD SBIRs need at least a kickoff visit.")

    return {
        "phase": phase,
        "phase_label": PHASE_LABELS.get(phase, phase),
        "phase_cap": cap,
        "lines": lines,
        "by_category": {k: round(v, 2) for k, v in by_cat.items()},
        "labor": round(labor, 2),
        "fringe": round(fringe, 2),
        "overhead": round(overhead, 2),
        "direct_non_labor": round(direct_ex_labor, 2),
        "g_and_a": round(ga, 2),
        "fee": round(fee, 2),
        "total": round(total, 2),
        "headroom": round(cap - total, 2) if cap else None,
        "warnings": warnings,
    }
