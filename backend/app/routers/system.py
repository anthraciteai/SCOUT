"""Health, Ollama status, and agent metadata."""
from fastapi import APIRouter, Depends, HTTPException

from .. import llm_gate, ollama_client
from ..agents import AGENTS
from ..config import settings
from ..identity import Identity, can_master_override, get_identity
from ..llm_override import can_select_rerank_model

router = APIRouter(prefix="/api/system", tags=["system"])


@router.get("/health")
def health():
    return {
        "status": "ok",
        "mode": settings.scout_mode,
        "llm": settings.llm_provider_name,
        "storage": settings.storage_backend_name,
        "llm_queue": llm_gate.stats(),
    }


@router.get("/ollama")
async def ollama_status():
    return await ollama_client.status()


@router.post("/ollama/pull")
async def ollama_pull(name: str | None = None):
    if settings.llm_provider_name == "bedrock":
        raise HTTPException(status_code=400, detail="Bedrock models are managed by AWS; there is nothing to pull")
    model = name or settings.ollama_model
    await ollama_client.pull_model(model)
    return {"pulled": model}


@router.get("/agents")
def agents():
    return [
        {"name": name, "role": spec["role"]}
        for name, spec in AGENTS.items()
    ]


@router.get("/policy")
def policy(ident: Identity = Depends(get_identity)):
    return {
        "council_min_score": settings.council_min_score,
        "council_gate_enabled": settings.council_gate_enabled,
        "council_daily_user_cap": settings.council_daily_user_cap,
        "council_daily_company_cap": settings.council_daily_company_cap,
        "can_master_override": can_master_override(ident),
        "can_select_rerank_model": can_select_rerank_model(ident),
        "roles": ident.roles,
    }
