"""Embedding vectors (Ollama /api/embeddings, Bedrock when forced)."""
from __future__ import annotations

from typing import Optional

import httpx

from ..config import settings
from ..llm_gate import slot
from ._base import _use_bedrock
from .models import _has_name, _list_models


async def embed(text: str, *, model: Optional[str] = None) -> Optional[list[float]]:
    """Return a vector or None if no embed model is installed. Does not pull."""
    async with slot():
        if _use_bedrock():
            from .. import bedrock_client

            return await bedrock_client.embed(text)
        return await _embed_ollama(text, model=model)


async def _embed_ollama(text: str, *, model: Optional[str] = None) -> Optional[list[float]]:
    mdl = model or settings.ollama_embed_model
    if not mdl:
        return None
    available = await _list_models()
    if not _has_name(available, mdl):
        return None
    payload = {"model": mdl, "prompt": (text or "")[:6000]}
    try:
        async with httpx.AsyncClient(base_url=settings.ollama_base_url, timeout=60.0) as c:
            r = await c.post("/api/embeddings", json=payload)
            if r.status_code >= 400:
                r = await c.post("/api/embed", json={"model": mdl, "input": payload["prompt"]})
            r.raise_for_status()
            data = r.json()
            vec = data.get("embedding")
            if not vec and isinstance(data.get("embeddings"), list) and data["embeddings"]:
                vec = data["embeddings"][0]
            if isinstance(vec, list) and vec and isinstance(vec[0], (int, float)):
                return [float(x) for x in vec]
    except Exception:
        return None
    return None
