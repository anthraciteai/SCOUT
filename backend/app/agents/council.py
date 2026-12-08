"""Orchestration of the structured JSON council runs (analyze / brief / team)."""
from __future__ import annotations

import json
from typing import Any, Optional

from .. import ollama_client
from ._common import _agent_prompt, summarize_topic
from .normalize import _normalize_brief, _normalize_flint
from .personas import AGENTS, AGENT_JSON_SCHEMAS, PRODUCT_LENS, canonical_agent
from .prompts import BRIEF_SYSTEM, COUNCIL_SYSTEM


async def run_single_agent(
    name: str,
    topic_text: str,
    resume_text: str,
    extra: str = "",
    *,
    model: Optional[str] = None,
) -> dict[str, Any]:
    name = canonical_agent(name)
    spec = AGENTS[name]
    try:
        temperature = float(spec.get("temperature") or 0.3)
    except (TypeError, ValueError):
        temperature = 0.3
    lens = PRODUCT_LENS.get(name, "")
    extra = f"{extra}\n\n{lens}".strip() if lens else extra
    result = await ollama_client.chat_json(
        spec["system"],
        _agent_prompt(topic_text, resume_text, extra),
        temperature=temperature,
        model=model,
        json_schema=AGENT_JSON_SCHEMAS.get(name),
    )
    if name == "Flint":
        result = _normalize_flint(result)
    result["_role"] = spec["role"]
    return result


async def analyze_topic(topic: dict[str, Any], resume_text: str) -> dict[str, Any]:
    """Run the full council on a single topic. Returns {agents, council, model}."""
    model = await ollama_client.resolve_model()
    topic_text = summarize_topic(topic)

    # A single Ollama instance serves one request at a time, so running the
    # agents concurrently just queues them (and can trip per-request timeouts on
    # slow CPU inference). Run them sequentially - same wall-clock, no queueing.
    canari = await run_single_agent("Canari", topic_text, resume_text)
    vein = await run_single_agent("Vein", topic_text, resume_text)
    davy = await run_single_agent("Davy", topic_text, resume_text)
    anthracite = await run_single_agent("Anthracite", topic_text, resume_text)
    collier = await run_single_agent("Collier", topic_text, resume_text)

    hewer_notes = (
        "\n\nTECHNICAL NOTES (from Vein):\n" + json.dumps(vein)[:2000]
    )
    hewer = await run_single_agent("Hewer", topic_text, resume_text, extra=hewer_notes)

    flint_notes = (
        "\n\nTECHNICAL NOTES (from Vein):\n" + json.dumps(vein)[:1500]
        + "\n\nLIFT NOTES (from Hewer):\n" + json.dumps(hewer)[:1500]
    )
    flint = await run_single_agent("Flint", topic_text, resume_text, extra=flint_notes)

    agents = {
        "Canari": canari,
        "Vein": vein,
        "Anthracite": anthracite,
        "Collier": collier,
        "Hewer": hewer,
        "Flint": flint,
        "Davy": davy,
    }

    council_prompt = (
        _agent_prompt(topic_text, resume_text)
        + "\n\nAGENT ASSESSMENTS:\n"
        + json.dumps(agents)[:6000]
    )
    council = await ollama_client.chat_json(
        COUNCIL_SYSTEM, council_prompt, temperature=0.2
    )

    return {"agents": agents, "council": council, "model": model}


async def bid_brief(topic: dict[str, Any], resume_text: str) -> dict[str, Any]:
    """One-shot decision brief: which product to bid, why, the work, and TRL.

    Runs the three product voices + Hewer (lift), then a single chair synthesis.
    Reports coarse progress via the job registry so the UI bar can track it.
    Returns {brief, products, hewer, model}."""
    from .. import jobs  # local import avoids an import cycle

    model = await ollama_client.resolve_model()
    topic_text = summarize_topic(topic)

    jobs.progress("Canari — does the health product map?", 14)
    canari = await run_single_agent("Canari", topic_text, resume_text)
    jobs.progress("Vein — does the C2/COP product fit?", 30)
    vein = await run_single_agent("Vein", topic_text, resume_text)
    jobs.progress("Davy — does voice-C2 meet the objective?", 46)
    davy = await run_single_agent("Davy", topic_text, resume_text)

    jobs.progress("Hewer — lift & adaptation to deliver…", 62)
    hewer = await run_single_agent(
        "Hewer", topic_text, resume_text,
        extra="\n\nTECHNICAL NOTES (from Vein):\n" + json.dumps(vein)[:1500],
    )

    products = {"Canari": canari, "Vein": vein, "Davy": davy}
    jobs.progress("Picking the best bid + scoring TRL…", 86)
    brief_prompt = (
        _agent_prompt(topic_text, resume_text)
        + "\n\nPER-PRODUCT ASSESSMENTS:\n"
        + json.dumps(products)[:5000]
        + "\n\nHEWER LIFT / ADAPTATION NOTES:\n"
        + json.dumps(hewer)[:2000]
    )
    out = await ollama_client.chat_json(BRIEF_SYSTEM, brief_prompt, temperature=0.2)
    brief = _normalize_brief(out, products)
    return {"brief": brief, "products": products, "hewer": hewer, "model": model}


async def recommend_team(
    topic: Optional[dict[str, Any]],
    resume_text: str,
    proposal_text: str = "",
) -> dict[str, Any]:
    """Run just Collier to recommend who to add - for a topic and/or a proposal draft."""
    topic_text = summarize_topic(topic) if topic else "(No specific topic provided.)"
    extra = ""
    if proposal_text.strip():
        extra = (
            "\n\nCURRENT PROPOSAL DRAFT (find gaps relative to what this draft promises):\n"
            + proposal_text[:6000]
        )
    return await run_single_agent("Collier", topic_text, resume_text, extra=extra)


def extract_score_and_rec(council: dict[str, Any]) -> tuple[Optional[float], Optional[str]]:
    score = council.get("fit_score")
    try:
        score = float(score) if score is not None else None
    except (TypeError, ValueError):
        score = None
    rec = council.get("recommendation")
    return score, rec


def extract_heavy_lift(agents: dict[str, Any]) -> Optional[float]:
    hewer = agents.get("Hewer") or {}
    val = hewer.get("heavy_lift")
    try:
        return float(val) if val is not None else None
    except (TypeError, ValueError):
        return None
