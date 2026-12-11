"""The SCOUT agent council.

Each company's products (companies/{cid}/products.json) become product voices:
does this SBIR map to what that product actually does. The fixed voices
Collier, Hewer, and Flint stay people. A chair synthesizes a GO / NO-GO plus
the business case.

Submodules:
  - personas       : the fixed voices (Collier / Hewer / Flint) + JSON schemas
  - company_agents : per-company product voices + topic-relevance selection
  - prompts        : product / chair / brief prompt builders + CHAT_ADDENDUM
  - global_agents  : solicitation-intrinsic agents (objectives, program_office)
  - normalize      : clamp/dedupe/coerce model output
  - council        : structured JSON runs (analyze / brief / team)
  - chat           : the working prose conversation
  - _common        : summarize_topic, _agent_prompt, _safe_json
"""
from __future__ import annotations

# Re-exported so existing `agents.ollama_client.resolve_model()` keeps working.
from .. import ollama_client
from ._common import _agent_prompt, _safe_json, summarize_topic
from .chat import _clip_history, chat_with_agent, opening_message
from .company_agents import (
    DEFAULT_TOP_K,
    find_product,
    load_products,
    products_sha,
    run_product_agent,
    select_products,
)
from .council import (
    UnknownAgent,
    analyze_topic,
    bid_brief,
    extract_heavy_lift,
    extract_score_and_rec,
    recommend_team,
    run_single_agent,
)
from .global_agents import GLOBAL_AGENTS, run_global_agent
from .normalize import (
    _clamp_trl,
    _dedup_ci,
    _flint_score,
    _normalize_brief,
    _normalize_flint,
    _str_list,
)
from .personas import (
    AGENT_JSON_SCHEMAS,
    AGENTS,
    FIXED_AGENTS,
    canonical_agent,
)
from .prompts import CHAT_ADDENDUM, brief_system, council_system, product_agent_system

__all__ = [
    "ollama_client",
    # personas
    "AGENTS",
    "AGENT_JSON_SCHEMAS",
    "FIXED_AGENTS",
    "canonical_agent",
    # company product voices
    "DEFAULT_TOP_K",
    "find_product",
    "load_products",
    "products_sha",
    "run_product_agent",
    "select_products",
    "agent_names",
    "agent_role",
    # prompts
    "council_system",
    "brief_system",
    "product_agent_system",
    "CHAT_ADDENDUM",
    # common helpers
    "summarize_topic",
    "_agent_prompt",
    "_safe_json",
    # global agents
    "GLOBAL_AGENTS",
    "run_global_agent",
    # normalize
    "_normalize_brief",
    "_normalize_flint",
    "_clamp_trl",
    "_flint_score",
    "_str_list",
    "_dedup_ci",
    # council orchestration
    "UnknownAgent",
    "run_single_agent",
    "analyze_topic",
    "bid_brief",
    "recommend_team",
    "extract_score_and_rec",
    "extract_heavy_lift",
    # chat
    "opening_message",
    "chat_with_agent",
    "_clip_history",
]


def agent_names(company_id: str | None) -> list[str]:
    """Every voice this company can talk to: its products, then the fixed voices."""
    return [p["name"] for p in load_products(company_id, include_disabled=True)] + list(FIXED_AGENTS)


def agent_role(name: str, company_id: str | None) -> str | None:
    """Display role for a voice, or None when the company has no such voice."""
    name = canonical_agent(name)
    if name in AGENTS:
        return AGENTS[name]["role"]
    p = find_product(load_products(company_id, include_disabled=True), name)
    if p is None:
        return None
    return p.get("summary") or f"{p['name']} the product"
