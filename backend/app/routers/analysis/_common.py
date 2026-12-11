"""Shared helpers for the analysis sub-routers: meta merge, cache (de)serialize,
chat seeding, proposal context. No routes here."""
from __future__ import annotations

import json
from datetime import datetime
from typing import Optional

from ... import agents
from ...identity import Identity
from ...models import AnalysisRun
from ...vault import get_vault

_META_MAP = {
    "topic_code": "topicCode",
    "title": "topicTitle",
    "component": "component",
    "program": "program",
    "topic_status": "topicStatus",
    "solicitation_title": "solicitationTitle",
}


def _merge_meta(topic: dict, meta: Optional[dict]) -> dict:
    if not meta:
        return topic
    for src, dst in _META_MAP.items():
        val = meta.get(src)
        if val and not topic.get(dst):
            topic[dst] = val
    return topic


def products_changed(result: dict, company_id: Optional[str]) -> bool:
    """True when a product the cached run used was edited or removed since."""
    used = result.get("products_used")
    if not isinstance(used, list) or not result.get("products_sha"):
        return False  # pre-dynamic blobs: nothing to compare against
    current = agents.load_products(company_id, include_disabled=True)
    picked = [agents.find_product(current, n) for n in used]
    if any(p is None for p in picked):
        return True
    return agents.products_sha(picked) != result.get("products_sha")


def topic_vector(session, topic_id: str) -> Optional[list[float]]:
    """The catalog's stored embedding for this topic (no model call)."""
    from ...models import TopicIndex

    row = session.get(TopicIndex, topic_id) if session is not None else None
    if row is None or not row.embedding_json:
        return None
    try:
        vec = json.loads(row.embedding_json)
    except json.JSONDecodeError:
        return None
    return vec if isinstance(vec, list) and vec else None


def _from_cache(topic_id: str, topic: dict, cached: dict) -> dict:
    result = cached.get("result") or {}
    council = result.get("council") or {}
    return {
        "id": 0,
        "topic_id": topic_id,
        "topic_code": topic.get("topicCode") or topic.get("finalTopicCode") or cached.get("topic_code"),
        "title": topic.get("topicTitle") or topic.get("title"),
        "model": cached.get("model") or result.get("model") or "",
        "fit_score": cached.get("fit_score") or council.get("fit_score"),
        "heavy_lift": cached.get("heavy_lift"),
        "recommendation": cached.get("recommendation") or council.get("recommendation"),
        "created_at": cached.get("cached_at") or "",
        "cached": True,
        "cached_at": cached.get("cached_at"),
        "result": result,
    }


def _result_from_store(raw: str) -> dict:
    try:
        obj = json.loads(raw or "{}")
    except json.JSONDecodeError:
        return {}
    if not isinstance(obj, dict):
        return {}
    if obj.get("sha") and "agents" not in obj and "council" not in obj:
        blob = get_vault().get_blob(str(obj["sha"])) or {}
        if isinstance(blob, dict) and isinstance(blob.get("result"), dict):
            return blob["result"]
        return blob if isinstance(blob, dict) else {}
    return obj


def _serialize(run: AnalysisRun) -> dict:
    return {
        "id": run.id,
        "topic_id": run.topic_id,
        "topic_code": run.topic_code,
        "title": run.title,
        "model": run.model,
        "fit_score": run.fit_score,
        "heavy_lift": run.heavy_lift,
        "recommendation": run.recommendation,
        "created_at": run.created_at.isoformat(),
        "cached": False,
        "result": _result_from_store(run.result_json or "{}"),
    }


def _seed_chat(vault, ident: Identity, topic_id: str, agent: str, result: dict, model: str = "") -> None:
    log = vault.read_chat(topic_id, ident, agent)
    if log.get("messages"):
        return
    opening = agents.opening_message(agent, result or {})
    if not opening:
        return
    log["model"] = model
    log["messages"] = [
        {
            "role": "assistant",
            "speaker": agent,
            "text": opening,
            "kind": "opening",
            "at": datetime.utcnow().isoformat() + "Z",
        }
    ]
    vault.write_chat(topic_id, ident, agent, log)


def _seed_chats(vault, ident: Identity, topic_id: str, agent_results: dict) -> None:
    for name, result in (agent_results or {}).items():
        if isinstance(result, dict):
            _seed_chat(vault, ident, topic_id, name, result)


def _proposal_context(vault, ident: Identity, topic_id: str, live_text: Optional[str] = None) -> str:
    parts: list[str] = []
    live = (live_text or "").strip()
    if live:
        parts.append("CURRENT EDITOR DRAFT (unsaved ok):\n" + live[:6000])
    shared = vault.read_text(vault.shared_path(topic_id, ident, "proposal.md")).strip()
    if shared and shared != live:
        parts.append("SHARED ORG PROPOSAL:\n" + shared[:4000])
    mine = vault.read_text(vault.user_path(topic_id, ident, "draft.md")).strip()
    if mine and mine != live and mine != shared:
        parts.append("PRIVATE DRAFT:\n" + mine[:3000])
    return "\n\n".join(parts)
