"""Kinds, model resolution, and vault key helpers for curated global artifacts.

Every artifact is a list of immutable versions in the vault with a `published`
pointer (what everyone reads) and an optional `draft`. Tags/summary/agents are
**model-namespaced** (each LLM keeps its own manifest); OCR is model-agnostic.
"""
from __future__ import annotations

from typing import Any, Optional

from ... import ollama_client
from ...vault import get_vault

# Global solicitation-intrinsic agents (resume-independent, shared org-wide).
AGENT_KINDS = ("objectives", "program_office")
KINDS = ("ocr", "tags", "summary") + AGENT_KINDS
# Human-curated column in Master — always available, never an LLM id.
MANUAL_MODEL = "manual"


async def _model_for(kind: str) -> str:
    """Tags/summary/agents are namespaced by the generating LLM; OCR is model-agnostic."""
    if kind == "ocr":
        return ""
    try:
        return await ollama_client.resolve_model()
    except Exception:
        from ...config import settings

        return settings.ollama_model


def _resolve_model(kind: str, model: Optional[str], active: str) -> str:
    if kind == "ocr":
        return ""
    return (model or "").strip() or active


def _manifest_key(kind: str, topic_id: str, model: str) -> str:
    v = get_vault()
    if kind == "ocr":
        return v.ocr_manifest_key(topic_id)
    if kind == "tags":
        return v.tags_manifest_key(topic_id, model)
    if kind == "summary":
        return v.summary_manifest_key(topic_id, model)
    return v.agent_manifest_key(topic_id, kind, model)


def _legacy_key(kind: str, topic_id: str) -> str:
    v = get_vault()
    if kind == "ocr":
        return v.intel_text_key(topic_id)
    if kind == "tags":
        return v.topic_tags_key(topic_id)
    if kind == "summary":
        return v.intel_summary_key(topic_id)
    return v.agent_response_key(topic_id, kind)


def _live_payload(kind: str, topic_id: str) -> Optional[dict[str, Any]]:
    obj = get_vault().read_json(_legacy_key(kind, topic_id))
    return obj if isinstance(obj, dict) and obj else None
