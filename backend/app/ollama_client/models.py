"""Model availability: resolve/pull the configured model, report status."""
from __future__ import annotations

from typing import Optional

import httpx

from ..config import settings
from ..llm_gate import stats as gate_stats
from ._base import _use_bedrock

_resolved_model: Optional[str] = None


async def _list_models() -> list[str]:
    try:
        async with httpx.AsyncClient(base_url=settings.ollama_base_url, timeout=15.0) as c:
            r = await c.get("/api/tags")
            r.raise_for_status()
            data = r.json()
            return [m.get("name", "") for m in data.get("models", [])]
    except Exception:
        return []


def _has_name(available: list[str], name: str) -> bool:
    if not name:
        return False
    return any(m == name or m.startswith(name.split(":")[0] + ":") for m in available)


async def resolve_model() -> str:
    """Return a usable model name, pulling/falling back as needed."""
    global _resolved_model
    try:
        from ..llm_override import get_override_model

        override = get_override_model()
        if override:
            return override
    except Exception:
        pass
    if _use_bedrock():
        from .. import bedrock_client

        return bedrock_client.model_id()
    if _resolved_model:
        return _resolved_model

    available = await _list_models()
    want = settings.ollama_model

    def _has(name: str) -> bool:
        return any(m == name or m.startswith(name.split(":")[0] + ":") for m in available)

    if _has(want):
        _resolved_model = want
        return want

    # Try to pull the desired model (may take a long time for 20b).
    try:
        await pull_model(want)
        _resolved_model = want
        return want
    except Exception:
        pass

    fb = settings.ollama_fallback_model
    if fb and _has(fb):
        _resolved_model = fb
        return fb
    if fb:
        try:
            await pull_model(fb)
            _resolved_model = fb
            return fb
        except Exception:
            pass

    # last resort: whatever is available
    if available:
        _resolved_model = available[0]
        return available[0]
    # give the caller the configured name; error will surface on use
    return want


async def pull_model(name: str) -> None:
    if _use_bedrock():
        raise RuntimeError("Bedrock models are managed by AWS; there is nothing to pull")
    async with httpx.AsyncClient(base_url=settings.ollama_base_url, timeout=None) as c:
        async with c.stream("POST", "/api/pull", json={"name": name}) as resp:
            resp.raise_for_status()
            async for _ in resp.aiter_lines():
                # consume the pull progress stream
                pass


async def status() -> dict:
    if _use_bedrock():
        from .. import bedrock_client

        info = bedrock_client.status()
        info["queue"] = gate_stats()
        return info
    available = await _list_models()
    return {
        "provider": "ollama",
        "mode": settings.scout_mode,
        "base_url": settings.ollama_base_url,
        "configured_model": settings.ollama_model,
        "fallback_model": settings.ollama_fallback_model,
        "embed_model": settings.ollama_embed_model,
        "available_models": available,
        "model_ready": any(
            m == settings.ollama_model
            or m.startswith(settings.ollama_model.split(":")[0] + ":")
            for m in available
        ),
        "embed_ready": _has_name(available, settings.ollama_embed_model),
        "queue": gate_stats(),
    }
