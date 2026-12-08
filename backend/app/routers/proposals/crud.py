"""Proposal CRUD."""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from ...db import get_session
from ...models import Proposal
from .schemas import ProposalCreate, ProposalUpdate

router = APIRouter(prefix="/api/proposals", tags=["proposals"])


def serialize(p: Proposal) -> dict:
    return {
        "id": p.id,
        "title": p.title,
        "content": p.content,
        "topic_id": p.topic_id,
        "topic_code": p.topic_code,
        "status": p.status,
        "created_at": p.created_at.isoformat(),
        "updated_at": p.updated_at.isoformat(),
    }


@router.get("")
def list_proposals(session: Session = Depends(get_session)):
    rows = session.exec(select(Proposal).order_by(Proposal.updated_at.desc())).all()
    return [serialize(p) for p in rows]


@router.post("")
def create_proposal(body: ProposalCreate, session: Session = Depends(get_session)):
    p = Proposal(**body.model_dump())
    session.add(p)
    session.commit()
    session.refresh(p)
    return serialize(p)


@router.get("/{pid}")
def get_proposal(pid: int, session: Session = Depends(get_session)):
    p = session.get(Proposal, pid)
    if not p:
        raise HTTPException(status_code=404, detail="Not found")
    return serialize(p)


@router.put("/{pid}")
def update_proposal(pid: int, body: ProposalUpdate, session: Session = Depends(get_session)):
    p = session.get(Proposal, pid)
    if not p:
        raise HTTPException(status_code=404, detail="Not found")
    data = body.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(p, k, v)
    p.updated_at = datetime.utcnow()
    session.add(p)
    session.commit()
    session.refresh(p)
    return serialize(p)


@router.delete("/{pid}")
def delete_proposal(pid: int, session: Session = Depends(get_session)):
    p = session.get(Proposal, pid)
    if not p:
        raise HTTPException(status_code=404, detail="Not found")
    session.delete(p)
    session.commit()
    return {"ok": True}
