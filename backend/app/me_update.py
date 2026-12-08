"""Hard-capped ME update: slot heuristics → confirm → one polish LLM call."""
from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from . import ollama_client
from .me_versions import current_meta, publish_me
from .vault import get_vault

SLOTS = ("tools", "outcome", "why")

QUESTIONS = {
    "tools": "Which tools, languages, or platforms did you actually use?",
    "outcome": "What shipped or changed (metric, deliverable, or concrete result)?",
    "why": "Why does this matter for DoD / SBIR-style work (domain or mission)?",
}

_TOOL_HINTS = re.compile(
    r"\b("
    r"python|typescript|javascript|react|node\.?js|docker|kubernetes|helm|aws|eks|ecs|"
    r"lambda|s3|postgres|postgresql|redis|android|ndk|sdk|px4|mavlink|atak|ros2?|"
    r"opencv|whisper|ollama|llm|nlp|cv|c\+\+|java|go|rust|terraform|nginx|"
    r"triton|pytorch|tensorflow|onnx|jetson|qualcomm|nvidia|nxp|fastapi|vite"
    r")\b",
    re.I,
)
_OUTCOME_HINTS = re.compile(
    r"\b("
    r"shipped|deployed|reduced|improved|built|launched|delivered|cut|increased|"
    r"%\s*|\d+\s*%|latency|throughput|production|prototype|mvp"
    r")\b",
    re.I,
)
_WHY_HINTS = re.compile(
    r"\b("
    r"dod|sbir|sttr|tactical|edge|ddil|contested|logistics|c2|ugv|uav|drone|"
    r"mission|defense|govcloud|clearance|atak|autonom"
    r")\b",
    re.I,
)

_DRAFT_SYSTEM = (
    "You polish a DoD SBIR applicant ME resume (markdown). "
    "You may ONLY use facts listed in CONFIRMED_FACTS. "
    "Never invent employers, tools, metrics, dates, clearances, or outcomes. "
    "Integrate 2-4 bullets under the right existing section (or Anthracite AI if fitting). "
    "Preserve voice and structure. Return ONLY JSON: "
    '{"draft_me": string, "change_summary": string, '
    '"used_facts": [string], "omitted_because_unverified": [string]}.'
)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def detect_slots(note: str) -> dict[str, bool]:
    text = note or ""
    return {
        "tools": bool(_TOOL_HINTS.search(text)),
        "outcome": bool(_OUTCOME_HINTS.search(text)),
        "why": bool(_WHY_HINTS.search(text)),
    }


def missing_slots(note: str) -> list[str]:
    filled = detect_slots(note)
    return [s for s in SLOTS if not filled.get(s)]


def build_facts(note: str, answers: Optional[dict[str, str]] = None) -> list[str]:
    facts: list[str] = []
    note = (note or "").strip()
    if note:
        facts.append(note)
    answers = answers or {}
    for slot in SLOTS:
        val = (answers.get(slot) or "").strip()
        if val:
            label = {"tools": "Tools", "outcome": "Outcome", "why": "Why it matters"}[slot]
            facts.append(f"{label}: {val}")
    # dedupe while preserving order
    seen: set[str] = set()
    out: list[str] = []
    for f in facts:
        key = f.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(f)
    return out


def omitted_slots(note: str, answers: Optional[dict[str, str]] = None, *, skip: bool = False) -> list[str]:
    if skip:
        return []
    answers = answers or {}
    filled = detect_slots(note)
    for slot in SLOTS:
        if (answers.get(slot) or "").strip():
            filled[slot] = True
    return [s for s in SLOTS if not filled.get(s)]


def _thread_key(uid: str, thread_id: str) -> str:
    return f"users/{uid}/resume/chat/{thread_id}.json"


def start_update(user_id: str, note: str) -> dict[str, Any]:
    note = (note or "").strip()
    if not note:
        raise ValueError("note required")
    thread_id = uuid.uuid4().hex[:12]
    missing = missing_slots(note)
    facts = build_facts(note)
    omitted = [QUESTIONS[s] for s in missing]
    thread = {
        "thread_id": thread_id,
        "user_id": user_id,
        "note": note,
        "answers": {},
        "facts": facts,
        "missing": missing,
        "status": "need_info" if missing else "confirm",
        "created_at": _now(),
        "updated_at": _now(),
        "draft_me": None,
        "change_summary": None,
        "parent_sha": current_meta(user_id).get("sha"),
    }
    get_vault().write_json(_thread_key(user_id, thread_id), thread)
    questions = [{"slot": s, "text": QUESTIONS[s]} for s in missing]
    out: dict[str, Any] = {
        "thread_id": thread_id,
        "status": thread["status"],
        "missing": missing,
        "questions": questions,
        "facts": facts,
        "warnings": [f"Missing for matching quality: {s}" for s in missing],
        "omitted_labels": omitted,
    }
    if thread["status"] == "confirm":
        out["confirm_prompt"] = (
            "Facts I will polish into ME (nothing else). "
            'Confirm: "This is exactly what I want — just polish it."'
        )
    return out


def answer_update(
    user_id: str,
    thread_id: str,
    answers: Optional[dict[str, str]] = None,
    *,
    skip_missing: bool = False,
) -> dict[str, Any]:
    v = get_vault()
    key = _thread_key(user_id, thread_id)
    thread = v.read_json(key)
    if not thread:
        raise ValueError("thread not found")
    answers = {k: (answers or {}).get(k) or "" for k in SLOTS}
    thread["answers"] = {k: v for k, v in answers.items() if str(v).strip()}
    thread["skip_missing"] = bool(skip_missing)
    facts = build_facts(thread.get("note") or "", thread["answers"])
    thread["facts"] = facts
    miss = omitted_slots(thread.get("note") or "", thread["answers"], skip=skip_missing)
    thread["missing"] = miss if not skip_missing else []
    thread["status"] = "confirm"
    thread["updated_at"] = _now()
    v.write_json(key, thread)
    warnings = []
    for s in (miss if not skip_missing else omitted_slots(thread.get("note") or "", thread["answers"])):
        warnings.append(f"Omitted — you did not provide: {s}")
    return {
        "thread_id": thread_id,
        "status": "confirm",
        "facts": facts,
        "missing": thread["missing"],
        "warnings": warnings,
        "confirm_prompt": (
            "Facts I will polish into ME (nothing else). "
            'Confirm: "This is exactly what I want — just polish it."'
        ),
    }


async def confirm_update(
    user_id: str,
    thread_id: str,
    *,
    affirmation: bool,
    facts: Optional[list[str]] = None,
) -> dict[str, Any]:
    if not affirmation:
        raise ValueError("Confirm polish-only before drafting (affirmation required).")
    v = get_vault()
    key = _thread_key(user_id, thread_id)
    thread = v.read_json(key)
    if not thread:
        raise ValueError("thread not found")
    if thread.get("status") in ("accepted", "rejected"):
        raise ValueError(f"thread already {thread.get('status')}")
    if facts is not None:
        cleaned = [str(f).strip() for f in facts if str(f).strip()]
        if cleaned:
            thread["facts"] = cleaned
    facts_list = list(thread.get("facts") or [])
    if not facts_list:
        raise ValueError("No facts to polish")
    # Hard cap: at most one draft LLM call per thread.
    if thread.get("status") == "draft" and (thread.get("draft_me") or "").strip():
        return {
            "thread_id": thread_id,
            "status": "draft",
            "draft_me": thread["draft_me"],
            "change_summary": thread.get("change_summary") or "",
            "used_facts": thread.get("used_facts") or facts_list,
            "omitted_because_unverified": thread.get("omitted_because_unverified") or [],
            "facts": facts_list,
        }
    me = v.read_text(f"users/{user_id}/me.md")
    prompt = (
        "CURRENT_ME:\n"
        + (me or "(empty)")[:8000]
        + "\n\nCONFIRMED_FACTS (only these):\n- "
        + "\n- ".join(facts_list)
        + "\n\nReturn the JSON object described."
    )
    data = await ollama_client.chat_json(
        _DRAFT_SYSTEM,
        prompt,
        temperature=0.2,
        num_predict=1200,
    )
    draft = ""
    if isinstance(data, dict):
        draft = str(data.get("draft_me") or "").strip()
    if not draft or data.get("raw"):
        raise ValueError("Model did not return a usable draft_me. Try again or edit facts.")
    thread["draft_me"] = draft
    thread["change_summary"] = str((data or {}).get("change_summary") or "")[:500]
    thread["used_facts"] = list((data or {}).get("used_facts") or facts_list)
    thread["omitted_because_unverified"] = list((data or {}).get("omitted_because_unverified") or [])
    thread["status"] = "draft"
    thread["updated_at"] = _now()
    v.write_json(key, thread)
    return {
        "thread_id": thread_id,
        "status": "draft",
        "draft_me": draft,
        "change_summary": thread["change_summary"],
        "used_facts": thread["used_facts"],
        "omitted_because_unverified": thread["omitted_because_unverified"],
        "facts": facts_list,
    }


def accept_update(
    user_id: str,
    thread_id: str,
    *,
    company_id: Optional[str] = None,
    session=None,
) -> dict[str, Any]:
    v = get_vault()
    key = _thread_key(user_id, thread_id)
    thread = v.read_json(key)
    if not thread:
        raise ValueError("thread not found")
    draft = (thread.get("draft_me") or "").strip()
    if not draft:
        raise ValueError("No draft to accept")
    parent = thread.get("parent_sha") or current_meta(user_id).get("sha")
    published = publish_me(
        user_id,
        draft,
        source="chat",
        parent_sha=parent,
        note=thread.get("change_summary") or "ME update chat",
        company_id=company_id,
        session=session,
        vault=v,
    )
    thread["status"] = "accepted"
    thread["accepted_sha"] = published["sha"]
    thread["updated_at"] = _now()
    v.write_json(key, thread)
    return {**published, "thread_id": thread_id, "status": "accepted"}


def reject_update(user_id: str, thread_id: str) -> dict[str, Any]:
    v = get_vault()
    key = _thread_key(user_id, thread_id)
    thread = v.read_json(key)
    if not thread:
        raise ValueError("thread not found")
    thread["status"] = "rejected"
    thread["draft_me"] = None
    thread["updated_at"] = _now()
    v.write_json(key, thread)
    return {"thread_id": thread_id, "status": "rejected"}
