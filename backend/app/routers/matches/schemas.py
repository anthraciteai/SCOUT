"""Request bodies for the matches endpoints."""
from __future__ import annotations

from typing import Optional

from pydantic import BaseModel


class ScanRequest(BaseModel):
    resume_id: Optional[int] = None
    force_extract: bool = False
    # When True (default), skip recompute if latest scan fingerprint matches.
    reuse_cache: bool = True
    # New: pick who we're ranking for.
    mode: str = "me"  # "me" | "employee" | "company"
    employee_id: Optional[str] = None
    include_company: bool = True
    # Master override: Bedrock/Mantle model id for this scan (reasons + extract).
    llm_model: Optional[str] = None
