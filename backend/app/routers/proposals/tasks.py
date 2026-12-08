"""Technical-approach task plan (the Gantt source).

The draft's Functional Requirements + Technical Approach are sliced into
bite-size, dependency-linked tasks. The generate endpoint refuses to run on a
stub draft so users don't waste an LLM turn on nothing.
"""
import json
import re

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from ... import ollama_client
from ...db import get_session
from ...models import Proposal, ProposalTaskPlan
from ._common import build_topic_context, sha16
from .prompts import TASK_PLAN_INSTRUCTIONS, TASK_PLAN_SYSTEM

router = APIRouter(prefix="/api/proposals", tags=["proposals"])

TASK_PLAN_MIN_CHARS = 1500  # below this the draft is a stub — refuse politely


def _safe_json(text: str) -> dict:
    """Extract the first JSON object we can find, tolerant of stray prose."""
    if not text:
        return {}
    text = text.strip()
    m = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    if m:
        try:
            return json.loads(m.group(1))
        except json.JSONDecodeError:
            pass
    i = text.find("{")
    j = text.rfind("}")
    if i >= 0 and j > i:
        try:
            return json.loads(text[i : j + 1])
        except json.JSONDecodeError:
            pass
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return {}


def _serialize_plan(row: ProposalTaskPlan) -> dict:
    try:
        plan = json.loads(row.plan_json or "{}")
    except json.JSONDecodeError:
        plan = {}
    return {
        "id": row.id,
        "proposal_id": row.proposal_id,
        "proposal_sha": row.proposal_sha,
        "proposal_chars": row.proposal_chars,
        "plan": plan,
        "model": row.model,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


@router.get("/{pid}/tasks")
def latest_task_plan(pid: int, session: Session = Depends(get_session)):
    """Latest task-plan snapshot for the proposal. 200 with snapshot:null if none."""
    row = session.exec(
        select(ProposalTaskPlan)
        .where(ProposalTaskPlan.proposal_id == pid)
        .order_by(ProposalTaskPlan.created_at.desc())
    ).first()
    p = session.get(Proposal, pid)
    ready = bool(p and len(p.content or "") >= TASK_PLAN_MIN_CHARS)
    return {
        "proposal_id": pid,
        "current_chars": len(p.content or "") if p else 0,
        "min_chars": TASK_PLAN_MIN_CHARS,
        "ready": ready,
        "current_sha": sha16(p.content) if p else "",
        "snapshot": _serialize_plan(row) if row else None,
    }


@router.get("/{pid}/tasks/history")
def task_plan_history(pid: int, session: Session = Depends(get_session)):
    rows = session.exec(
        select(ProposalTaskPlan)
        .where(ProposalTaskPlan.proposal_id == pid)
        .order_by(ProposalTaskPlan.created_at.desc())
    ).all()
    return [_serialize_plan(r) for r in rows]


@router.post("/{pid}/tasks/generate")
async def generate_task_plan(pid: int, session: Session = Depends(get_session)):
    """LLM-generate a bite-sized task plan from the current draft. Refuses if
    the draft is too thin to be worth the round-trip."""
    p = session.get(Proposal, pid)
    if not p:
        raise HTTPException(status_code=404, detail="Not found")
    content = p.content or ""
    if len(content) < TASK_PLAN_MIN_CHARS:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Draft is only {len(content)} chars. Come back at "
                f"{TASK_PLAN_MIN_CHARS}+ so the Technical Approach has enough "
                "meat to slice into tasks."
            ),
        )

    topic_ctx = await build_topic_context(p.topic_id)
    prompt = (
        f"{topic_ctx}\n\nPROPOSAL: {p.title}\n\n"
        f"DRAFT (Functional Requirements + Technical Approach are in here):\n"
        f"{content[:14000]}\n\n{TASK_PLAN_INSTRUCTIONS}"
    )
    # Stream so long CPU generations don't hit the non-stream ReadTimeout.
    collected: list[str] = []
    async for chunk in ollama_client.chat_stream(TASK_PLAN_SYSTEM, prompt, temperature=0.2):
        collected.append(chunk)
    plan = _safe_json("".join(collected))
    if not plan or "tasks" not in plan:
        raise HTTPException(status_code=502, detail="LLM did not return a usable task plan. Try again.")
    try:
        model = await ollama_client.resolve_model()
    except Exception:
        model = ""
    row = ProposalTaskPlan(
        proposal_id=pid,
        proposal_sha=sha16(content),
        proposal_chars=len(content),
        plan_json=json.dumps(plan),
        model=model,
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return _serialize_plan(row)
