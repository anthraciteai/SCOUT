"""Mutating curation endpoints: generate, save draft, publish/revert/discard, OK."""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query

from ... import catalog
from ...identity import Identity, require_admin
from ...vault import get_vault
from .keys import KINDS, MANUAL_MODEL, _manifest_key, _model_for, _resolve_model
from .state import _apply_published, _kind_examine

router = APIRouter(prefix="/api/curation", tags=["curation"])


@router.post("/topics/{topic_id}/{kind}/generate")
async def generate(
    topic_id: str,
    kind: str,
    feedback: str = Query(""),
    model: Optional[str] = Query(None),
    _: Identity = Depends(require_admin),
) -> dict[str, Any]:
    """Re-run Scout for this artifact and stage it as a new version (auto-published
    only if nothing is published yet; otherwise it lands as a draft to review)."""
    if kind not in KINDS:
        raise HTTPException(status_code=404, detail="Unknown artifact kind")
    from .. import topic_intel

    active = await _model_for(kind)
    # Optional pin: generate under a specific model namespace (bulk / compare).
    if model and kind != "ocr":
        from ... import ollama_client as oc
        from ...config import settings

        settings.ollama_model = model
        oc._resolved_model = model  # type: ignore[attr-defined]
        active = model

    used = active
    if kind == "ocr":
        payload = await topic_intel._ensure_text(topic_id, force=True)
    elif kind == "summary":
        payload = await topic_intel._ensure_summary(topic_id, force=True)
    elif kind == "tags":
        pack, used = await catalog.retag_topic(topic_id)
        payload = pack
    else:  # global solicitation-intrinsic agents (objectives, program_office)
        if (model or "").strip().lower() == MANUAL_MODEL:
            raise HTTPException(status_code=400, detail="Cannot LLM-regenerate the manual column — edit and Save instead")
        payload, used = await catalog.run_topic_agent(topic_id, kind, feedback=feedback)
    if model and kind != "ocr":
        used = model  # pin namespace even if resolve_model reports differently
    note = f"regenerated{' with feedback' if feedback.strip() else ''}"
    man = get_vault().add_version(
        _manifest_key(kind, topic_id, used),
        payload,
        source="scout",
        author="scout",
        note=note,
        model=used,
        publish=None,
    )
    if man.get("published") == get_vault().put_blob(payload):
        _apply_published(kind, topic_id, payload)
    return _kind_examine(kind, topic_id, used)


@router.put("/topics/{topic_id}/{kind}")
async def save_draft(
    topic_id: str,
    kind: str,
    ident: Identity = Depends(require_admin),
    payload: dict[str, Any] = Body(...),
    note: str = Query(""),
    model: Optional[str] = Query(None),
) -> dict[str, Any]:
    """Save a human edit as the draft (not yet public)."""
    if kind not in KINDS:
        raise HTTPException(status_code=404, detail="Unknown artifact kind")
    active = await _model_for(kind)
    m = _resolve_model(kind, model, active)
    body = payload.get("payload") if isinstance(payload.get("payload"), dict) else payload
    get_vault().add_version(
        _manifest_key(kind, topic_id, m),
        body,
        source="human",
        author=ident.user_id,
        note=note or "edited",
        model=m,
        publish=False,
    )
    return _kind_examine(kind, topic_id, m)


@router.post("/topics/{topic_id}/{kind}/publish")
async def publish(
    topic_id: str,
    kind: str,
    sha: Optional[str] = Query(None),
    model: Optional[str] = Query(None),
    _: Identity = Depends(require_admin),
) -> dict[str, Any]:
    """Promote the draft (or a specific version sha) to published + sync live flat key."""
    if kind not in KINDS:
        raise HTTPException(status_code=404, detail="Unknown artifact kind")
    v = get_vault()
    active = await _model_for(kind)
    m = _resolve_model(kind, model, active)
    key = _manifest_key(kind, topic_id, m)
    man = v.publish_version(key, sha)
    pub_sha = man.get("published")
    payload = v.read_version(key, pub_sha) if pub_sha else None
    if isinstance(payload, dict):
        _apply_published(kind, topic_id, payload)
    return _kind_examine(kind, topic_id, m)


@router.post("/topics/{topic_id}/{kind}/revert")
async def revert(
    topic_id: str,
    kind: str,
    sha: str = Query(...),
    model: Optional[str] = Query(None),
    _: Identity = Depends(require_admin),
) -> dict[str, Any]:
    return await publish(topic_id, kind, sha=sha, model=model)  # type: ignore[arg-type]


@router.post("/topics/{topic_id}/{kind}/discard")
async def discard(
    topic_id: str,
    kind: str,
    model: Optional[str] = Query(None),
    _: Identity = Depends(require_admin),
) -> dict[str, Any]:
    if kind not in KINDS:
        raise HTTPException(status_code=404, detail="Unknown artifact kind")
    active = await _model_for(kind)
    m = _resolve_model(kind, model, active)
    get_vault().discard_draft(_manifest_key(kind, topic_id, m))
    return _kind_examine(kind, topic_id, m)


@router.post("/topics/{topic_id}/{kind}/ok")
async def mark_ok(
    topic_id: str,
    kind: str,
    model: Optional[str] = Query(None),
    sha: Optional[str] = Query(None),
    ident: Identity = Depends(require_admin),
) -> dict[str, Any]:
    """Mark this model namespace OK (reviewed). Publishes draft within-namespace if
    needed; does **not** mirror to the live flat key — use /publish for that."""
    if kind not in KINDS:
        raise HTTPException(status_code=404, detail="Unknown artifact kind")
    v = get_vault()
    active = await _model_for(kind)
    m = _resolve_model(kind, model, active)
    key = _manifest_key(kind, topic_id, m)
    man = v.read_manifest(key)
    # Promote draft → published inside this namespace only (no live mirror).
    if man.get("draft") and (not sha or sha == man.get("draft")):
        man = v.publish_version(key, man.get("draft"))
    target = sha or man.get("published")
    if not target:
        raise HTTPException(status_code=400, detail="Nothing to mark OK — save or generate first")
    v.mark_reviewed(key, target, by=ident.user_id)
    return _kind_examine(kind, topic_id, m)
