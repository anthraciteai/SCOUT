"""Read-only curation endpoints: topic list, examine, version history/read."""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, select

from ...db import get_session
from ...identity import Identity, require_admin
from ...models import TopicIndex
from ...vault import get_vault
from .keys import KINDS, _manifest_key, _model_for, _resolve_model
from .state import _kind_examine

router = APIRouter(prefix="/api/curation", tags=["curation"])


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
