"""Company-resume CRUD + the matcher profile extract. ME writes route through
me_versions so the vault stays the source of truth for capabilities."""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlmodel import Session, select

from ... import docling_service, me_versions
from ...db import get_session
from ...identity import current_identity
from ...matcher import ensure_profile
from ...models import Resume
from ._common import _deactivate_kind, _serialize, _sync_vault_company
from .schemas import ResumeText, ResumeUpdate

router = APIRouter(prefix="/api/resume", tags=["resume"])


@router.get("")
def list_resumes(session: Session = Depends(get_session)):
    rows = session.exec(select(Resume).order_by(Resume.created_at.desc())).all()
    return [_serialize(r, include_text=False) for r in rows]


@router.get("/active")
def active_resume(session: Session = Depends(get_session)):
    r = session.exec(select(Resume).where(Resume.is_active == True)).first()  # noqa: E712
    if not r:
        r = session.exec(select(Resume)).first()
    if not r:
        return None
    return _serialize(r)


@router.post("/extract")
async def extract_active(
    resume_id: Optional[int] = None,
    force: bool = True,
    session: Session = Depends(get_session),
):
    """Run (or refresh) the cheap profile extract used by the matcher."""
    r: Optional[Resume] = None
    if resume_id is not None:
        r = session.get(Resume, resume_id)
    if r is None:
        r = session.exec(select(Resume).where(Resume.is_active == True)).first()  # noqa: E712
    if r is None:
        r = session.exec(select(Resume)).first()
    if r is None:
        raise HTTPException(status_code=400, detail="No resume on file")
    if not (r.text or "").strip():
        raise HTTPException(status_code=400, detail="Active resume is empty")
    await ensure_profile(session, r, force=force)
    return _serialize(r)


@router.get("/{rid}")
def get_resume(rid: int, session: Session = Depends(get_session)):
    r = session.get(Resume, rid)
    if not r:
        raise HTTPException(status_code=404, detail="Not found")
    return _serialize(r)


@router.post("/text")
def create_from_text(body: ResumeText, session: Session = Depends(get_session)):
    kind = body.kind if body.kind in ("me", "company") else "company"
    if kind == "me":
        ident = current_identity()
        if not ident:
            raise HTTPException(status_code=401, detail="Sign in required to save ME")
        try:
            pub = me_versions.publish_me(
                ident.user_id,
                body.text,
                source="paste",
                display_name=body.name,
                company_id=ident.company_id,
                session=session,
            )
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e)) from e
        r = session.exec(select(Resume).where(Resume.kind == "me", Resume.is_active == True)).first()  # noqa: E712
        if r:
            return _serialize(r, extra={"deduped": pub["deduped"], "content_sha": pub["sha"]})
        return {**pub, "name": body.name, "kind": "me", "is_active": True}
    _deactivate_kind(session, kind)
    r = Resume(name=body.name, text=body.text, is_active=True, kind=kind)
    session.add(r)
    session.commit()
    session.refresh(r)
    _sync_vault_company(body.name, body.text)
    return _serialize(r)


@router.post("/upload")
async def upload_resume(
    file: UploadFile = File(...),
    name: Optional[str] = Form(None),
    kind: str = Form("company"),
    session: Session = Depends(get_session),
):
    data = await file.read()
    text = docling_service.extract_text(file.filename or "resume", data)
    kind = kind if kind in ("me", "company") else "company"
    if kind == "me":
        ident = current_identity()
        if not ident:
            raise HTTPException(status_code=401, detail="Sign in required to save ME")
        try:
            pub = me_versions.publish_me(
                ident.user_id,
                text,
                source="upload",
                filename=file.filename,
                display_name=name or "ME",
                pdf_bytes=data if (file.filename or "").lower().endswith(".pdf") else None,
                company_id=ident.company_id,
                session=session,
            )
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e)) from e
        r = session.exec(select(Resume).where(Resume.kind == "me", Resume.is_active == True)).first()  # noqa: E712
        if r:
            return _serialize(
                r,
                extra={"deduped": pub["deduped"], "content_sha": pub["sha"]},
            )
        return {**pub, "name": name or "ME", "kind": "me", "text": text, "is_active": True}
    _deactivate_kind(session, kind)
    r = Resume(
        name=name or (file.filename or "My Resume"),
        filename=file.filename,
        text=text,
        is_active=True,
        kind=kind,
    )
    session.add(r)
    session.commit()
    session.refresh(r)
    _sync_vault_company(r.name, text)
    return _serialize(r)


@router.put("/{rid}")
def update_resume(rid: int, body: ResumeUpdate, session: Session = Depends(get_session)):
    r = session.get(Resume, rid)
    if not r:
        raise HTTPException(status_code=404, detail="Not found")
    data = body.model_dump(exclude_unset=True)
    if data.get("kind") not in (None, "me", "company"):
        data.pop("kind")
    target_kind = data.get("kind") or r.kind or "company"
    text = data.get("text", r.text)
    name = data.get("name", r.name)
    if target_kind == "me" and "text" in data:
        ident = current_identity()
        if not ident:
            raise HTTPException(status_code=401, detail="Sign in required")
        pub = me_versions.publish_me(
            ident.user_id,
            text or "",
            source="paste",
            display_name=name,
            company_id=ident.company_id,
            session=session,
        )
        r = session.exec(select(Resume).where(Resume.kind == "me", Resume.is_active == True)).first()  # noqa: E712
        if r:
            return _serialize(r, extra={"deduped": pub["deduped"], "content_sha": pub["sha"]})
        raise HTTPException(status_code=500, detail="ME publish failed")
    if data.get("kind") or data.get("is_active"):
        _deactivate_kind(session, target_kind)
        data["is_active"] = True
    for k, v in data.items():
        setattr(r, k, v)
    r.updated_at = datetime.utcnow()
    session.add(r)
    session.commit()
    session.refresh(r)
    if (r.kind or "company") == "company":
        _sync_vault_company(r.name, r.text)
    return _serialize(r)


@router.delete("/{rid}")
def delete_resume(rid: int, session: Session = Depends(get_session)):
    r = session.get(Resume, rid)
    if not r:
        raise HTTPException(status_code=404, detail="Not found")
    session.delete(r)
    session.commit()
    return {"ok": True}
