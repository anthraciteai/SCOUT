"""Shared org helper: assert the caller is employed by the company."""
from __future__ import annotations

from typing import Optional

from fastapi import HTTPException

from ...identity import Identity
from ...vault import get_vault


def _assert_company(ident: Identity, company_id: Optional[str] = None) -> str:
    v = get_vault()
    cid = company_id or ident.company_id
    if not v.in_company(ident, cid):
        raise HTTPException(
            status_code=403,
            detail=f"{ident.user_id} is not employed (missing companies/{cid}/employees/{ident.user_id})",
        )
    return cid
