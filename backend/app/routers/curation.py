"""MASTER curation: review, edit, version and publish the GLOBAL solicitation
artifacts (OCR text, LLM tags, LLM summary, objectives, program office).

Every artifact is a list of immutable versions in the vault with a `published`
pointer (what everyone reads) and an optional `draft` (staged here). Publishing
also syncs the legacy/flat key the rest of SCOUT already reads, so consumers need no
change. Admin-gated: global artifacts are cross-tenant.

Tags / summary / agents are **model-namespaced** — each LLM keeps its own
manifest. The flat `response.json` (agents) / `tags.json` / `summary.json` is
the single live cache TopicDetail reads. Master lets you examine every model
and choose which published sha becomes live.
"""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from sqlmodel import Session, select

from .. import catalog, ollama_client
from ..db import get_session
from ..identity import Identity, require_admin
from ..models import TopicIndex
from ..vault import get_vault

router = APIRouter(prefix="/api/curation", tags=["curation"])

# Global solicitation-intrinsic agents (resume-independent, shared org-wide).
AGENT_KINDS = ("objectives", "program_office")
KINDS = ("ocr", "tags", "summary") + AGENT_KINDS
# Human-curated column in Master — always available, never an LLM id.
MANUAL_MODEL = "manual"


async def _model_for(kind: str) -> str:
    """Tags/summary/agents are namespaced by the generating LLM; OCR is model-agnostic."""
    if kind == "ocr":
        return ""
    try:
        return await ollama_client.resolve_model()
    except Exception:
        from ..config import settings

        return settings.ollama_model


def _resolve_model(kind: str, model: Optional[str], active: str) -> str:
    if kind == "ocr":
        return ""
    return (model or "").strip() or active


def _manifest_key(kind: str, topic_id: str, model: str) -> str:
    v = get_vault()
    if kind == "ocr":
        return v.ocr_manifest_key(topic_id)
    if kind == "tags":
        return v.tags_manifest_key(topic_id, model)
    if kind == "summary":
        return v.summary_manifest_key(topic_id, model)
    return v.agent_manifest_key(topic_id, kind, model)


def _legacy_key(kind: str, topic_id: str) -> str:
    v = get_vault()
    if kind == "ocr":
        return v.intel_text_key(topic_id)
    if kind == "tags":
        return v.topic_tags_key(topic_id)
    if kind == "summary":
        return v.intel_summary_key(topic_id)
    return v.agent_response_key(topic_id, kind)


def _live_payload(kind: str, topic_id: str) -> Optional[dict[str, Any]]:
    obj = get_vault().read_json(_legacy_key(kind, topic_id))
    return obj if isinstance(obj, dict) and obj else None


def _migrate(kind: str, topic_id: str, model: str) -> dict[str, Any]:
    """Seed v1 (scout, published) from the legacy flat key if the manifest is
    empty, so existing topics show history without a regen."""
    v = get_vault()
    key = _manifest_key(kind, topic_id, model)
    man = v.read_manifest(key)
    if man.get("versions"):
        return man
    legacy = v.read_json(_legacy_key(kind, topic_id))
    if isinstance(legacy, dict) and legacy:
        return v.add_version(
            key, legacy, source="scout", author="scout", note="migrated", model=model, publish=True
        )
    return man


def _apply_published(kind: str, topic_id: str, payload: dict[str, Any]) -> None:
    """Make a version live for downstream consumers (sync legacy + hot cache)."""
    v = get_vault()
    if kind == "tags":
        catalog.apply_published_tags(topic_id, payload)
    else:
        v.write_json(_legacy_key(kind, topic_id), payload, compact=True)


def _is_migrate_note(note: str) -> bool:
    return (note or "").strip().lower().startswith("migrated")


def _model_available(versions: list[dict[str, Any]]) -> bool:
    """True only if this namespace has a real generation/edit — not a live-key seed.

    Migrate-on-read used to copy response.json into every empty model folder, which
    made nova look identical to llama. Those clones are not selectable in Master.
    """
    if not versions:
        return False
    return any(not _is_migrate_note(str(v.get("note") or "")) for v in versions)


def _kind_state(kind: str, topic_id: str, model: str, *, migrate: bool = True) -> dict[str, Any]:
    v = get_vault()
    man = _migrate(kind, topic_id, model) if migrate else v.read_manifest(_manifest_key(kind, topic_id, model))
    pub_sha = man.get("published")
    draft_sha = man.get("draft")
    reviewed_sha = man.get("reviewed")
    key = _manifest_key(kind, topic_id, model)
    versions = list(reversed(man.get("versions") or []))
    is_manual = kind != "ocr" and v.slug(model) == v.slug(MANUAL_MODEL)
    if kind == "ocr" or is_manual:
        available = True
    else:
        available = _model_available(versions)
    return {
        "kind": kind,
        "model": model or None,
        "slug": v.slug(model) if model else None,
        "published_sha": pub_sha,
        "draft_sha": draft_sha,
        "reviewed_sha": reviewed_sha,
        "ok": bool(reviewed_sha and pub_sha and reviewed_sha == pub_sha),
        "published": v.read_version(key, pub_sha) if pub_sha else None,
        "draft": v.read_version(key, draft_sha) if draft_sha else None,
        "versions": versions,
        "available": available,
        "is_manual": is_manual,
    }


def _kind_examine(kind: str, topic_id: str, active_model: str) -> dict[str, Any]:
    """Full examine payload: live flat key + every model namespace that exists.

    Empty / migrate-only namespaces are listed with ``available: false``.
    ``manual`` is always included for non-OCR kinds so Master can curate by hand.
    """
    v = get_vault()
    models = list(v.list_kind_models(topic_id, kind))
    if kind != "ocr":
        # Runtime model (may be empty / n/a until generated).
        if active_model:
            active_slug = v.slug(active_model)
            if not any(v.slug(m) == active_slug for m in models):
                models.append(active_model)
        # Always-on Manual column.
        if not any(v.slug(m) == v.slug(MANUAL_MODEL) for m in models):
            models.append(MANUAL_MODEL)
    by_model: list[dict[str, Any]] = []
    for m in models if kind != "ocr" else [""]:
        by_model.append(_kind_state(kind, topic_id, m, migrate=False))
    # Stable column order: available LLMs, then manual, then unavailable stubs last.
    def _col_key(s: dict[str, Any]) -> tuple:
        m = s.get("model") or ""
        if s.get("is_manual"):
            return (1, m.lower())
        if s.get("available"):
            return (0, m.lower())
        return (2, m.lower())

    by_model.sort(key=_col_key)
    available = [s for s in by_model if s.get("available")]
    selected = next((s for s in available if s.get("model") == active_model), None)
    if selected is None:
        selected = available[0] if available else (
            by_model[0] if by_model else _kind_state(kind, topic_id, active_model, migrate=False)
        )
    return {
        **selected,
        "live": _live_payload(kind, topic_id),
        "live_key": _legacy_key(kind, topic_id),
        "models": by_model,
        "active_model": active_model or None,
    }


@router.get("/topics")
async def list_topics(
    _: Identity = Depends(require_admin),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    """Topics with curation status: how many versions, anything staged, last touched.

    Status aggregates across **all** model namespaces for each kind (so a qwen
    draft still flags the row when the runtime model is llama).
    """
    rows = session.exec(select(TopicIndex).order_by(TopicIndex.open_ms)).all()
    v = get_vault()
    model = await _model_for("tags")
    # Resolve active models once — list stays cheap (no per-topic S3 prefix walks).
    active_by_kind = {kind: await _model_for(kind) for kind in KINDS}
    out: list[dict[str, Any]] = []
    for row in rows:
        kinds: dict[str, Any] = {}
        has_draft = False
        edited = False
        last = ""
        for kind in KINDS:
            m = active_by_kind[kind]
            # Read-only: no migrate-on-read (that is 134×N S3 round-trips).
            man = v.read_manifest(_manifest_key(kind, row.topic_id, m))
            versions = man.get("versions") or []
            draft = bool(man.get("draft"))
            human = any(x.get("source") == "human" for x in versions)
            has_draft = has_draft or draft
            edited = edited or human
            if man.get("updated_at", "") > last:
                last = man.get("updated_at", "")
            published = bool(man.get("published"))
            kinds[kind] = {
                "versions": len(versions),
                "draft": draft,
                "edited": human,
                "published": published,
            }
        out.append(
            {
                "topic_id": row.topic_id,
                "topic_code": row.topic_code,
                "title": row.title,
                "topic_status": row.topic_status,
                "has_draft": has_draft,
                "edited": edited,
                "updated_at": last,
                "kinds": kinds,
            }
        )
    return {"model": model, "topics": out}


@router.get("/topics/{topic_id}")
async def get_topic(topic_id: str, _: Identity = Depends(require_admin)) -> dict[str, Any]:
    """Examine every kind: live flat key + all model namespaces with payloads."""
    state: dict[str, Any] = {"topic_id": topic_id, "kinds": {}}
    for kind in KINDS:
        active = await _model_for(kind)
        state["kinds"][kind] = _kind_examine(kind, topic_id, active)
    return state


@router.get("/topics/{topic_id}/{kind}/versions")
async def versions(
    topic_id: str,
    kind: str,
    model: Optional[str] = Query(None),
    _: Identity = Depends(require_admin),
) -> dict[str, Any]:
    if kind not in KINDS:
        raise HTTPException(status_code=404, detail="Unknown artifact kind")
    active = await _model_for(kind)
    return _kind_examine(kind, topic_id, _resolve_model(kind, model, active) if model else active)


@router.get("/topics/{topic_id}/{kind}/version/{sha}")
async def read_version(
    topic_id: str,
    kind: str,
    sha: str,
    model: Optional[str] = Query(None),
    _: Identity = Depends(require_admin),
) -> dict[str, Any]:
    if kind not in KINDS:
        raise HTTPException(status_code=404, detail="Unknown artifact kind")
    active = await _model_for(kind)
    m = _resolve_model(kind, model, active)
    payload = get_vault().read_version(_manifest_key(kind, topic_id, m), sha)
    if payload is None:
        raise HTTPException(status_code=404, detail="Version not found")
    return {"sha": sha, "model": m or None, "payload": payload}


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
    from . import topic_intel

    active = await _model_for(kind)
    # Optional pin: generate under a specific model namespace (bulk / compare).
    if model and kind != "ocr":
        from .. import ollama_client as oc
        from ..config import settings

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
