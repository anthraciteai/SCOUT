"""Non-streaming chat completions, including the structured (JSON) path.

Structured calls are model-agnostic: thinking is off, Ollama ``format=json``
(or a JSON Schema) is set, and empty/invalid replies get one repair pass.
"""
from __future__ import annotations

import json
from typing import Any, Optional

import httpx

from ..config import settings
from ..json_extract import extract_json_object, payload_empty
from ..llm_gate import slot
from ._base import _JSON_REPAIR_USER, _options, _use_bedrock
from .models import resolve_model
from .streaming import _stream_ollama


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
    light: bool = False,
) -> str:
    """Non-streaming chat completion. Returns the assistant text.

    light=True marks a cheap job (tags, reasons, summaries): on Bedrock it goes
    to BEDROCK_LIGHT_MODEL_ID with low reasoning effort."""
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
        light=light,
    )


async def chat_json(
    system: str,
    prompt: str,
    *,
    model: Optional[str] = None,
    temperature: float = 0.3,
    json_schema: Optional[dict] = None,
    num_predict: Optional[int] = None,
    light: bool = False,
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
        light=light,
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
    light: bool = False,
) -> str:
    """Multi-turn chat. `messages` are Ollama {role, content} dicts."""
    mdl = None if _use_bedrock() else (model or await resolve_model())
    async with slot():
        if _use_bedrock():
            from .. import bedrock_client

            return await bedrock_client.complete(
                messages,
                temperature=temperature,
                json_mode=format_json,
                max_tokens=num_predict,
                light=light,
            )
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
    light: bool = False,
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
            from .. import bedrock_client

            return await bedrock_client.complete(
                messages, temperature=temperature, json_mode=False, max_tokens=num_predict, light=light
            )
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
