"""Working-conversation endpoints: GET/POST /chat with an agent per topic."""
from __future__ import annotations

import json
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session

from ... import agents, dsip
from ...db import get_session
from ...identity import Identity, current_identity, get_identity
from ...resume_service import get_resume_text
from ...vault import get_vault
from ...vault.paths import agent_slug
from ._common import _merge_meta, _proposal_context, _seed_chat

router = APIRouter(prefix="/api/analysis", tags=["analysis"])


class ChatRequest(BaseModel):
    topic_id: str
    agent: str
    message: str
    proposal_text: Optional[str] = None
    resume_id: Optional[int] = None
    topics_meta: Optional[dict[str, dict]] = None


def _cached_take(vault, topic_id: str, ident: Identity, agent: str) -> Optional[dict]:
    cached = vault.cache_get(vault.user_path(topic_id, ident, f"{agent_slug(agent)}.json"))
    if not cached and agent == "Vein":
        cached = vault.cache_get(vault.user_path(topic_id, ident, "vien.json"))
    return cached


@router.get("/chat/{topic_id}/{agent}")
def get_chat(topic_id: str, agent: str, ident: Identity = Depends(get_identity)):
    role = agents.agent_role(agent, ident.company_id)
    if role is None:
        raise HTTPException(status_code=400, detail=f"Unknown agent '{agent}'")
    vault = get_vault()
    log = vault.read_chat(topic_id, ident, agent)
    if not log.get("messages"):
        cached = _cached_take(vault, topic_id, ident, agent)
        if cached and cached.get("result"):
            _seed_chat(vault, ident, topic_id, agent, cached["result"], cached.get("model") or "")
            log = vault.read_chat(topic_id, ident, agent)
    return {
        "agent": agent,
        "role": role,
        "path": vault.chat_path(topic_id, ident, agent),
        "messages": log.get("messages") or [],
        "model": log.get("model") or "",
        "updated_at": log.get("updated_at"),
    }


@router.get("/chat/{topic_id}")
def list_chats(topic_id: str, ident: Identity = Depends(get_identity)):
    vault = get_vault()
    counts = vault.list_chats(topic_id, ident)
    chats = {}
    for name in agents.agent_names(ident.company_id):
        log = vault.read_chat(topic_id, ident, name)
        chats[name] = {
            "agent": name,
            "role": agents.agent_role(name, ident.company_id) or "",
            "messages": log.get("messages") or [],
            "count": counts.get(agent_slug(name), len(log.get("messages") or [])),
            "updated_at": log.get("updated_at"),
        }
    return {"topic_id": topic_id, "chats": chats}


@router.post("/chat")
async def post_chat(req: ChatRequest, session: Session = Depends(get_session)):
    text = (req.message or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="message is empty")
    ident = current_identity()
    if not ident:
        raise HTTPException(status_code=401, detail="Sign in to record the chat")
    role = agents.agent_role(req.agent, ident.company_id)
    if role is None:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown agent '{req.agent}'. Options: {agents.agent_names(ident.company_id)}",
        )

    agent_name = agents.canonical_agent(req.agent)
    vault = get_vault()
    vault.grant_sbir(ident, req.topic_id, {"topic_id": req.topic_id})

    try:
        topic = await dsip.get_topic(req.topic_id)
    except Exception:
        topic = {"topicId": req.topic_id}
    if isinstance(topic, dict) and "topic" in topic and isinstance(topic["topic"], dict):
        topic = {**topic, **topic["topic"]}
    topic = _merge_meta(topic, (req.topics_meta or {}).get(req.topic_id))

    _, resume_text = get_resume_text(session, req.resume_id)
    extra = _proposal_context(vault, ident, req.topic_id, req.proposal_text)
    cached = _cached_take(vault, req.topic_id, ident, agent_name)
    prior = (cached or {}).get("result") if cached else None
    if prior:
        extra = (
            (extra + "\n\n" if extra else "")
            + f"YOUR EARLIER STRUCTURED TAKE:\n{json.dumps(prior)[:2500]}"
        )

    log = vault.read_chat(req.topic_id, ident, agent_name)
    if not log.get("messages") and prior:
        _seed_chat(vault, ident, req.topic_id, agent_name, prior)
        log = vault.read_chat(req.topic_id, ident, agent_name)

    now = datetime.utcnow().isoformat() + "Z"
    history = list(log.get("messages") or [])
    user_row = {
        "role": "user",
        "speaker": ident.user_id,
        "text": text,
        "at": now,
    }
    reply = await agents.chat_with_agent(
        agent_name,
        agents.summarize_topic(topic),
        resume_text,
        history,
        text,
        extra=extra,
        company_id=ident.company_id,
    )
    model = await agents.ollama_client.resolve_model()
    assistant_row = {
        "role": "assistant",
        "speaker": agent_name,
        "text": reply.strip(),
        "at": datetime.utcnow().isoformat() + "Z",
    }
    log["model"] = model
    log["messages"] = history + [user_row, assistant_row]
    saved = vault.write_chat(req.topic_id, ident, agent_name, log)
    return {
        "agent": agent_name,
        "role": role,
        "path": vault.chat_path(req.topic_id, ident, agent_name),
        "messages": saved["messages"],
        "model": model,
        "updated_at": saved.get("updated_at"),
    }
