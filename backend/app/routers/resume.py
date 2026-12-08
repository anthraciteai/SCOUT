"""Manage the applicant's resume / capabilities used by the matcher and agents."""
import json
from datetime import datetime
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel
from sqlmodel import Session, select

from .. import docling_service
from ..db import get_session
from ..identity import current_identity
from ..matcher import ensure_profile
from .. import me_pdf, me_update, me_versions
from ..models import Resume
from ..vault import get_vault

router = APIRouter(prefix="/api/resume", tags=["resume"])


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


@router.get("/me")
def me_resume(session: Session = Depends(get_session)):
    from ..resume_service import get_me

    ident = current_identity()
    r = get_me(session)
    if ident:
        text = get_vault().read_text(f"users/{ident.user_id}/me.md").strip()
        cur = me_versions.current_meta(ident.user_id)
        if text:
            name = (
                get_vault().read_text(f"users/{ident.user_id}/display_name.txt").strip()
                or ident.display_name
                or "ME"
            )
            extra = {
                "content_sha": cur.get("sha") or me_versions.content_sha(text),
                "versions": me_versions.list_versions(ident.user_id)[:20],
            }
            if r:
                d = _serialize(r, extra=extra)
                d["text"] = text
                d["chars"] = len(text)
                d["kind"] = "me"
                d["name"] = name
                return d
            return {
                "id": 0,
                "name": name,
                "filename": None,
                "is_active": True,
                "kind": "me",
                "content_sha": extra["content_sha"],
                "versions": extra["versions"],
                "created_at": "",
                "updated_at": cur.get("updated_at") or "",
                "extracted_at": None,
                "extract": None,
                "chars": len(text),
                "text": text,
            }
    if not r:
        return None
    return _serialize(r)


@router.get("/me/versions")
def me_versions_list():
    ident = _require_user()
    return {
        "current": me_versions.current_meta(ident.user_id),
        "versions": me_versions.list_versions(ident.user_id),
    }


@router.post("/me/versions/{sha}/restore")
def me_restore(sha: str, session: Session = Depends(get_session)):
    ident = _require_user()
    try:
        pub = me_versions.restore_version(
            ident.user_id,
            sha,
            company_id=ident.company_id,
            session=session,
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    return pub


@router.get("/me/pdf")
def me_pdf_download(
    sha: Optional[str] = Query(None),
    inline: bool = Query(False),
):
    ident = _require_user()
    try:
        pdf, used = me_pdf.build_me_pdf(
            ident.user_id,
            sha=sha,
            display_name=ident.display_name or "",
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"PDF export failed: {e}") from e
    disp = "inline" if inline else "attachment"
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'{disp}; filename="scout-me-{used}.pdf"'},
    )


@router.post("/me/update/start")
def me_update_start(body: UpdateStartBody):
    ident = _require_user()
    try:
        return me_update.start_update(ident.user_id, body.note)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@router.post("/me/update/answer")
def me_update_answer(body: UpdateAnswerBody):
    ident = _require_user()
    try:
        return me_update.answer_update(
            ident.user_id,
            body.thread_id,
            body.answers,
            skip_missing=body.skip_missing,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@router.post("/me/update/confirm")
async def me_update_confirm(body: UpdateConfirmBody):
    ident = _require_user()
    try:
        return await me_update.confirm_update(
            ident.user_id,
            body.thread_id,
            affirmation=body.affirmation,
            facts=body.facts,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@router.post("/me/update/accept")
def me_update_accept(body: UpdateThreadBody, session: Session = Depends(get_session)):
    ident = _require_user()
    try:
        return me_update.accept_update(
            ident.user_id,
            body.thread_id,
            company_id=ident.company_id,
            session=session,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@router.post("/me/update/reject")
def me_update_reject(body: UpdateThreadBody):
    ident = _require_user()
    try:
        return me_update.reject_update(ident.user_id, body.thread_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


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


def _sync_vault_company(name: str, text: str) -> None:
    ident = current_identity()
    if not ident or not (text or "").strip():
        return
    v = get_vault()
    from .. import catalog

    v.write_text(f"companies/{ident.company_id}/products.md", text)
    catalog.refresh_company_tags_from_vault(ident.company_id)
    for uid in v.company_employees(ident.company_id):
        catalog.refresh_resume_tags_from_bundle(uid, ident.company_id)
