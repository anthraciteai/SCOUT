"""Read-side listing endpoints. NOTE: the int `/{run_id}` route must register
after the literal routes here (and after all other sub-routers)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from ... import agents
from ...db import get_session
from ...identity import current_identity
from ...models import AnalysisRun
from ...vault import get_vault
from ._common import _from_cache, _serialize

router = APIRouter(prefix="/api/analysis", tags=["analysis"])


@router.get("/agents")
def list_agent_names():
    """The caller's council voices: its company's products, then Collier/Hewer/Flint."""
    ident = current_identity()
    cid = ident.company_id if ident else None
    out = [
        {
            "name": p["name"],
            "role": p.get("summary") or f"{p['name']} the product",
            "kind": "product",
            "id": p["id"],
            "enabled": p.get("enabled", True),
        }
        for p in agents.load_products(cid, include_disabled=True)
    ]
    out += [
        {"name": n, "role": agents.AGENTS[n]["role"], "kind": "team"} for n in agents.FIXED_AGENTS
    ]
    return out


@router.get("")
def list_runs(session: Session = Depends(get_session)):
    runs = session.exec(select(AnalysisRun).order_by(AnalysisRun.created_at.desc())).all()
    # light list (no full result payload)
    return [
        {
            "id": r.id,
            "topic_id": r.topic_id,
            "topic_code": r.topic_code,
            "title": r.title,
            "model": r.model,
            "fit_score": r.fit_score,
            "heavy_lift": r.heavy_lift,
            "recommendation": r.recommendation,
            "created_at": r.created_at.isoformat(),
        }
        for r in runs
    ]


@router.get("/topic/{topic_id}")
def latest_for_topic(topic_id: str, session: Session = Depends(get_session)):
    ident = current_identity()
    if ident:
        vault = get_vault()
        cached = vault.cache_get(vault.user_path(topic_id, ident, "council.json"))
        if not cached:
            cached = vault.cache_get(vault.shared_path(topic_id, ident, "council.json"))
        if cached and cached.get("result"):
            meta = vault.read_json(vault.shared_path(topic_id, ident, "topic.json")) or {}
            topic = {
                "topicId": topic_id,
                "topicCode": meta.get("topic_code") or meta.get("topicCode"),
                "topicTitle": meta.get("title") or meta.get("topicTitle"),
            }
            return _from_cache(topic_id, topic, cached)
    run = session.exec(
        select(AnalysisRun)
        .where(AnalysisRun.topic_id == topic_id)
        .order_by(AnalysisRun.created_at.desc())
    ).first()
    if not run:
        raise HTTPException(status_code=404, detail="No analysis for this topic")
    return _serialize(run)


@router.get("/{run_id}")
def get_run(run_id: int, session: Session = Depends(get_session)):
    run = session.get(AnalysisRun, run_id)
    if not run:
        raise HTTPException(status_code=404, detail="Not found")
    return _serialize(run)
