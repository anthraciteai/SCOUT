"""Cost Studio routes — Dynomite (BOM builder) + Budget Man (rollup).

One ProposalCost row per proposal. Dynomite streams a conversational reply and
emits the FULL updated BOM as a fenced ```json``` block at the end of each turn;
we parse & persist it. Budget Man applies the saved rates + Phase caps to produce
a deterministic rollup plus a short human summary. Pure math lives in cost_logic.
"""
import json
from datetime import datetime
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlmodel import Session, select

from ... import ollama_client
from ...db import engine, get_session
from ...models import Proposal, ProposalCost
from .cost_logic import (
    DEFAULT_RATES,
    PHASE_CAPS,
    PHASE_LABELS,
    _clean_bom,
    _extract_bom_block,
    _rollup,
)
from .prompts import BUDGET_MAN_SYSTEM, DYNOMITE_SYSTEM
from .schemas import BomBody, DynomiteBody, RatesBody

router = APIRouter(prefix="/api/proposals", tags=["proposals"])


def _load_cost(session: Session, pid: int, create: bool = False) -> Optional[ProposalCost]:
    row = session.exec(
        select(ProposalCost).where(ProposalCost.proposal_id == pid)
    ).first()
    if row or not create:
        return row
    row = ProposalCost(
        proposal_id=pid,
        bom_json="[]",
        rates_json=json.dumps(DEFAULT_RATES),
        chat_json="[]",
        phase="phase1",
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def _cost_payload(row: ProposalCost) -> dict:
    try:
        bom = json.loads(row.bom_json or "[]")
    except json.JSONDecodeError:
        bom = []
    try:
        rates = json.loads(row.rates_json or "{}")
    except json.JSONDecodeError:
        rates = {}
    try:
        chat = json.loads(row.chat_json or "[]")
    except json.JSONDecodeError:
        chat = []
    try:
        rollup = json.loads(row.rollup_json) if row.rollup_json else None
    except json.JSONDecodeError:
        rollup = None
    return {
        "proposal_id": row.proposal_id,
        "phase": row.phase,
        "phase_label": PHASE_LABELS.get(row.phase, row.phase),
        "phase_cap": PHASE_CAPS.get(row.phase),
        "bom": bom,
        "rates": {**DEFAULT_RATES, **rates},
        "chat": chat,
        "rollup": rollup,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


@router.get("/{pid}/cost")
def get_cost(pid: int, session: Session = Depends(get_session)):
    return _cost_payload(_load_cost(session, pid, create=True))


@router.put("/{pid}/cost/rates")
def update_rates(pid: int, body: RatesBody, session: Session = Depends(get_session)):
    row = _load_cost(session, pid, create=True)
    try:
        rates = json.loads(row.rates_json or "{}")
    except json.JSONDecodeError:
        rates = {}
    rates = {**DEFAULT_RATES, **rates}
    for k, v in body.model_dump(exclude_unset=True).items():
        if k == "phase" and v in PHASE_CAPS:
            row.phase = v
        elif k in ("fringe_pct", "overhead_pct", "ga_pct", "fee_pct") and v is not None:
            rates[k] = float(v)
    row.rates_json = json.dumps(rates)
    row.updated_at = datetime.utcnow()
    session.add(row)
    session.commit()
    session.refresh(row)
    return _cost_payload(row)


@router.put("/{pid}/cost/bom")
def replace_bom(pid: int, body: BomBody, session: Session = Depends(get_session)):
    """Manual override -- replace the entire BOM (used by the inline editor)."""
    row = _load_cost(session, pid, create=True)
    cleaned = []
    for i, ln in enumerate(body.bom, start=1):
        cleaned.append(
            {
                "id": ln.id or f"L{i}",
                "category": ln.category,
                "name": ln.name,
                "qty": float(ln.qty or 0),
                "unit": ln.unit or "each",
                "unit_cost": float(ln.unit_cost or 0),
                "notes": ln.notes or "",
            }
        )
    row.bom_json = json.dumps(cleaned)
    row.updated_at = datetime.utcnow()
    session.add(row)
    session.commit()
    session.refresh(row)
    return _cost_payload(row)


@router.delete("/{pid}/cost/chat")
def clear_chat(pid: int, session: Session = Depends(get_session)):
    row = _load_cost(session, pid, create=True)
    row.chat_json = "[]"
    row.updated_at = datetime.utcnow()
    session.add(row)
    session.commit()
    return _cost_payload(row)


@router.post("/{pid}/cost/chat")
async def dynomite_chat(pid: int, body: DynomiteBody, session: Session = Depends(get_session)):
    """Dynomite streams a conversational reply; when the stream closes we
    parse the trailing JSON block and persist the updated BOM."""
    p = session.get(Proposal, pid)
    if not p:
        raise HTTPException(status_code=404, detail="Proposal not found")
    row = _load_cost(session, pid, create=True)
    try:
        current_bom = json.loads(row.bom_json or "[]")
    except json.JSONDecodeError:
        current_bom = []
    try:
        chat = json.loads(row.chat_json or "[]")
    except json.JSONDecodeError:
        chat = []

    trimmed = chat[-12:]
    messages = [{"role": "system", "content": DYNOMITE_SYSTEM}]
    context_lines = [
        f"PROPOSAL: {p.title}",
        f"PHASE: {PHASE_LABELS.get(row.phase, row.phase)} (cap ${PHASE_CAPS.get(row.phase, 0):,})",
        f"DRAFT SNIPPET:\n{(p.content or '')[:2500]}",
        f"CURRENT BOM SO FAR:\n{json.dumps(current_bom, indent=2)}",
    ]
    messages.append({"role": "system", "content": "\n\n".join(context_lines)})
    for turn in trimmed:
        role = turn.get("role")
        if role in ("user", "assistant") and turn.get("content"):
            messages.append({"role": role, "content": turn["content"]})
    messages.append({"role": "user", "content": body.message})

    async def gen():
        collected: list[str] = []
        try:
            async for chunk in ollama_client.chat_stream_messages(messages, temperature=0.35):
                collected.append(chunk)
                yield chunk
        finally:
            reply = "".join(collected).strip()
            if not reply:
                return
            new_bom = _extract_bom_block(reply)
            with Session(engine) as s2:
                row2 = _load_cost(s2, pid, create=True)
                try:
                    chat2 = json.loads(row2.chat_json or "[]")
                except json.JSONDecodeError:
                    chat2 = []
                chat2.append({"role": "user", "content": body.message})
                chat2.append({"role": "assistant", "content": reply})
                row2.chat_json = json.dumps(chat2[-50:])
                if new_bom is not None:
                    row2.bom_json = json.dumps(_clean_bom(new_bom))
                row2.updated_at = datetime.utcnow()
                s2.add(row2)
                s2.commit()

    return StreamingResponse(gen(), media_type="text/plain; charset=utf-8")


@router.post("/{pid}/cost/rollup")
async def budget_man_rollup(pid: int, session: Session = Depends(get_session)):
    """Deterministic rollup + a short LLM narrative from Budget Man."""
    row = _load_cost(session, pid, create=True)
    try:
        bom = json.loads(row.bom_json or "[]")
        rates = {**DEFAULT_RATES, **json.loads(row.rates_json or "{}")}
    except json.JSONDecodeError:
        bom, rates = [], DEFAULT_RATES
    rollup = _rollup(bom, rates, row.phase)

    narrative = ""
    if bom:
        prompt = (
            f"Phase: {rollup['phase_label']} (cap ${rollup['phase_cap']:,})\n"
            f"BOM:\n{json.dumps(bom, indent=2)}\n\n"
            f"Rollup:\n{json.dumps(rollup, indent=2)}\n\n"
            "Write a 4-6 sentence summary the PI can read to the team. Call "
            "out any warnings from the rollup. No headings. End with one line: "
            "'Bottom line: $X submitted vs $Y cap → $Z headroom (...)'."
        )
        try:
            narrative = await ollama_client.chat(BUDGET_MAN_SYSTEM, prompt, temperature=0.2)
        except Exception as e:  # noqa: BLE001
            narrative = f"[budget-man narrative unavailable: {e}]"

    payload: dict[str, Any] = {**rollup, "narrative": narrative.strip()}
    row.rollup_json = json.dumps(payload)
    row.updated_at = datetime.utcnow()
    session.add(row)
    session.commit()
    return payload
