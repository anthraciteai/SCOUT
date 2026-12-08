"""HTTP surface for topic intel. All work is deduped through the job registry
so a second request attaches to the in-flight run instead of re-OCR/re-prompt.
"""
from __future__ import annotations

from typing import Any

import httpx
from fastapi import APIRouter, HTTPException, Query

from ... import jobs, ollama_client
from ...config import settings
from ...identity import current_identity
from ...vault import get_vault
from .fit import _fit, _fit_owner
from .source import _ensure_text, ensure_topic_pdf
from .storage import _read_fit, _read_shared, _require_fit_access
from .summary import _ensure_summary

router = APIRouter(prefix="/api/topics", tags=["topic-intel"])

# Global, solicitation-intrinsic agents. Their published output is shared by
# everyone and mirrored to a flat key, so this read is cache-only (no model
# call, no re-prompt) — exactly what keeps 1000 users from re-asking.
_GLOBAL_AGENTS = ("objectives", "program_office")


@router.get("/{topic_id}/intel")
async def topic_intel_status(topic_id: str):
    """Vault cache map for this topic — no OCR, no LLM.

    Lets the UI show what User A already paid for (shared OCR + summary) vs what
    still needs a model call. Fit is per-caller only.
    """
    from . import _ident_key

    text = _read_shared(topic_id, "text")
    summary = _read_shared(topic_id, "summary")
    cid, uid = _ident_key()
    fit = _read_fit(topic_id, cid, uid)
    model = settings.ollama_model
    try:
        model = await ollama_client.resolve_model()
    except Exception:
        pass
    return {
        "topic_id": topic_id,
        "storage": settings.storage_backend_name,
        "storage_endpoint": settings.storage_endpoint or None,
        "model": model,
        "text": {
            "cached": bool(text),
            "chars": (text or {}).get("chars"),
            "source": (text or {}).get("source"),
            "cached_at": (text or {}).get("cached_at"),
        },
        "summary": {
            "cached": bool(summary),
            "model": (summary or {}).get("model"),
            "cached_at": (summary or {}).get("cached_at"),
            "requirements": len((summary or {}).get("requirements") or []) if summary else 0,
        },
        "fit": {
            "cached": bool(fit),
            "overall_fit": (fit or {}).get("overall_fit"),
            "recommendation": (fit or {}).get("recommendation"),
            "model": (fit or {}).get("model"),
            "scope": {"company_id": cid, "user_id": uid},
        },
    }


@router.get("/{topic_id}/text")
async def topic_text(topic_id: str, force: bool = Query(False)):
    try:
        return await _ensure_text(topic_id, force=force)
    except HTTPException:
        raise
    except httpx.HTTPError as e:
        raise HTTPException(status_code=502, detail=f"DSIP download failed: {e}") from e


@router.get("/{topic_id}/agents")
async def topic_agents(topic_id: str):
    """Published global agent outputs for a topic (objectives + program office).

    Returns the currently published version of each, or null if Scout has not
    generated/published it yet. Generation + review happens in the MASTER UI."""
    v = get_vault()
    out: dict[str, Any] = {}
    for name in _GLOBAL_AGENTS:
        out[name] = v.read_json(v.agent_response_key(topic_id, name))
    return {"topic_id": topic_id, "agents": out}


@router.post("/{topic_id}/summary")
async def topic_summary(topic_id: str, force: bool = Query(False)):
    # Run through the job registry so a second request for the same topic
    # attaches to the in-flight run instead of starting a duplicate Ollama call,
    # and the shared "summary" bar can reconnect across tabs/navigation.
    job = jobs.start(
        "summary", topic_id, "shared",
        lambda: _ensure_summary(topic_id, force=force),
        identity=current_identity(),
    )
    await job.task
    if job.state == "error":
        raise HTTPException(status_code=502, detail=job.error or "Summary failed")
    return job.result


@router.post("/{topic_id}/fit")
async def topic_fit(topic_id: str, force: bool = Query(False)):
    # Access check happens up-front (fast, proper 401/403); the heavy work runs
    # as a tracked, deduped background task that survives the client leaving.
    _require_fit_access(topic_id)
    job = jobs.start(
        "fit", topic_id, _fit_owner(topic_id),
        lambda: _fit(topic_id, force=force),
        identity=current_identity(),
    )
    await job.task
    if job.state == "error":
        raise HTTPException(status_code=502, detail=job.error or "Fit scoring failed")
    return job.result


@router.get("/{topic_id}/fit/status")
async def topic_fit_job_status(topic_id: str):
    """Progress of this caller's in-flight (or just-finished) fit for the topic.

    Lets the UI render a reconnectable progress bar: because the job lives on the
    server, a reload or a brand-new tab picks the same job back up. Returns the
    cached result inline once the job is done so the client can render without a
    second round-trip."""
    cid, uid = _require_fit_access(topic_id)
    job = jobs.get("fit", topic_id, f"{cid}:{uid}")
    if job is not None:
        out = job.public()
        out["result"] = _read_fit(topic_id, cid, uid) if job.state == "done" else None
        return out
    cached = _read_fit(topic_id, cid, uid)
    if cached:
        return {"state": "done", "stage": "done", "pct": 100, "result": cached}
    return {"state": "idle", "stage": "idle", "pct": 0, "result": None}


@router.get("/{topic_id}/summary/status")
async def topic_summary_job_status(topic_id: str):
    """Progress of the shared summary/OCR build for this topic (see fit/status)."""
    job = jobs.get("summary", topic_id, "shared")
    if job is not None:
        out = job.public()
        out["result"] = _read_shared(topic_id, "summary") if job.state == "done" else None
        return out
    cached = _read_shared(topic_id, "summary")
    if cached:
        return {"state": "done", "stage": "done", "pct": 100, "result": cached}
    return {"state": "idle", "stage": "idle", "pct": 0, "result": None}


@router.get("/{topic_id}/fit")
async def topic_fit_cached(topic_id: str):
    """Return the caller's cached fit for this topic without re-scoring.

    Identity comes from the validated JWT (dev falls back to the default
    company + a shared user), so a user only ever sees their own fit. Returns
    null when nothing has been scored yet for this identity."""
    company_id, user_id = _require_fit_access(topic_id)
    return _read_fit(topic_id, company_id, user_id)


@router.get("/mine/fits")
async def fit_status(ids: str = Query("")):
    """Which of the given topic ids already have a cached fit for the caller.

    Lets the inbox mark topics you've already scored without any model calls.
    Returns {"scored": [topic_id, ...]} scoped to the caller's identity.
    (Two-segment path avoids colliding with GET /api/topics/{topic_id}.)"""
    from . import _ident_key

    cid, uid = _ident_key()
    ident = current_identity()
    want = [t.strip() for t in ids.split(",") if t.strip()][:200]
    vault = get_vault()
    scored: list[str] = []
    for tid in want:
        if not settings.auth_disabled and ident is not None and not vault.can_read_sbir(ident, tid):
            continue
        if vault.exists(vault.intel_fit_key(tid, cid, uid)):
            scored.append(tid)
    return {"scored": scored}
