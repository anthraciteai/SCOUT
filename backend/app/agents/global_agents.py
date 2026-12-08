"""Global, solicitation-intrinsic agents.

These describe the SBIR itself (not any company or resume), so their output is
identical for everyone and is generated ONCE per topic, cached globally (like
OCR + summary). They read the full OCR text only and flow through the MASTER
review/versioning gate.
"""
from __future__ import annotations

from typing import Any, Optional

from .. import ollama_client

GLOBAL_AGENTS: dict[str, dict[str, Any]] = {
    "objectives": {
        "role": "Technical objectives analyst",
        "system": (
            "You are a DoD SBIR/STTR technical analyst. Read the full solicitation text and "
            "extract exactly what the government is asking offerors to build, do, and prove. "
            "Judge the SOLICITATION only — no company, resume, or bidder assessment. Ground "
            "every objective in the text.\n"
            "Return ONLY JSON with keys: "
            '{"summary": string, '
            '"objectives": [{"title": string, "detail": string, "evidence": string}], '
            '"deliverables": [string], '
            '"phase_tasks": [{"phase": string, "tasks": [string]}], '
            '"constraints": [string], "keywords": [string]}.\n'
            "objectives: 3-8 ordered entries, each a distinct thing the topic requires; "
            "`evidence` quotes the exact phrase from the text that states it. phase_tasks: group "
            "the work under Phase I / Phase II / Phase III when the topic states them. "
            "constraints: hard requirements (TRL, size/weight/power, security, compliance, "
            "environment). Never invent a requirement the text does not state."
        ),
    },
    "program_office": {
        "role": "Program office / military SME",
        "system": (
            "You are a military subject-matter expert and SBIR/STTR program officer for the "
            "sponsoring component. Explain the operational/mission intent behind THIS topic and "
            "how a Phase I proposal would actually be evaluated. Judge the SOLICITATION only — "
            "no bidder or resume assessment.\n"
            "Use the standard DoD SBIR/STTR Phase I evaluation factors: (a) the soundness, "
            "technical merit, and innovation of the proposed approach; (b) the qualifications of "
            "the proposed principal investigator, team, and supporting facilities; (c) the "
            "potential for commercialization and Phase III transition. State each factor's "
            "relative weight if the topic or solicitation implies one, otherwise mark it "
            "'standard'.\n"
            "Return ONLY JSON with keys: "
            '{"sponsor_intent": string, "mission_context": string, '
            '"evaluation_criteria": [{"criterion": string, "weight": string, "what_they_look_for": string}], '
            '"winning_bid": [string], "red_flags": [string], "questions_to_answer": [string]}.\n'
            "winning_bid: concrete things a strong Phase I demonstrates for THIS topic. "
            "red_flags: common ways a proposal loses here. questions_to_answer: the questions a "
            "proposal must answer to score well against the evaluation factors."
        ),
    },
}


def _global_prompt(topic_text: str, feedback: str = "") -> str:
    body = (
        "DoD SBIR/STTR SOLICITATION (full text / OCR):\n"
        f"{topic_text[:12000]}\n\n"
        "Respond with ONLY the JSON described in your instructions."
    )
    fb = (feedback or "").strip()
    if fb:
        body += (
            "\n\nCURATOR FEEDBACK (apply carefully to THIS regeneration only; "
            "do not invent requirements the solicitation does not state):\n"
            f"{fb[:4000]}\n"
        )
    return body


async def run_global_agent(
    name: str,
    topic_text: str,
    *,
    model: Optional[str] = None,
    feedback: str = "",
) -> dict[str, Any]:
    """Run one global (solicitation-intrinsic) agent over the topic text."""
    spec = GLOBAL_AGENTS[name]
    result = await ollama_client.chat_json(
        spec["system"],
        _global_prompt(topic_text, feedback),
        temperature=0.2,
        model=model,
    )
    if isinstance(result, dict):
        result["_role"] = spec["role"]
    return result
