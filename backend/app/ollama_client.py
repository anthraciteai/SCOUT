"""Async Ollama client used by all agents.

Handles model availability: if the configured model is missing it will try to
pull it (best-effort) or fall back to OLLAMA_FALLBACK_MODEL.

Structured (JSON) calls are model-agnostic: thinking is off, Ollama
`format=json` (or a JSON Schema) is set, and empty/invalid replies get one
repair pass before we give up.
"""
import json
from typing import Any, AsyncGenerator, Optional

import httpx

from .config import settings
from .json_extract import extract_json_object, payload_empty
from .llm_gate import slot, stats as gate_stats

_resolved_model: Optional[str] = None

_JSON_REPAIR_USER = (
    "Your previous reply was empty or not valid JSON. "
    "Reply with ONLY one valid JSON object matching the required keys. "
    "No markdown fences, no commentary, no thinking aloud."
)


def _use_bedrock() -> bool:
    # Master re-rank model picker can force a Bedrock/Mantle id even when the
    # env default provider is Ollama.
    try:
        from .llm_override import allowed_model_ids, get_override_model, is_mantle_model

        mid = get_override_model()
        if mid and (mid in allowed_model_ids() or is_mantle_model(mid)):
            return True
    except Exception:
        pass
    return settings.llm_provider_name == "bedrock"


def _options(temperature: float) -> dict:
    """Sampler options for local Ollama. num_ctx is what keeps gpt-oss:20b on a 12 GB GPU."""
    opts = {
        "temperature": temperature,
        "num_predict": settings.ollama_num_predict,
    }
    if settings.ollama_num_ctx:
        opts["num_ctx"] = settings.ollama_num_ctx
    return opts


async def _list_models() -> list[str]:
    try:
        async with httpx.AsyncClient(base_url=settings.ollama_base_url, timeout=15.0) as c:
            r = await c.get("/api/tags")
            r.raise_for_status()
            data = r.json()
            return [m.get("name", "") for m in data.get("models", [])]
    except Exception:
        return []


async def resolve_model() -> str:
    """Return a usable model name, pulling/falling back as needed."""
    global _resolved_model
    try:
        from .llm_override import get_override_model

        override = get_override_model()
        if override:
            return override
    except Exception:
        pass
    if _use_bedrock():
        from . import bedrock_client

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
        from . import bedrock_client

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


def _has_name(available: list[str], name: str) -> bool:
    if not name:
        return False
    return any(m == name or m.startswith(name.split(":")[0] + ":") for m in available)


async def embed(text: str, *, model: Optional[str] = None) -> Optional[list[float]]:
    """Return a vector or None if no embed model is installed. Does not pull."""
    async with slot():
        if _use_bedrock():
            from . import bedrock_client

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


async def chat(
    system: str,
    prompt: str,
    *,
    model: Optional[str] = None,
    temperature: float = 0.3,
    format_json: bool = False,
    think: Optional[bool] = None,
    json_schema: Optional[dict] = None,
    num_predict: Optional[int] = None,
) -> str:
    """Non-streaming chat completion. Returns the assistant text."""
    return await chat_messages(
        [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt},
        ],
        model=model,
        temperature=temperature,
        format_json=format_json,
        think=think,
        json_schema=json_schema,
        num_predict=num_predict,
    )


async def chat_json(
    system: str,
    prompt: str,
    *,
    model: Optional[str] = None,
    temperature: float = 0.3,
    json_schema: Optional[dict] = None,
    num_predict: Optional[int] = None,
) -> dict[str, Any]:
    """Structured completion → always a dict (model-independent).

    Forces JSON mode + thinking off, parses/repairs the reply, and returns
    ``{}`` / ``{\"raw\": ...}`` only when the model truly cannot comply.
    """
    text = await chat(
        system,
        prompt,
        model=model,
        temperature=temperature,
        format_json=True,
        json_schema=json_schema,
        num_predict=num_predict,
    )
    return extract_json_object(text)


async def chat_messages(
    messages: list[dict],
    *,
    model: Optional[str] = None,
    temperature: float = 0.3,
    format_json: bool = False,
    think: Optional[bool] = None,
    json_schema: Optional[dict] = None,
    num_predict: Optional[int] = None,
) -> str:
    """Multi-turn chat. `messages` are Ollama {role, content} dicts."""
    mdl = None if _use_bedrock() else (model or await resolve_model())
    async with slot():
        if _use_bedrock():
            from . import bedrock_client

            return await bedrock_client.complete(messages, temperature=temperature, json_mode=format_json)
        return await _chat_ollama(
            messages,
            model=mdl or await resolve_model(),
            temperature=temperature,
            format_json=format_json,
            think=think,
            json_schema=json_schema,
            num_predict=num_predict,
        )


def _message_text(data: dict, *, format_json: bool) -> str:
    """Prefer the answer. Reasoning models often fill `thinking` and leave
    `content` empty or `{}` — recover JSON from thinking when needed."""
    msg = data.get("message") or {}
    content = str(msg.get("content") or "").strip()
    thinking = str(msg.get("thinking") or "").strip()
    if not format_json:
        return content
    if content:
        parsed = extract_json_object(content)
        if not payload_empty(parsed):
            return content
    if thinking and "{" in thinking:
        return thinking
    return content


async def _post_chat(
    messages: list[dict],
    *,
    model: str,
    temperature: float,
    format_field: Any = None,
    think: Optional[bool] = None,
    num_predict: Optional[int] = None,
) -> str:
    options = _options(temperature)
    if num_predict is not None:
        options["num_predict"] = num_predict
    body: dict = {
        "model": model,
        "messages": messages,
        "stream": False,
        "options": options,
    }
    if format_field is not None:
        body["format"] = format_field
    if think is not None:
        body["think"] = think

    async with httpx.AsyncClient(base_url=settings.ollama_base_url, timeout=settings.ollama_timeout) as c:
        r = await c.post("/api/chat", json=body)
        r.raise_for_status()
        return _message_text(r.json(), format_json=format_field is not None)


async def _chat_ollama(
    messages: list[dict],
    *,
    model: str,
    temperature: float,
    format_json: bool,
    think: Optional[bool] = None,
    json_schema: Optional[dict] = None,
    num_predict: Optional[int] = None,
) -> str:
    if not format_json:
        return await _post_chat(
            messages,
            model=model,
            temperature=temperature,
            think=think,
            num_predict=num_predict,
        )

    # Structured path — same for every model: JSON format, no thinking budget.
    format_field: Any = json_schema if json_schema else "json"
    try:
        text = await _post_chat(
            messages,
            model=model,
            temperature=temperature,
            format_field=format_field,
            think=False,
            num_predict=num_predict,
        )
    except httpx.HTTPStatusError:
        # Older Ollama rejects a schema object — fall back to bare "json".
        if format_field != "json":
            text = await _post_chat(
                messages,
                model=model,
                temperature=temperature,
                format_field="json",
                think=False,
                num_predict=num_predict,
            )
        else:
            raise

    parsed = extract_json_object(text)
    if not payload_empty(parsed):
        # Re-serialize so callers always see clean JSON text.
        if "raw" not in parsed:
            return json.dumps(parsed, ensure_ascii=False)
        return text

    # One repair pass — still JSON mode, colder sampler.
    repair_messages = list(messages) + [
        {"role": "assistant", "content": text or "{}"},
        {"role": "user", "content": _JSON_REPAIR_USER},
    ]
    try:
        repaired = await _post_chat(
            repair_messages,
            model=model,
            temperature=min(temperature, 0.2),
            format_field="json",
            think=False,
        )
    except Exception:
        return text

    repaired_obj = extract_json_object(repaired)
    if not payload_empty(repaired_obj) and "raw" not in repaired_obj:
        return json.dumps(repaired_obj, ensure_ascii=False)
    return repaired or text


async def chat_final(
    system: str,
    prompt: str,
    *,
    model: Optional[str] = None,
    temperature: float = 0.2,
    think: bool = False,
    num_predict: int = 700,
) -> str:
    """Return the answer text, not the hidden reasoning.

    A non-streaming gpt-oss reply can come back empty when thinking is off,
    because the final message drops the answer. The stream still carries it
    in message.content, so this call collects those chunks.
    """
    messages = [
        {"role": "system", "content": system},
        {"role": "user", "content": prompt},
    ]
    mdl = None if _use_bedrock() else (model or await resolve_model())
    async with slot():
        if _use_bedrock():
            from . import bedrock_client

            return await bedrock_client.complete(messages, temperature=temperature, json_mode=False)
        parts: list[str] = []
        async for chunk in _stream_ollama(
            messages,
            model=mdl or await resolve_model(),
            temperature=temperature,
            think=think,
            num_predict=num_predict,
        ):
            parts.append(chunk)
        return "".join(parts).strip()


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
            from . import bedrock_client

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
