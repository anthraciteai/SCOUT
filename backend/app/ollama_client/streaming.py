"""Streaming chat completions (token chunks)."""
from __future__ import annotations

import json
from typing import AsyncGenerator, Optional

import httpx

from ..config import settings
from ..llm_gate import slot
from ._base import _options, _use_bedrock
from .models import resolve_model


async def chat_stream(
    system: str,
    prompt: str,
    *,
    model: Optional[str] = None,
    temperature: float = 0.4,
) -> AsyncGenerator[str, None]:
    """Streaming chat completion. Yields text chunks."""
    async for chunk in chat_stream_messages(
        [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt},
        ],
        model=model,
        temperature=temperature,
    ):
        yield chunk


async def chat_stream_messages(
    messages: list[dict],
    *,
    model: Optional[str] = None,
    temperature: float = 0.4,
) -> AsyncGenerator[str, None]:
    """Multi-turn streaming chat. Yields text chunks as Ollama emits them."""
    mdl = None if _use_bedrock() else (model or await resolve_model())
    async with slot():
        if _use_bedrock():
            from .. import bedrock_client

            async for chunk in bedrock_client.stream(messages, temperature=temperature):
                yield chunk
            return
        async for chunk in _stream_ollama(messages, model=mdl or "", temperature=temperature):
            yield chunk


async def _stream_ollama(
    messages: list[dict],
    *,
    model: str,
    temperature: float,
    think: Optional[bool] = None,
    num_predict: Optional[int] = None,
) -> AsyncGenerator[str, None]:
    options = _options(temperature)
    if num_predict is not None:
        options["num_predict"] = num_predict
    body: dict = {
        "model": model,
        "messages": messages,
        "stream": True,
        "options": options,
    }
    if think is not None:
        body["think"] = think
    async with httpx.AsyncClient(base_url=settings.ollama_base_url, timeout=settings.ollama_timeout) as c:
        async with c.stream("POST", "/api/chat", json=body) as resp:
            resp.raise_for_status()
            async for line in resp.aiter_lines():
                if not line.strip():
                    continue
                try:
                    obj = json.loads(line)
                except json.JSONDecodeError:
                    continue
                chunk = obj.get("message", {}).get("content", "")
                if chunk:
                    yield chunk
                if obj.get("done"):
                    break
