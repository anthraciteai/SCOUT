"""The signed-in user's ME (capabilities) doc: read, version history/restore,
PDF export, and the guided update thread (start → answer → confirm → accept)."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlmodel import Session

from ... import me_pdf, me_update, me_versions
from ...db import get_session
from ...identity import current_identity
from ...vault import get_vault
from ._common import _require_user, _serialize
from .schemas import (
    UpdateAnswerBody,
    UpdateConfirmBody,
    UpdateStartBody,
    UpdateThreadBody,
)

router = APIRouter(prefix="/api/resume", tags=["resume"])


@router.get("/me")
def me_resume(session: Session = Depends(get_session)):
    from ...resume_service import get_me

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
