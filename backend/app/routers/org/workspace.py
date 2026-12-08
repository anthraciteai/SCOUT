"""Per-SBIR workspace: grants, shared/private drafts, and the collab report."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from ... import collab
from ...identity import Identity, get_identity
from ...vault import get_vault
from ._common import _assert_company
from .schemas import PromoteBody, TextBody

router = APIRouter(prefix="/api/org", tags=["org"])


def _sbir_summary(v, ident: Identity, topic_id: str) -> dict:
    cid = ident.company_id
    topic_meta = v.read_json(f"sbir/{topic_id}/{cid}/shared/topic.json") or {}
    work = v.read_json(v.work_meta_key(topic_id, cid, ident.user_id)) or {}
    writers = []
    prefix = f"sbir/{topic_id}/{cid}/users/"
    for key in v.list_prefix(prefix):
        if key.endswith("/meta.json"):
            uid = key[len(prefix) :].split("/", 1)[0]
            if uid and uid not in writers:
                writers.append(uid)
    report = collab.workspace_collab(v, topic_id, cid)
    return {
        "topic_id": topic_id,
        "title": topic_meta.get("title") or topic_meta.get("topicTitle") or topic_id,
        "topic_code": topic_meta.get("topic_code") or topic_meta.get("topicCode"),
        "cached_council": v.exists(v.user_path(topic_id, ident, "council.json"))
        or v.exists(v.shared_path(topic_id, ident, "council.json")),
        "cached_flint": bool(work.get("flint"))
        if work
        else v.exists(v.user_path(topic_id, ident, "flint.json")),
        "chat_turns": int(work.get("chat_turns") or 0),
        "has_shared_proposal": v.exists(v.shared_path(topic_id, ident, "proposal.md")),
        "has_my_draft": bool(work.get("has_draft"))
        if work
        else v.exists(v.draft_gate_key(topic_id, cid, ident.user_id)),
        "writers": writers,
        "cached_at": work.get("cached_at"),
        "company_id": cid,
        "overlap_count": len(report.get("overlaps") or []),
    }


def _sbir_detail(v, ident: Identity, topic_id: str) -> dict:
    summary = _sbir_summary(v, ident, topic_id)
    cid = ident.company_id
    others = []
    for uid in v.company_employees(cid):
        if uid == ident.user_id:
            continue
        other_meta = v.read_json(v.work_meta_key(topic_id, cid, uid)) or {}
        others.append(
            {
                "user_id": uid,
                "display_name": v.read_text(f"users/{uid}/display_name.txt").strip() or uid,
                "skills": v.lines(f"users/{uid}/skills.txt"),
                "company_id": cid,
                "has_flint": bool(other_meta.get("flint"))
                if other_meta
                else v.exists(f"sbir/{topic_id}/{cid}/users/{uid}/flint.json"),
                "has_draft": bool(other_meta.get("has_draft"))
                if other_meta
                else v.exists(v.draft_gate_key(topic_id, cid, uid)),
            }
        )
    return {
        **summary,
        "shared_proposal": v.read_text(v.shared_path(topic_id, ident, "proposal.md")),
        "shared_notes": v.read_text(v.shared_path(topic_id, ident, "notes.md")),
        "my_draft": v.read_text(v.user_path(topic_id, ident, "draft.md")),
        "my_notes": v.read_text(v.user_path(topic_id, ident, "notes.md")),
        "my_council": v.cache_get(v.user_path(topic_id, ident, "council.json")),
        "shared_council": v.cache_get(v.shared_path(topic_id, ident, "council.json")),
        "my_flint": v.cache_get(v.user_path(topic_id, ident, "flint.json")),
        "my_chats": v.list_chats(topic_id, ident),
        "teammates": others,
        "collab": collab.workspace_collab(v, topic_id, cid),
        "meta": v.read_json(v.work_meta_key(topic_id, cid, ident.user_id)),
        "paths": {
            "shared": f"sbir/{topic_id}/{cid}/shared/",
            "mine": f"sbir/{topic_id}/{cid}/users/{ident.user_id}/",
            "employees": f"companies/{cid}/employees/{ident.user_id}",
            "blob": "blobs/{sha}.json.gz",
        },
    }


@router.get("/sbir")
def list_sbir(ident: Identity = Depends(get_identity)):
    v = get_vault()
    _assert_company(ident)
    items = []
    for tid in v.federated_sbirs(ident):
        items.append(_sbir_summary(v, ident, tid))
    return {"sbirs": items}


@router.get("/sbir/{topic_id}")
def get_sbir(topic_id: str, ident: Identity = Depends(get_identity)):
    v = get_vault()
    cid = _assert_company(ident)
    if not v.can_read_sbir(ident, topic_id, cid):
        raise HTTPException(status_code=403, detail="No access to this SBIR")
    return _sbir_detail(v, ident, topic_id)


@router.post("/sbir/{topic_id}/grant")
def grant_sbir(
    topic_id: str,
    meta: dict | None = None,
    ident: Identity = Depends(get_identity),
):
    v = get_vault()
    _assert_company(ident)
    v.grant_sbir(ident, topic_id, meta or {"topic_id": topic_id})
    return _sbir_detail(v, ident, topic_id)


@router.put("/sbir/{topic_id}/shared/{name}")
def put_shared(topic_id: str, name: str, body: TextBody, ident: Identity = Depends(get_identity)):
    v = get_vault()
    _assert_company(ident)
    if name not in ("proposal.md", "notes.md"):
        raise HTTPException(status_code=400, detail="writable shared files: proposal.md, notes.md")
    v.grant_sbir(ident, topic_id, {"topic_id": topic_id})
    current = v.read_text(v.shared_path(topic_id, ident, name))
    if name == "proposal.md" and body.expected_sha and collab.content_sha(current) != body.expected_sha:
        raise HTTPException(
            status_code=409,
            detail="Shared proposal changed. Reload and retry.",
        )
    v.write_text(v.shared_path(topic_id, ident, name), body.text)
    return {"ok": True, "proposal_sha": collab.content_sha(body.text) if name == "proposal.md" else None}


@router.put("/sbir/{topic_id}/mine/{name}")
def put_mine(topic_id: str, name: str, body: TextBody, ident: Identity = Depends(get_identity)):
    v = get_vault()
    _assert_company(ident)
    if name not in ("draft.md", "notes.md"):
        raise HTTPException(status_code=400, detail="writable personal files: draft.md, notes.md")
    v.grant_sbir(ident, topic_id, {"topic_id": topic_id})
    v.write_text(v.user_path(topic_id, ident, name), body.text)
    card = None
    if name == "draft.md":
        v.set_draft_gate(topic_id, ident, body.text)
        card = collab.publish_card(v, topic_id, ident)
    return {"ok": True, "approach": card}


@router.get("/sbir/{topic_id}/collab")
def get_collab(topic_id: str, ident: Identity = Depends(get_identity)):
    v = get_vault()
    cid = _assert_company(ident)
    if not v.can_read_sbir(ident, topic_id, cid):
        raise HTTPException(status_code=403, detail="No access to this SBIR")
    return collab.workspace_collab(v, topic_id, cid)


@router.post("/sbir/{topic_id}/collab/refresh")
async def refresh_collab(
    topic_id: str,
    force: bool = False,
    ident: Identity = Depends(get_identity),
):
    v = get_vault()
    cid = _assert_company(ident)
    if not v.can_read_sbir(ident, topic_id, cid):
        raise HTTPException(status_code=403, detail="No access to this SBIR")
    v.grant_sbir(ident, topic_id, {"topic_id": topic_id})
    return await collab.refresh_collab(v, topic_id, cid, force=force)


@router.post("/sbir/{topic_id}/collab/promote")
def promote_collab(topic_id: str, body: PromoteBody, ident: Identity = Depends(get_identity)):
    v = get_vault()
    _assert_company(ident)
    v.grant_sbir(ident, topic_id, {"topic_id": topic_id})
    result = collab.promote_into_shared(
        v,
        topic_id,
        ident,
        theme=body.theme,
        bullets=body.bullets,
        expected_sha=body.expected_sha,
    )
    if result.get("conflict"):
        raise HTTPException(
            status_code=409,
            detail="Shared proposal changed under you. Reload and promote again.",
        )
    return result
