"""GET '' — the Topics ranking (default: average across cached LLMs)."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends
from sqlmodel import Session

from ...db import get_session
from ...models import Resume
from ...resume_service import get_resume_text
from .payload import _payload

router = APIRouter(prefix="/api/matches", tags=["matches"])


@router.get("")
def list_matches(
    resume_id: Optional[int] = None,
    llm_model: Optional[str] = None,
    session: Session = Depends(get_session),
):
    """Topics ranking. Default ``llm_model=average`` (mean across cached LLMs)."""
    rid, text = get_resume_text(session, resume_id)
    if rid is None or not text.strip():
        return _payload(session, None)
    resume = session.get(Resume, rid)
    # Default view is the average of every cached model.
    view = llm_model if llm_model is not None else "average"
    return _payload(session, resume, view)
