"""Persona reviewers + browseable review snapshots."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlmodel import Session, select

from ... import ollama_client
from ...db import engine, get_session
from ...grounding import with_grounding
from ...models import Debrief, Proposal, ProposalReview
from ._common import build_topic_context, sha16
from .prompts import PERSONAS

router = APIRouter(prefix="/api/proposals", tags=["proposals"])


def _persona(name: str) -> dict[str, str]:
    key = (name or "").strip().lower()
    if key not in PERSONAS:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown persona '{name}'. Try one of: {', '.join(PERSONAS)}",
        )
    return PERSONAS[key]


def _serialize_review(r: ProposalReview) -> dict:
    return {
        "id": r.id,
        "proposal_id": r.proposal_id,
        "persona": r.persona,
        "persona_label": PERSONAS.get(r.persona, {}).get("label", r.persona),
        "title": r.title,
        "topic_id": r.topic_id,
        "topic_code": r.topic_code,
        "proposal_sha": r.proposal_sha,
        "proposal_chars": r.proposal_chars,
        "body": r.body,
        "model": r.model,
        "created_at": r.created_at.isoformat(),
    }


# NOTE: these literal routes are registered before crud's "/{pid}" (see
# __init__) so FastAPI does not parse "personas"/"reviews" as an int pid.
@router.get("/personas")
def list_personas_static():
    """Discoverable list of the review voices. UI drives its tabs from this."""
    return [
        {"key": k, "label": v["label"], "blurb": v["blurb"]}
        for k, v in PERSONAS.items()
    ]


@router.get("/reviews/summary")
def reviews_summary_static(session: Session = Depends(get_session)):
    """Cross-proposal review counts for the overview chart."""
    rows = session.exec(select(ProposalReview)).all()
    by_persona: dict[str, int] = {}
    by_proposal: dict[int, dict[str, int]] = {}
    for r in rows:
        by_persona[r.persona] = by_persona.get(r.persona, 0) + 1
        buc = by_proposal.setdefault(r.proposal_id, {})
        buc[r.persona] = buc.get(r.persona, 0) + 1
    return {"total": len(rows), "by_persona": by_persona, "by_proposal": by_proposal}


@router.delete("/reviews/{rid}")
def delete_review_static(rid: int, session: Session = Depends(get_session)):
    r = session.get(ProposalReview, rid)
    if not r:
        raise HTTPException(status_code=404, detail="Review not found")
    session.delete(r)
    session.commit()
    return {"ok": True}


@router.get("/{pid}/reviews")
def list_reviews(
    pid: int,
    persona: Optional[str] = None,
    session: Session = Depends(get_session),
):
    """All persona-review snapshots for this proposal, newest first."""
    q = select(ProposalReview).where(ProposalReview.proposal_id == pid)
    if persona:
        q = q.where(ProposalReview.persona == persona.lower())
    rows = session.exec(q.order_by(ProposalReview.created_at.desc())).all()
    return [_serialize_review(r) for r in rows]


@router.post("/{pid}/review/{persona}")
async def run_persona_review(
    pid: int, persona: str, session: Session = Depends(get_session),
):
    """Stream a persona review AND persist the completed text so past reviews
    stay browseable. UI shows each new snapshot at the top of that persona's
    tab. Returns text/plain stream; final chunk is the review body."""
    p = session.get(Proposal, pid)
    if not p:
        raise HTTPException(status_code=404, detail="Not found")
    persona_spec = _persona(persona)

    topic_ctx = await build_topic_context(p.topic_id)
    debrief_ctx = ""
    if p.topic_id:
        debriefs = session.exec(
            select(Debrief).where(Debrief.topic_id == p.topic_id)
        ).all()
        if debriefs:
            joined = "\n---\n".join(d.extracted_text[:2500] for d in debriefs)
            debrief_ctx = (
                "\n\nPRIOR GOVERNMENT FEEDBACK / DEBRIEF (learn from these weaknesses):\n"
                f"{joined[:5000]}"
            )

    prompt = (
        f"{topic_ctx}{debrief_ctx}\n\nPROPOSAL: {p.title}\n\n"
        f"{p.content[:12000]}\n\n"
        f"Review this proposal in your persona ({persona_spec['label']})."
    )

    sha = sha16(p.content)
    title = p.title
    topic_id = p.topic_id
    topic_code = p.topic_code
    chars = len(p.content or "")

    async def gen():
        collected: list[str] = []
        try:
            async for chunk in ollama_client.chat_stream(
                with_grounding(persona_spec["system"]), prompt, temperature=0.3
            ):
                collected.append(chunk)
                yield chunk
        finally:
            body = "".join(collected).strip()
            if body:
                try:
                    model = await ollama_client.resolve_model()
                except Exception:
                    model = ""
                # Fresh session — the request session may be closed by the time
                # streaming completes.
                with Session(engine) as s2:
                    s2.add(
                        ProposalReview(
                            proposal_id=pid,
                            persona=persona.lower(),
                            title=title,
                            topic_id=topic_id,
                            topic_code=topic_code,
                            proposal_sha=sha,
                            proposal_chars=chars,
                            body=body,
                            model=model,
                        )
                    )
                    s2.commit()

    return StreamingResponse(gen(), media_type="text/plain; charset=utf-8")
