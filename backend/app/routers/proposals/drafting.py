"""Live writing feedback, the writer huddle, and the per-requirement coach."""
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlmodel import Session, select

from ... import ollama_client
from ...huddle import HUDDLE_SYSTEM, build_huddle_prompt, normalize_huddle_result
from ...identity import Identity, get_identity
from ...models import Debrief, Proposal
from ...db import get_session
from ...vault import get_vault
from ._common import build_topic_context, stream
from .coach_logic import _build_coach_prompt, _normalize_coach
from .prompts import COACH_SYSTEM, REVIEWER_SYSTEM
from .schemas import CoachRequest, HuddleRequest, LiveFeedbackRequest

router = APIRouter(prefix="/api/proposals", tags=["proposals"])


@router.post("/feedback-live")
async def feedback_live(body: LiveFeedbackRequest):
    """Feedback while writing - not tied to a saved proposal. Streams text."""
    topic_ctx = await build_topic_context(body.topic_id)
    focus = f"\nFOCUS the feedback on: {body.focus}\n" if body.focus else ""
    prompt = (
        f"{topic_ctx}{focus}\n\nDRAFT PROPOSAL TEXT (may be partial):\n"
        f"{body.content[:12000]}\n\n"
        "Give focused, actionable feedback to improve this draft now."
    )
    return stream(REVIEWER_SYSTEM, prompt)


@router.post("/{pid}/feedback")
async def feedback_saved(pid: int, session: Session = Depends(get_session)):
    """Full review of a saved proposal, including any related debrief lessons. Streams text."""
    p = session.get(Proposal, pid)
    if not p:
        raise HTTPException(status_code=404, detail="Not found")

    topic_ctx = await build_topic_context(p.topic_id)
    debrief_ctx = ""
    if p.topic_id:
        debriefs = session.exec(
            select(Debrief).where(Debrief.topic_id == p.topic_id)
        ).all()
        if debriefs:
            joined = "\n---\n".join(d.extracted_text[:3000] for d in debriefs)
            debrief_ctx = (
                "\n\nPRIOR GOVERNMENT FEEDBACK / DEBRIEF (learn from these weaknesses):\n"
                f"{joined[:6000]}"
            )

    prompt = (
        f"{topic_ctx}{debrief_ctx}\n\nPROPOSAL: {p.title}\n\n"
        f"{p.content[:12000]}\n\n"
        "Provide a thorough review with prioritized, concrete improvements."
    )
    return stream(REVIEWER_SYSTEM, prompt)


@router.post("/huddle")
async def writer_huddle(body: HuddleRequest, ident: Identity = Depends(get_identity)):
    """Talk-through coach: challenge pitch, leverage roster, conditional Flint gaps.

    Returns structured JSON (not a Volume 2 dump). Writer ideas stay the spine.
    """
    pitch = (body.pitch or "").strip()
    if not pitch:
        raise HTTPException(status_code=400, detail="pitch is required")

    kind = (body.solicitation_type or "CSO").strip().upper()
    if kind not in ("CSO", "BAA"):
        raise HTTPException(status_code=400, detail="solicitation_type must be CSO or BAA")

    v = get_vault()
    cid = ident.company_id
    me_text = v.read_text(f"users/{ident.user_id}/me.md").strip()
    roster = v.roster(cid)

    flint: Optional[dict[str, Any]] = None
    fit_gaps: list[str] = []
    flint_status = "missing"
    if body.topic_id:
        flint_raw = v.cache_get(v.user_path(body.topic_id, ident, "flint.json"))
        if isinstance(flint_raw, dict) and flint_raw:
            # cache_get may return {"result": {...}} pointer or the payload itself
            flint = flint_raw.get("result") if isinstance(flint_raw.get("result"), dict) else flint_raw
            flint_status = "flint"
        fit_raw = v.read_json(v.intel_fit_key(body.topic_id, cid, ident.user_id))
        if isinstance(fit_raw, dict):
            for g in fit_raw.get("gaps") or []:
                if isinstance(g, str) and g.strip():
                    fit_gaps.append(g.strip())
            if flint is None and fit_raw:
                flint = fit_raw
                flint_status = "fit_fallback"

    topic_ctx = await build_topic_context(body.topic_id)
    prompt = build_huddle_prompt(
        solicitation_type=kind,
        topic_ctx=topic_ctx,
        pitch=pitch,
        me_text=me_text,
        roster=roster,
        flint=flint,
        fit_gaps=fit_gaps,
        prior_ask=body.prior_ask,
        writer_reply=body.writer_reply,
    )

    try:
        data = await ollama_client.chat_json(
            HUDDLE_SYSTEM, prompt, temperature=0.35, num_predict=2500,
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"huddle LLM failed: {e}") from e

    if not isinstance(data, dict) or data.get("raw"):
        raise HTTPException(status_code=502, detail="huddle model did not return usable JSON — retry")

    result = normalize_huddle_result(data, roster)
    result["meta"] = {
        "solicitation_type": kind,
        "topic_id": body.topic_id,
        "flint_status": flint_status,
        "roster_count": len(roster),
        "me_chars": len(me_text),
        "gap_inputs": len(fit_gaps) + (
            len(flint.get("gaps") or []) if isinstance(flint, dict) else 0
        ),
    }
    return result


@router.post("/coach")
async def coach_requirement(body: CoachRequest, ident: Identity = Depends(get_identity)):
    """Advisory, experience-grounded coaching for a single requirement.

    No answer -> a recommendation; an answer -> an advisory sufficiency read plus
    an improved, grounded version. Never fabricates experience.

    TODO (feature-flagged via settings.llm_self_ground, default OFF): when the
    coach returns low confidence, re-call it with a self-grounding pass against
    the topic goals/requirements before responding. Deferred until the current
    workflow is evaluated — see app/grounding.py.
    """
    v = get_vault()
    cid = ident.company_id
    me_text = v.read_text(f"users/{ident.user_id}/me.md").strip()
    roster = v.roster(cid)
    topic_ctx = await build_topic_context(body.topic_id)
    prompt = _build_coach_prompt(body, me_text, roster, topic_ctx)
    try:
        data = await ollama_client.chat_json(
            COACH_SYSTEM, prompt, temperature=0.3, num_predict=1100,
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"coach LLM failed: {e}") from e
    if not isinstance(data, dict) or data.get("raw"):
        raise HTTPException(status_code=502, detail="coach model did not return usable JSON — retry")
    return _normalize_coach(data)
