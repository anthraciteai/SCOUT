"""The SCOUT agent council.

Canari, Vein, and Davy speak for those products: does this SBIR map to what
that product actually does. Other voices (Anthracite, Collier, Hewer, Flint)
stay people. Council synthesizes a GO / NO-GO.

Split from a single agents.py; the public surface is unchanged and re-exported
here. Submodules:
  - personas      : AGENTS / AGENT_JSON_SCHEMAS / PRODUCT_LENS (persona data)
  - prompts       : COUNCIL_SYSTEM / BRIEF_SYSTEM / CHAT_ADDENDUM
  - global_agents : solicitation-intrinsic agents (objectives, program_office)
  - normalize     : clamp/dedupe/coerce model output
  - council       : structured JSON runs (analyze / brief / team)
  - chat          : the working prose conversation
  - _common       : summarize_topic, _agent_prompt, _safe_json
"""
from __future__ import annotations

# Re-exported so existing `agents.ollama_client.resolve_model()` keeps working.
from .. import ollama_client
from ._common import _agent_prompt, _safe_json, summarize_topic
from .chat import _clip_history, chat_with_agent, opening_message
from .council import (
    analyze_topic,
    bid_brief,
    extract_heavy_lift,
    extract_score_and_rec,
    recommend_team,
    run_single_agent,
)
from .global_agents import GLOBAL_AGENTS, run_global_agent
from .normalize import (
    _BRIEF_PRODUCTS,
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
    PRODUCT_LENS,
    canonical_agent,
)
from .prompts import BRIEF_SYSTEM, CHAT_ADDENDUM, COUNCIL_SYSTEM

__all__ = [
    "ollama_client",
    # personas
    "AGENTS",
    "AGENT_JSON_SCHEMAS",
    "PRODUCT_LENS",
    "canonical_agent",
    # prompts
    "COUNCIL_SYSTEM",
    "BRIEF_SYSTEM",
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
    "_BRIEF_PRODUCTS",
    # council orchestration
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
