"""Request-scoped LLM model override (Master re-rank picker, etc.)."""
from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any, Iterator, Optional

from .config import settings
from .identity import Identity, can_master_override, has_role

# Empty string / None → use env default (BEDROCK_MODEL_ID or OLLAMA_MODEL).
_override_model: ContextVar[Optional[str]] = ContextVar("scout_llm_override_model", default=None)

# Models Master may pick for re-rank. `api` tells the client how Bedrock is reached.
MASTER_RERANK_MODELS: list[dict[str, Any]] = [
    {
        "id": "google.gemma-4-31b",
        "label": "Gemma 4 31B",
        "api": "mantle",
        "blurb": "Strong JSON + creative sparks (Bedrock Mantle).",
        "recommended": True,
    },
    {
        "id": "openai.gpt-oss-120b-1:0",
        "label": "gpt-oss-120b",
        "api": "converse",
        "blurb": "Open-weight 120B via Bedrock Converse.",
        "recommended": False,
    },
    {
        "id": "qwen.qwen3-32b-v1:0",
        "label": "Qwen3 32B",
        "api": "converse",
        "blurb": "Fast Bedrock Qwen; good reason pass.",
        "recommended": False,
    },
    {
        "id": "amazon.nova-lite-v1:0",
        "label": "Nova Lite",
        "api": "converse",
        "blurb": "Cheap / fast Bedrock default.",
        "recommended": False,
    },
]


def get_override_model() -> Optional[str]:
    mid = _override_model.get()
    if mid is None:
        return None
    mid = mid.strip()
    return mid or None


def set_override_model(model_id: Optional[str]) -> None:
    _override_model.set((model_id or "").strip() or None)


@contextmanager
def override_model(model_id: Optional[str]) -> Iterator[None]:
    token = _override_model.set((model_id or "").strip() or None)
    try:
        yield
    finally:
        _override_model.reset(token)


def can_select_rerank_model(ident: Optional[Identity]) -> bool:
    """Who may pick a non-default LLM for re-rank.

    Same Keycloak Master path as council override, plus local stub owners/admins
    so laptop Masters can use Gemma without Cognito/Keycloak.
    """
    if can_master_override(ident):
        return True
    if not ident:
        return False
    if settings.auth_disabled:
        if has_role(ident, "super_admin") or has_role(ident, "master") or has_role(ident, "user_master"):
            return True
        uid = (ident.user_id or "").strip().lower()
        if uid in {x.lower() for x in settings.scout_owner_list}:
            return True
        if uid in {x.lower() for x in settings.scout_admin_list}:
            return True
        # Dev stub identity gets the picker so local Masters can exercise it.
        if uid == "dev":
            return True
    return False


def allowed_model_ids() -> set[str]:
    return {str(m["id"]) for m in MASTER_RERANK_MODELS if m.get("id")}


def validate_rerank_model(model_id: Optional[str], ident: Optional[Identity]) -> Optional[str]:
    """Return cleaned model id, or None for default. Raises ValueError if forbidden."""
    mid = (model_id or "").strip()
    if not mid:
        return None
    if not can_select_rerank_model(ident):
        raise ValueError("Model picker requires Master / super_admin override.")
    if mid not in allowed_model_ids():
        raise ValueError(f"Model '{mid}' is not in the Master re-rank allow-list.")
    return mid


def is_mantle_model(model_id: str) -> bool:
    mid = (model_id or "").strip().lower()
    if mid.startswith("google.gemma"):
        return True
    for row in MASTER_RERANK_MODELS:
        if row.get("id") == model_id and row.get("api") == "mantle":
            return True
    return False


def default_model_label() -> str:
    if (settings.llm_provider_name or "") == "bedrock":
        return settings.bedrock_model_id or "bedrock default"
    return settings.ollama_model or "ollama default"


def rerank_model_options(ident: Optional[Identity]) -> dict[str, Any]:
    can = can_select_rerank_model(ident)
    return {
        "can_select_model": can,
        "default_model": default_model_label(),
        "models": list(MASTER_RERANK_MODELS) if can else [],
    }
