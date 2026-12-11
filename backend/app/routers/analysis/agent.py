"""POST /agent — run a single council agent (cached per user per topic)."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session

from ... import agents, collab, dsip
from ...db import get_session
from ...identity import current_identity
from ...resume_service import get_resume_text
from ...usage_meter import metered, record_event
from ...vault import get_vault
from ...vault.paths import agent_slug
from ._common import _merge_meta, _seed_chat

router = APIRouter(prefix="/api/analysis", tags=["analysis"])


class AgentRequest(BaseModel):
    topic_id: str
    agent: str
    resume_id: Optional[int] = None
    force: bool = False
    topics_meta: Optional[dict[str, dict]] = None
    # JSON of already-run agents, used as peer context for Collier/Hewer/Flint.
    context: Optional[str] = None


@router.post("/agent")
async def run_agent(req: AgentRequest, session: Session = Depends(get_session)):
    ident = current_identity()
    cid = ident.company_id if ident else None
    if agents.agent_role(req.agent, cid) is None:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown agent '{req.agent}'. Options: {agents.agent_names(cid)}",
        )
    _, resume_text = get_resume_text(session, req.resume_id)

    try:
        topic = await dsip.get_topic(req.topic_id)
    except Exception:
        topic = {"topicId": req.topic_id}
    if isinstance(topic, dict) and "topic" in topic and isinstance(topic["topic"], dict):
        topic = {**topic, **topic["topic"]}
    topic = _merge_meta(topic, (req.topics_meta or {}).get(req.topic_id))

    vault = get_vault()
    agent_name = agents.canonical_agent(req.agent)
    cache_name = f"{agent_slug(agent_name)}.json"
    if ident:
        vault.grant_sbir(
            ident,
            req.topic_id,
            {
                "topic_id": req.topic_id,
                "title": topic.get("topicTitle") or topic.get("title"),
                "topic_code": topic.get("topicCode") or topic.get("finalTopicCode"),
            },
        )
        if not req.force:
            cached = vault.cache_get(vault.user_path(req.topic_id, ident, cache_name))
            if not cached and agent_name == "Vein":
                cached = vault.cache_get(vault.user_path(req.topic_id, ident, "vien.json"))
            if cached and cached.get("result"):
                _seed_chat(vault, ident, req.topic_id, agent_name, cached["result"], cached.get("model") or "")
                return {
                    "agent": agent_name,
                    "result": cached["result"],
                    "model": cached.get("model") or "",
                    "cached": True,
                    "cached_at": cached.get("cached_at"),
                }

    topic_text = agents.summarize_topic(topic)
    extra = ""
    if req.context and agent_name in agents.AGENTS:
        extra = f"\n\nPEER ASSESSMENTS:\n{req.context}"
    with metered("agent"):
        result = await agents.run_single_agent(agent_name, topic_text, resume_text, extra=extra, company_id=cid)
    model = await agents.ollama_client.resolve_model()
    if ident:
        record_event(
            op="agent",
            company_id=ident.company_id,
            user_id=ident.user_id,
            topic_id=req.topic_id,
            model=model,
            meta={"agent": agent_name},
        )
    if ident:
        vault.cache_put(
            vault.user_path(req.topic_id, ident, cache_name),
            {"result": result},
            model,
            agent_name.lower(),
        )
        _seed_chat(vault, ident, req.topic_id, agent_name, result, model)
        collab.publish_card(vault, req.topic_id, ident)
    return {"agent": agent_name, "result": result, "model": model, "cached": False}
