"""Re-run tagging / a global agent over one topic's full OCR text (curation)."""
from __future__ import annotations

import json
from typing import Any

from sqlmodel import Session

from .. import agents, ollama_client
from ..config import settings
from ..models import TopicIndex
from .tags import _tag_pack
from .text import extract_phrases


async def retag_topic(topic_id: str) -> tuple[dict[str, Any], str]:
    """Re-extract phrases for one topic from its full OCR text. Returns the
    tag pack and the LLM model that produced it. Does NOT publish — the caller
    (curation) stages it as a version."""
    from ..db import engine
    from ..routers import topic_intel

    with Session(engine) as session:
        row = session.get(TopicIndex, topic_id)
        try:
            topic = json.loads(row.raw_json) if row and row.raw_json else {}
        except json.JSONDecodeError:
            topic = {}
    topic.setdefault("topicId", topic_id)
    full_text = ""
    try:
        tx = await topic_intel._ensure_text(topic_id)
        full_text = (tx.get("text") or "").strip()
    except Exception:
        full_text = ""
    tags = await extract_phrases(topic, full_text=full_text)
    tags["dsip_keywords"] = topic.get("keywords") or ""
    model = settings.ollama_model
    try:
        model = await ollama_client.resolve_model()
    except Exception:
        pass
    return _tag_pack(tags, {"topic_id": topic_id}), model


async def run_topic_agent(
    topic_id: str, agent: str, *, feedback: str = ""
) -> tuple[dict[str, Any], str]:
    """Run a GLOBAL solicitation-intrinsic agent (objectives / program_office)
    over one topic's full OCR text. Returns (result, model). Does NOT publish —
    the caller (curation) stages it as a version. ``feedback`` is curator notes
    for THIS run only — never applied to other model namespaces."""
    from ..db import engine
    from ..routers import topic_intel

    with Session(engine) as session:
        row = session.get(TopicIndex, topic_id)
        code = row.topic_code if row else ""
        title = row.title if row else ""
    header = f"Topic {code}: {title}\n\n" if (code or title) else ""
    body = ""
    try:
        tx = await topic_intel._ensure_text(topic_id)
        body = (tx.get("text") or "").strip()
    except Exception:
        body = ""
    model = settings.ollama_model
    try:
        model = await ollama_client.resolve_model()
    except Exception:
        pass
    result = await agents.run_global_agent(
        agent, header + body, model=model, feedback=feedback
    )
    return result, model
