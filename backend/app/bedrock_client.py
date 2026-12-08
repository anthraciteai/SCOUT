"""AWS Bedrock runtime. Used when SCOUT_MODE=cloud or LLM_PROVIDER=bedrock.

Chat goes through the Converse API so the model id can change without a new
request shape. Embeddings use Titan (or whatever BEDROCK_EMBED_MODEL_ID is).
Credentials are the standard boto3 chain: IRSA on EKS, env keys, or a profile.
"""
from __future__ import annotations

import asyncio
import json
import threading
from typing import AsyncGenerator, Optional

from .config import settings

_client = None


def model_id() -> str:
    from .llm_override import get_override_model

    override = get_override_model()
    if override:
        return override
    return settings.bedrock_model_id


def _runtime():
    global _client
    if _client is None:
        import boto3

        _client = boto3.client("bedrock-runtime", region_name=settings.resolved_aws_region)
    return _client


def _mantle_chat_completions(messages: list[dict], *, temperature: float, json_mode: bool, mid: str) -> str:
    """Gemma 4 (+ other Mantle-only ids) via OpenAI-compatible chat completions + SigV4."""
    import boto3
    from botocore.auth import SigV4Auth
    from botocore.awsrequest import AWSRequest

    region = settings.resolved_aws_region
    system, turns = to_converse(messages, json_mode=json_mode)
    oai_msgs: list[dict] = []
    if system:
        oai_msgs.append({"role": "system", "content": "\n\n".join(b.get("text", "") for b in system)})
    for turn in turns:
        texts = [c.get("text", "") for c in (turn.get("content") or []) if isinstance(c, dict)]
        oai_msgs.append({"role": turn["role"], "content": "\n".join(texts)})

    payload: dict = {
        "model": mid,
        "temperature": float(temperature),
        "max_tokens": _max_tokens_for(mid),
        "messages": oai_msgs,
    }
    # Gemma often returns `{}` when response_format is forced; rely on the system
    # JSON instruction from to_converse instead.
    if json_mode and "gemma" not in mid.lower():
        payload["response_format"] = {"type": "json_object"}

    body = json.dumps(payload)
    url = f"https://bedrock-mantle.{region}.api.aws/openai/v1/chat/completions"
    session = boto3.Session()
    creds = session.get_credentials()
    if creds is None:
        raise RuntimeError("No AWS credentials for Bedrock Mantle")
    frozen = creds.get_frozen_credentials()
    aws_req = AWSRequest(method="POST", url=url, data=body, headers={"Content-Type": "application/json"})
    SigV4Auth(frozen, "bedrock", region).add_auth(aws_req)
    prepared = aws_req.prepare()

    import urllib.error
    import urllib.request

    req = urllib.request.Request(url, data=body.encode(), headers=dict(prepared.headers), method="POST")
    try:
        with urllib.request.urlopen(req, timeout=float(settings.ollama_timeout or 600)) as resp:
            raw = json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="ignore")[:800]
        # Retry once without response_format if the model rejects it.
        if json_mode and e.code in (400, 422) and "response_format" in detail.lower():
            payload.pop("response_format", None)
            body2 = json.dumps(payload)
            aws_req2 = AWSRequest(method="POST", url=url, data=body2, headers={"Content-Type": "application/json"})
            SigV4Auth(frozen, "bedrock", region).add_auth(aws_req2)
            prepared2 = aws_req2.prepare()
            req2 = urllib.request.Request(url, data=body2.encode(), headers=dict(prepared2.headers), method="POST")
            with urllib.request.urlopen(req2, timeout=float(settings.ollama_timeout or 600)) as resp2:
                raw = json.loads(resp2.read().decode())
        else:
            raise RuntimeError(f"Bedrock Mantle HTTP {e.code}: {detail}") from e

    choice = (raw.get("choices") or [{}])[0]
    text = ((choice.get("message") or {}).get("content")) or ""
    return strip_json_fence(text) if json_mode else text


def _max_tokens_for(mid: str) -> int:
    configured = int(settings.ollama_num_predict or 2048)
    low = (mid or "").lower()
    if "gpt-oss" in low:
        return max(configured, 8192)
    if "claude" in low or "opus" in low:
        return max(configured, 4096)
    if "gemma" in low:
        return max(configured, 4096)
    return max(configured, 2048)


def to_converse(messages: list[dict], *, json_mode: bool) -> tuple[list[dict], list[dict]]:
    """Ollama {role, content} messages -> Bedrock system blocks + turns.

    Converse requires the conversation to start with user and to alternate
    roles, so adjacent same-role turns are merged.
    """
    system_parts: list[str] = []
    turns: list[dict] = []
    for raw in messages:
        role = str(raw.get("role") or "user").lower()
        text = str(raw.get("content") or "")
        if role == "system":
            if text.strip():
                system_parts.append(text)
            continue
        role = "assistant" if role == "assistant" else "user"
        if turns and turns[-1]["role"] == role:
            turns[-1]["content"][0]["text"] += "\n" + text
        else:
            turns.append({"role": role, "content": [{"text": text}]})
    if not turns or turns[0]["role"] != "user":
        turns.insert(0, {"role": "user", "content": [{"text": "Continue."}]})
    if json_mode:
        system_parts.append("Respond with a single JSON object and no other text.")
    system = [{"text": part} for part in system_parts if part.strip()]
    return system, turns


def strip_json_fence(text: str) -> str:
    cleaned = (text or "").strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[-1] if "\n" in cleaned else cleaned
        if cleaned.endswith("```"):
            cleaned = cleaned[: cleaned.rfind("```")]
    return cleaned.strip()


def _max_tokens() -> int:
    """gpt-oss burns tokens on reasoning before answer text — keep headroom."""
    return _max_tokens_for(model_id())


def _content_text(parts: list) -> str:
    """Join assistant text blocks; tolerate SDK-unknown reasoning members."""
    chunks: list[str] = []
    for p in parts or []:
        if not isinstance(p, dict):
            continue
        if p.get("text"):
            chunks.append(str(p["text"]))
            continue
        # Newer Converse shapes: reasoningContent / reasoningText
        rc = p.get("reasoningContent") or p.get("reasoningText")
        if isinstance(rc, dict):
            if rc.get("text"):
                chunks.append(str(rc["text"]))
            elif isinstance(rc.get("reasoningText"), dict) and rc["reasoningText"].get("text"):
                chunks.append(str(rc["reasoningText"]["text"]))
            elif rc.get("text") is None and "text" in (rc.get("reasoningText") or {}):
                chunks.append(str(rc["reasoningText"]["text"]))
        unknown = p.get("SDK_UNKNOWN_MEMBER")
        if isinstance(unknown, dict) and unknown.get("name") == "reasoningContent":
            # Boto3 too old to decode — ignore; answer usually follows as text
            continue
    return "".join(chunks)


def _converse_kwargs(messages: list[dict], *, temperature: float, json_mode: bool) -> dict:
    system, turns = to_converse(messages, json_mode=json_mode)
    body: dict = {
        "modelId": model_id(),
        "messages": turns,
        "inferenceConfig": {
            "maxTokens": _max_tokens(),
            "temperature": float(temperature),
        },
    }
    if system:
        body["system"] = system
    return body


def _complete_sync(messages: list[dict], *, temperature: float, json_mode: bool) -> str:
    from .llm_override import is_mantle_model

    mid = model_id()
    if is_mantle_model(mid):
        return _mantle_chat_completions(
            messages,
            temperature=temperature,
            json_mode=json_mode,
            mid=mid,
        )
    resp = _runtime().converse(**_converse_kwargs(messages, temperature=temperature, json_mode=json_mode))
    parts = resp.get("output", {}).get("message", {}).get("content") or []
    text = _content_text(parts)
    return strip_json_fence(text) if json_mode else text


async def complete(messages: list[dict], *, temperature: float = 0.3, json_mode: bool = False) -> str:
    return await asyncio.to_thread(_complete_sync, messages, temperature=temperature, json_mode=json_mode)


async def stream(messages: list[dict], *, temperature: float = 0.4) -> AsyncGenerator[str, None]:
    def _open():
        return _runtime().converse_stream(
            **_converse_kwargs(messages, temperature=temperature, json_mode=False)
        )

    resp = await asyncio.to_thread(_open)
    events = resp.get("stream")
    queue: asyncio.Queue = asyncio.Queue()
    loop = asyncio.get_running_loop()

    def _pump() -> None:
        try:
            for event in events or []:
                delta = (event.get("contentBlockDelta") or {}).get("delta") or {}
                text = delta.get("text")
                if text:
                    loop.call_soon_threadsafe(queue.put_nowait, text)
        finally:
            loop.call_soon_threadsafe(queue.put_nowait, None)

    threading.Thread(target=_pump, daemon=True).start()
    while True:
        item = await queue.get()
        if item is None:
            break
        yield item


def _embed_sync(text: str) -> Optional[list[float]]:
    model = (settings.bedrock_embed_model_id or "").strip()
    if not model:
        return None
    payload = json.dumps({"inputText": (text or "")[:8000]}).encode()
    resp = _runtime().invoke_model(modelId=model, body=payload, contentType="application/json", accept="application/json")
    raw = resp["body"].read()
    data = json.loads(raw)
    vec = data.get("embedding")
    if isinstance(vec, list) and vec:
        return [float(x) for x in vec]
    return None


async def embed(text: str) -> Optional[list[float]]:
    try:
        return await asyncio.to_thread(_embed_sync, text)
    except Exception:
        return None


def status() -> dict:
    return {
        "provider": "bedrock",
        "mode": settings.scout_mode,
        "base_url": f"bedrock://{settings.resolved_aws_region}",
        "configured_model": model_id(),
        "fallback_model": "",
        "embed_model": settings.bedrock_embed_model_id,
        "available_models": [model_id()] if model_id() else [],
        "model_ready": bool(model_id()),
        "embed_ready": bool(settings.bedrock_embed_model_id),
    }
