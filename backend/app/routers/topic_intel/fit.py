"""Per-caller fit: score the shared summary's requirements against the caller's
capabilities (resume ME + company mission + products). Private, identity-scoped.
"""
from __future__ import annotations

import time
from typing import Any

from fastapi import HTTPException

from ... import agents, matcher, ollama_client, jobs
from ...config import settings
from ...identity import current_identity
from ...usage_meter import record_event
from ...vault import get_vault
from .storage import _read_fit, _require_fit_access, _write_fit
from .summary import _ensure_summary

_FIT_SYSTEM = (
    "You judge whether a small business can deliver a DoD SBIR/STTR topic, using ONLY "
    "the CAPABILITIES text (their resume + company mission + products) and the TOPIC "
    "requirements. Do not invent capabilities they did not state.\n"
    "For EACH topic requirement, decide status: 'meets' (clearly shown in capabilities), "
    "'partial' (adjacent / adaptable), or 'gap' (nothing relevant). Quote the capability "
    "phrase that supports a meets/partial in matched_capability; leave it empty for a gap.\n"
    "Return ONLY JSON with keys: "
    '{"overall_fit": 0-100, '
    '"recommendation": "GO|LEAN GO|LEAN NO-GO|NO-GO", '
    '"summary": string (<=60 words), '
    '"requirements": [{"need": string, "status": "meets|partial|gap", '
    '"evidence": string (from the topic), "matched_capability": string (from capabilities)}], '
    '"strengths": [string], "gaps": [string]}.'
)


def _capability_text() -> tuple[str, str]:
    """Return (capability_text, source_label) for the current caller."""
    ident = current_identity()
    if ident:
        try:
            bundle = get_vault().bundle_resume(ident).strip()
        except Exception:
            bundle = ""
        if bundle:
            return bundle, f"{ident.user_id}@{ident.company_id}"
    cid = (ident.company_id if ident else None) or settings.default_company
    company = matcher._company_only_text(cid).strip()
    return company, f"company:{cid}"


def _fit_owner(topic_id: str) -> str:
    from . import _ident_key

    cid, uid = _ident_key()
    return f"{cid}:{uid}"


async def _fit(topic_id: str, force: bool = False) -> dict[str, Any]:
    company_id, user_id = _require_fit_access(topic_id)
    if not force:
        cached = _read_fit(topic_id, company_id, user_id)
        if cached:
            return cached
    # The shared summary is reused as-is; forcing a re-score must NOT re-OCR or
    # re-summarize the topic (that work is identity-independent).
    summary = await _ensure_summary(topic_id, force=False)
    cap_text, cap_source = _capability_text()
    if not cap_text.strip():
        raise HTTPException(
            status_code=400,
            detail="No capabilities on file. Add a resume (ME) or company products first.",
        )
    reqs = summary.get("requirements") or []
    req_lines = "\n".join(
        f"- {r['need']} (topic says: \"{r.get('evidence', '')}\")" for r in reqs
    ) or (summary.get("objective") or "")
    prompt = (
        "CAPABILITIES (resume + company + products):\n"
        + cap_text[:7000]
        + "\n\nTOPIC: "
        + str(summary.get("tldr") or "")
        + "\nOBJECTIVE: "
        + str(summary.get("objective") or "")
        + "\n\nTOPIC REQUIREMENTS:\n"
        + req_lines[:3000]
        + "\n\nReturn ONLY the JSON described above."
    )
    jobs.progress("Scoring this topic against your profile…", 75)
    model = ""
    try:
        out = await ollama_client.chat(_FIT_SYSTEM, prompt, temperature=0.2, format_json=True)
        model = await ollama_client.resolve_model()
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Fit model call failed: {e}") from e
    data = agents._safe_json(out)
    if not isinstance(data, dict) or data.get("raw"):
        raise HTTPException(status_code=502, detail="Model did not return usable JSON.")

    def _status(v: Any) -> str:
        s = str(v or "").strip().lower()
        return s if s in ("meets", "partial", "gap") else "gap"

    try:
        overall = max(0, min(100, int(round(float(data.get("overall_fit") or 0)))))
    except (TypeError, ValueError):
        overall = 0
    ident = current_identity()
    payload = {
        "topic_id": topic_id,
        "scope": {
            "company_id": company_id,
            "user_id": user_id,
            "display_name": (ident.display_name if ident else user_id),
        },
        "cap_source": cap_source,
        "model": model,
        "cached_at": time.time(),
        "overall_fit": overall,
        "recommendation": str(data.get("recommendation") or "").upper()[:16],
        "summary": str(data.get("summary") or "")[:600],
        "requirements": [
            {
                "need": str(r.get("need") or "")[:300],
                "status": _status(r.get("status")),
                "evidence": str(r.get("evidence") or "")[:400],
                "matched_capability": str(r.get("matched_capability") or "")[:400],
            }
            for r in (data.get("requirements") or [])
            if isinstance(r, dict) and r.get("need")
        ][:12],
        "strengths": [str(s) for s in (data.get("strengths") or [])][:8],
        "gaps": [str(g) for g in (data.get("gaps") or [])][:8],
    }
    _write_fit(topic_id, company_id, user_id, payload)
    if ident:
        record_event(
            op="fit",
            company_id=company_id,
            user_id=user_id,
            topic_id=topic_id,
            model=model,
            meta={"overall_fit": overall, "recommendation": payload.get("recommendation")},
        )
    return payload
