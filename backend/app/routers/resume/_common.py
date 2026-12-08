"""Shared helpers: serialize a Resume row, kind de-activation, auth, vault sync."""
from __future__ import annotations

import json
from typing import Optional

from fastapi import HTTPException
from sqlmodel import Session, select

from ...identity import current_identity
from ...models import Resume
from ...vault import get_vault


def _serialize(r: Resume, include_text: bool = True, extra: Optional[dict] = None) -> dict:
    extract = None
    if r.extract_json:
        try:
            extract = json.loads(r.extract_json)
        except json.JSONDecodeError:
            extract = None
    d = {
        "id": r.id,
        "name": r.name,
        "filename": r.filename,
        "is_active": r.is_active,
        "kind": r.kind or "company",
        "content_sha": getattr(r, "content_sha", None),
        "created_at": r.created_at.isoformat(),
        "updated_at": r.updated_at.isoformat(),
        "extracted_at": r.extracted_at.isoformat() if r.extracted_at else None,
        "extract": extract,
        "chars": len(r.text or ""),
    }
    if include_text:
        d["text"] = r.text
    if extra:
        d.update(extra)
    return d


def _deactivate_kind(session: Session, kind: str) -> None:
    for r in session.exec(select(Resume).where(Resume.kind == kind)).all():
        if r.is_active:
            r.is_active = False
            session.add(r)


def _require_user():
    ident = current_identity()
    if not ident:
        raise HTTPException(status_code=401, detail="Sign in required")
    return ident


def _sync_vault_company(name: str, text: str) -> None:
    ident = current_identity()
    if not ident or not (text or "").strip():
        return
    v = get_vault()
    from ... import catalog

    v.write_text(f"companies/{ident.company_id}/products.md", text)
    catalog.refresh_company_tags_from_vault(ident.company_id)
    for uid in v.company_employees(ident.company_id):
        catalog.refresh_resume_tags_from_bundle(uid, ident.company_id)
