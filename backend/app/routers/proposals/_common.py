"""Small shared helpers used by more than one proposals sub-router."""
from typing import Optional

from fastapi.responses import StreamingResponse

from ... import dsip, ollama_client
from ...agents import summarize_topic
from ...commons.hashing import sha16  # re-exported for sub-routers

__all__ = ["build_topic_context", "stream", "sha16"]


async def build_topic_context(topic_id: Optional[str]) -> str:
    """A short TARGET TOPIC block for a draft, or '' if unavailable."""
    if not topic_id:
        return ""
    try:
        topic = await dsip.get_topic(topic_id)
        if isinstance(topic, dict) and "topic" in topic and isinstance(topic["topic"], dict):
            topic = {**topic, **topic["topic"]}
        return "\n\nTARGET TOPIC:\n" + summarize_topic(topic)
    except Exception:
        return ""


def stream(system: str, prompt: str) -> StreamingResponse:
    """Stream a plain-text LLM completion (reviewer-style feedback)."""

    async def gen():
        async for chunk in ollama_client.chat_stream(system, prompt, temperature=0.4):
            yield chunk

    return StreamingResponse(gen(), media_type="text/plain; charset=utf-8")
