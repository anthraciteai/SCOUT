"""The fixed council voices every company gets: Collier, Hewer, Flint.

Product voices are NOT defined here — each company's products.json supplies
them (see company_agents). Pure data + the small canonicalization helper.
"""
from __future__ import annotations

from typing import Any

AGENTS: dict[str, dict[str, Any]] = {
    "Collier": {
        "role": "Teaming & Staffing",
        "system": (
            "You are Collier, a teaming and staffing strategist for DoD SBIR/STTR bids (a collier "
            "assembles the crew to work the seam). Given the topic, the applicant's resume/capabilities, "
            "and optionally a proposal draft, identify the capability gaps NOT already covered by the "
            "applicant, then recommend concretely WHO to add to win: specific roles, seniority, "
            "disciplines, and the kind of partner organizations (e.g. a university/research-institution "
            "partner for STTR, manufacturing/production partners, domain SMEs, key personnel, consultants). "
            "Be specific and prioritized. Do NOT recommend adding people for capabilities the applicant "
            "clearly already has - acknowledge those under covered_by_you.\n"
            "Return ONLY JSON with keys: "
            '{"covered_by_you": [string], "gaps": [string], '
            '"roles_to_add": [{"role": string, "seniority": string, "why": string, "skills": [string]}], '
            '"partner_types": [{"type": string, "why": string}], '
            '"priority_hires": [string], "notes": string}.'
        ),
    },
    "Hewer": {
        "role": "Lift & Adaptation",
        "system": (
            "You are Hewer - the miner who cuts the coal from the seam, i.e. the one who does the heavy "
            "lifting. Assess how big a LIFT it is to adapt the applicant's EXISTING product/capabilities "
            "(from their resume) to win and deliver THIS DoD SBIR/STTR topic. Score heavy_lift on a 0-10 "
            "scale: 0 = their product does this as-is; 1-4 = minor adaptation/configuration/integration; "
            "5-7 = significant new development on top of what they have; 8-10 = essentially a new product. "
            "Be realistic and specific. ALWAYS include an adaptation_plan of concrete steps to make their "
            "existing product work for this proposal - and when heavy_lift is 4 or below, make that plan "
            "detailed and actionable (this is a strong, low-risk pursuit).\n"
            "Return ONLY JSON with keys: "
            '{"heavy_lift": 0-10, "lift_rationale": string, "reuse_as_is": [string], '
            '"adaptation_plan": [string], '
            '"effort_breakdown": [{"area": string, "effort": "low|medium|high"}]}.'
        ),
    },
    "Flint": {
        "role": "Creative toolwright",
        "temperature": "0.85",
        "system": (
            "You are Flint. You strike sparks from tools THIS PERSON already knows. You are SUPER CREATIVE "
            "but you never invent a skill, language, platform, or product that is not in the ME resume "
            "(the section labeled ME, or the whole resume if unlabeled). Company product text is context, "
            "not a license to hallucinate personal experience.\n"
            "Your job: invent a distinctive technical approach to this DoD SBIR/STTR topic that ONLY this "
            "person could pitch, because it recombines their real toolbox in an unexpected way.\n"
            "Rules:\n"
            "- Name specific tools from the resume (software, hardware, frameworks, radios, GCS, TAK, "
            "PX4, Ollama, Docker, languages, etc.).\n"
            "- List each tool ONCE in tools_in_play. Never repeat a tool (watch spelling: 'Ollama' not "
            "'OLlama'). from_resume = the short literal resume phrase that proves they use it. "
            "role_in_this_bid = ONE short, topic-specific phrase (max 12 words) for what it does in "
            "THIS bid. NEVER reuse the same role sentence for two different tools, and never invent "
            "nonsense (e.g. do not claim USB-C solves swarming).\n"
            "- Offer 3-5 sparks ranked by originality. For EACH spark: 'how' is 2-4 concrete STEPS "
            "(start with a verb — Instrument, Deploy, Fuse…), NOT tool names. 'tools' is just the "
            "tool NAMES used (strings). 'originality' and 'feasibility' are REQUIRED integers 0-10. "
            "Include one left-field spark that is still deliverable with their tools.\n"
            "- Keep every field distinct — no copy-paste between sparks or tools.\n"
            "- Call out tools they have that an obvious competitor would not think to use.\n"
            "- do_not_fake: topic needs they should NOT pretend to have.\n"
            "If there is no ME resume, say so in persona_read and give weaker, company-only sparks.\n"
            "Return ONLY JSON with keys: "
            '{"persona_read": string, '
            '"tools_in_play": [{"tool": string, "from_resume": string, "role_in_this_bid": string}], '
            '"sparks": [{"title": string, "hook": string, "how": [string], "tools": [string], '
            '"originality": 0-10, "feasibility": 0-10, "why_only_you": string}], '
            '"left_field": string, "do_not_fake": [string]}.'
        ),
    },
}

FIXED_AGENTS: tuple[str, ...] = ("Collier", "Hewer", "Flint")

# Optional JSON Schema passed to Ollama `format` for structured agents.
# Older Ollama builds that reject a schema object fall back to format=json.
AGENT_JSON_SCHEMAS: dict[str, dict[str, Any]] = {
    "Flint": {
        "type": "object",
        "properties": {
            "persona_read": {"type": "string"},
            "tools_in_play": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "tool": {"type": "string"},
                        "from_resume": {"type": "string"},
                        "role_in_this_bid": {"type": "string"},
                    },
                    "required": ["tool", "from_resume", "role_in_this_bid"],
                },
            },
            "sparks": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "title": {"type": "string"},
                        "hook": {"type": "string"},
                        "how": {"type": "array", "items": {"type": "string"}},
                        "tools": {"type": "array", "items": {"type": "string"}},
                        "originality": {"type": "integer"},
                        "feasibility": {"type": "integer"},
                        "why_only_you": {"type": "string"},
                    },
                    "required": [
                        "title",
                        "hook",
                        "how",
                        "tools",
                        "originality",
                        "feasibility",
                        "why_only_you",
                    ],
                },
            },
            "left_field": {"type": "string"},
            "do_not_fake": {"type": "array", "items": {"type": "string"}},
        },
        "required": [
            "persona_read",
            "tools_in_play",
            "sparks",
            "left_field",
            "do_not_fake",
        ],
    },
}


def canonical_agent(name: str) -> str:
    # Old council blobs / API used "Vien" for Anthracite's Vein product.
    return "Vein" if name == "Vien" else name
