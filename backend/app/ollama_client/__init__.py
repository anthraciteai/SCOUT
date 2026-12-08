"""Async Ollama client used by all agents.

Handles model availability: if the configured model is missing it will try to
pull it (best-effort) or fall back to OLLAMA_FALLBACK_MODEL.

Structured (JSON) calls are model-agnostic: thinking is off, Ollama
``format=json`` (or a JSON Schema) is set, and empty/invalid replies get one
repair pass before we give up.

Split from a single ollama_client.py module; the public call surface
(``chat``, ``chat_json``, ``chat_messages``, ``chat_final``, ``chat_stream``,
``chat_stream_messages``, ``embed``, ``resolve_model``, ``pull_model``,
``status``) is unchanged.
"""
from __future__ import annotations

from ._base import _JSON_REPAIR_USER, _options, _use_bedrock
from .chat import (
    _chat_ollama,
    _message_text,
    _post_chat,
    chat,
    chat_final,
    chat_json,
    chat_messages,
)
from .embeddings import _embed_ollama, embed
from .models import _has_name, _list_models, pull_model, resolve_model, status
from .streaming import _stream_ollama, chat_stream, chat_stream_messages

__all__ = [
    "chat",
    "chat_json",
    "chat_messages",
    "chat_final",
    "chat_stream",
    "chat_stream_messages",
    "embed",
    "resolve_model",
    "pull_model",
    "status",
]
