"""Provider selection + shared sampler options for the Ollama client."""
from __future__ import annotations

from ..config import settings

_JSON_REPAIR_USER = (
    "Your previous reply was empty or not valid JSON. "
    "Reply with ONLY one valid JSON object matching the required keys. "
    "No markdown fences, no commentary, no thinking aloud."
)


def _use_bedrock() -> bool:
    # Master re-rank model picker can force a Bedrock/Mantle id even when the
    # env default provider is Ollama.
    try:
        from ..llm_override import allowed_model_ids, get_override_model, is_mantle_model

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
