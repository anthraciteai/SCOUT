"""Request/response data contracts for the proposals API.

All pydantic bodies live here so the route modules and the pure logic modules
share one definition and avoid circular imports.
"""
from typing import Optional

from pydantic import BaseModel, Field


class ProposalCreate(BaseModel):
    title: str = "Untitled Proposal"
    content: str = ""
    topic_id: Optional[str] = None
    topic_code: Optional[str] = None
    status: str = "draft"


class ProposalUpdate(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    status: Optional[str] = None
    topic_id: Optional[str] = None
    topic_code: Optional[str] = None


class LiveFeedbackRequest(BaseModel):
    content: str
    topic_id: Optional[str] = None
    focus: Optional[str] = None  # e.g. "technical approach", "commercialization"


class HuddleRequest(BaseModel):
    """Writer talk-through: pitch + optional follow-up after the coach asks."""

    pitch: str = Field(..., min_length=1)
    topic_id: Optional[str] = None
    solicitation_type: str = "CSO"  # CSO | BAA
    writer_reply: Optional[str] = None
    prior_ask: Optional[str] = None


class CoachRequest(BaseModel):
    """Per-requirement coaching: advisory judge + experience-grounded suggestion.

    Drives the guided drafting workbench — one solicitation requirement at a
    time. If `user_answer` is empty the coach RECOMMENDS a starting point; if it
    is present the coach JUDGES it (advisory) and returns an improved version.
    """

    need: str = Field(..., min_length=1)
    status: str = "gap"  # meets | partial | gap (from Fit)
    topic_id: Optional[str] = None
    evidence: Optional[str] = None
    matched_capability: Optional[str] = None
    vol2_section: Optional[str] = None
    user_answer: Optional[str] = None


class RatesBody(BaseModel):
    fringe_pct: Optional[float] = None
    overhead_pct: Optional[float] = None
    ga_pct: Optional[float] = None
    fee_pct: Optional[float] = None
    phase: Optional[str] = None


class BomLine(BaseModel):
    id: Optional[str] = None
    category: str
    name: str
    qty: float = 0.0
    unit: str = "each"
    unit_cost: float = 0.0
    notes: Optional[str] = None


class BomBody(BaseModel):
    bom: list[BomLine]


class DynomiteBody(BaseModel):
    message: str
