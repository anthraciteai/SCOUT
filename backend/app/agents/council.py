"""Orchestration of the structured JSON council runs (analyze / brief / team).

A council = the company's best-matching product voices (from products.json)
+ the fixed voices Collier, Hewer, Flint + one chair synthesis.
"""
from __future__ import annotations

import json
from typing import Any, Optional

from .. import ollama_client
from ._common import _agent_prompt, summarize_topic
from .company_agents import (
    DEFAULT_TOP_K,
    UnknownAgent,
    find_product,
    load_products,
    products_sha,
    run_product_agent,
    select_products,
)
from .normalize import _normalize_brief, _normalize_flint
from .personas import AGENT_JSON_SCHEMAS, AGENTS, canonical_agent
from .prompts import brief_system, council_system


async def run_single_agent(
    name: str,
    topic_text: str,
    resume_text: str,
    extra: str = "",
    *,
    model: Optional[str] = None,
    company_id: Optional[str] = None,
) -> dict[str, Any]:
    """Run one voice: a fixed agent (Collier/Hewer/Flint) or a company product."""
    name = canonical_agent(name)
    spec = AGENTS.get(name)
    if spec is None:
        product = find_product(load_products(company_id, include_disabled=True), name)
        if product is None:
            raise UnknownAgent(name)
        return await run_product_agent(product, topic_text, resume_text, extra, model=model)
    try:
        temperature = float(spec.get("temperature") or 0.3)
    except (TypeError, ValueError):
        temperature = 0.3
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
    result["_kind"] = "team"
    return result


def _product_notes(products: dict[str, Any], limit: int) -> str:
    if not products:
        return "(no company product matched this topic)"
    per = max(400, limit // len(products))
    return "\n".join(f"[{name}] {json.dumps(res)[:per]}" for name, res in products.items())


async def _run_products(
    picked: list[dict], topic_text: str, resume_text: str, progress=None, lo: int = 10, hi: int = 50
) -> dict[str, Any]:
    out: dict[str, Any] = {}
    step = (hi - lo) / max(1, len(picked))
    for i, p in enumerate(picked):
        if progress:
            progress(f"{p['name']} — does this product map?", int(lo + i * step))
        out[p["name"]] = await run_product_agent(p, topic_text, resume_text)
    return out


async def analyze_topic(
    topic: dict[str, Any],
    resume_text: str,
    *,
    company_id: Optional[str] = None,
    include: Optional[list[str]] = None,
    topic_vec: Optional[list[float]] = None,
    k: int = DEFAULT_TOP_K,
) -> dict[str, Any]:
    """Run the full council on a single topic. Returns {agents, council, model, ...}."""
    model = await ollama_client.resolve_model()
    topic_text = summarize_topic(topic)
    picked, scores = await select_products(company_id, topic_text, topic_vec=topic_vec, k=k, include=include)

    # A single Ollama instance serves one request at a time, so running the
    # agents concurrently just queues them (and can trip per-request timeouts on
    # slow CPU inference). Run them sequentially - same wall-clock, no queueing.
    products = await _run_products(picked, topic_text, resume_text)
    collier = await run_single_agent("Collier", topic_text, resume_text)
    hewer = await run_single_agent(
        "Hewer", topic_text, resume_text,
        extra="\n\nPRODUCT NOTES (from the company's product voices):\n" + _product_notes(products, 2000),
    )
    flint = await run_single_agent(
        "Flint", topic_text, resume_text,
        extra=(
            "\n\nPRODUCT NOTES:\n" + _product_notes(products, 1500)
            + "\n\nLIFT NOTES (from Hewer):\n" + json.dumps(hewer)[:1500]
        ),
    )

    agents = {**products, "Collier": collier, "Hewer": hewer, "Flint": flint}
    council_prompt = (
        _agent_prompt(topic_text, resume_text)
        + "\n\nAGENT ASSESSMENTS:\n"
        + json.dumps(agents)[:6000]
    )
    council = await ollama_client.chat_json(council_system(picked), council_prompt, temperature=0.2)

    return {
        "agents": agents,
        "council": council,
        "model": model,
        "products_used": [p["name"] for p in picked],
        "product_scores": scores,
        "products_sha": products_sha(picked),
    }


async def bid_brief(
    topic: dict[str, Any],
    resume_text: str,
    *,
    company_id: Optional[str] = None,
    include: Optional[list[str]] = None,
    topic_vec: Optional[list[float]] = None,
    k: int = DEFAULT_TOP_K,
) -> dict[str, Any]:
    """One-shot decision brief: which product to bid, why, the work, and TRL.

    Runs the best-matching product voices + Hewer (lift), then a single chair
    synthesis. Reports coarse progress via the job registry so the UI bar can
    track it. Returns {brief, products, hewer, model, ...}."""
    from .. import jobs  # local import avoids an import cycle

    model = await ollama_client.resolve_model()
    topic_text = summarize_topic(topic)
    jobs.progress("Picking which of your products to weigh…", 6)
    picked, scores = await select_products(company_id, topic_text, topic_vec=topic_vec, k=k, include=include)
    if not picked:
        return {
            "brief": {
                "recommended_product": "none",
                "recommendation": "NO-GO",
                "why": "No products on file. Add your products on the Company page so Scout can weigh them.",
                "completion_odds": {},
            },
            "products": {},
            "hewer": {},
            "model": model,
            "products_used": [],
            "product_scores": {},
            "products_sha": products_sha([]),
        }

    products = await _run_products(picked, topic_text, resume_text, progress=jobs.progress, lo=12, hi=58)

    jobs.progress("Hewer — lift & adaptation to deliver…", 62)
    hewer = await run_single_agent(
        "Hewer", topic_text, resume_text,
        extra="\n\nPRODUCT NOTES:\n" + _product_notes(products, 1500),
    )

    jobs.progress("Picking the best bid + scoring TRL…", 86)
    brief_prompt = (
        _agent_prompt(topic_text, resume_text)
        + "\n\nPER-PRODUCT ASSESSMENTS:\n"
        + json.dumps(products)[:5000]
        + "\n\nHEWER LIFT / ADAPTATION NOTES:\n"
        + json.dumps(hewer)[:2000]
    )
    out = await ollama_client.chat_json(brief_system(picked), brief_prompt, temperature=0.2)
    brief = _normalize_brief(out, products)
    return {
        "brief": brief,
        "products": products,
        "hewer": hewer,
        "model": model,
        "products_used": [p["name"] for p in picked],
        "product_scores": scores,
        "products_sha": products_sha(picked),
    }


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
