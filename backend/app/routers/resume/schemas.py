"""Request bodies for resume + ME endpoints."""
from __future__ import annotations

from typing import Optional

from pydantic import BaseModel


class ResumeText(BaseModel):
    name: str = "My Resume"
    text: str
    kind: str = "company"  # me | company


class ResumeUpdate(BaseModel):
    name: Optional[str] = None
    text: Optional[str] = None
    is_active: Optional[bool] = None
    kind: Optional[str] = None


class UpdateStartBody(BaseModel):
    note: str


class UpdateAnswerBody(BaseModel):
    thread_id: str
    answers: dict[str, str] = {}
    skip_missing: bool = False


class UpdateConfirmBody(BaseModel):
    thread_id: str
    affirmation: bool = False
    facts: Optional[list[str]] = None


class UpdateThreadBody(BaseModel):
    thread_id: str
