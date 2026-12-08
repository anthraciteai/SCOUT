"""Writer talk-through huddle — challenge pitch, leverage roster, conditional Flint gaps."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Optional

HUDDLE_SYSTEM = """You are a sharp SBIR teammate in a short talk-through huddle.
The writer is describing THEIR plan for a DoW SBIR/STTR Phase I bid. You coach — you do not author the proposal for them.

Hard rules:
1. Do NOT open with praise or unconditional agreement. Talk through their idea, then push.
2. Mirror their plan in one short paragraph (SBIR terms, CSO or BAA tone as given).
3. Challenge weak or obscure stack choices. When a more industry-known platform/approach would strengthen evaluator credibility, say so and justify why.
4. Leverage ONLY people in ROSTER (or ME). Quote their skills. Never invent names, skills, clearances, or past performance. If nobody fits, say no_roster_match and what skill to hire/add.
5. Flint/fit GAPS: emphasize ONLY gaps the writer's pitch does NOT address enough. If the pitch already covers a gap, list it under covered_gaps — do not nag.
6. For every unaddressed gap, demand fill_how thinking and ask "what's your plan?" Prefer Talk-to a roster person as the default fill.
7. Ask at most 3 questions total, all about filling gaps or whether they will take the suggested person/stack.
8. Do not dump Volume 2 prose. Do not invent Component page limits or dollar caps.
9. Respect solicitation_type tone: CSO = end-user/capability/fielding/commercial solutions; BAA = scientific/technical experimentation and merit.

Return ONLY JSON with keys:
{
  "mirror": string,
  "challenges": [{"current_choice": string, "concern": string, "suggested_alternative": string, "why_stronger_for_sbir": string}],
  "leverage": [{"person": string, "user_id": string, "skills_evidence": string, "suggested_role": string, "ask_them_about": string, "replaces_or_augments": string}],
  "unaddressed_gaps": [{"gap": string, "why_still_open": string, "fill_how_prompt": string, "vol2_section": string, "bid_risk": string}],
  "covered_gaps": [{"gap": string, "how_pitch_covers": string}],
  "ask_writer": [string],
  "hard_warn": string
}
hard_warn: one sentence warning if they would claim Key Personnel for an unfilled gap; else "".
"""


def _docs_dir() -> Path:
    return Path(__file__).resolve().parents[2] / "docs" / "solicitation"


def load_solicitation_blurb(solicitation_type: str) -> str:
    kind = (solicitation_type or "CSO").strip().upper()
    name = "cso-2027-rules.yaml" if kind == "CSO" else "baa-2027-rules.yaml"
    path = _docs_dir() / name
    if path.is_file():
        return path.read_text(encoding="utf-8")[:4000]
    if kind == "CSO":
        return "solicitation_type: CSO — commercial solutions / end-user capability framing."
    return "solicitation_type: BAA — research / scientific merit framing."


def _flint_gaps(flint: Any) -> list[str]:
    gaps: list[str] = []
    if not isinstance(flint, dict):
        return gaps
    for key in ("gaps", "do_not_fake"):
        raw = flint.get(key) or []
        if isinstance(raw, list):
            for g in raw:
                if isinstance(g, str) and g.strip():
                    gaps.append(g.strip())
                elif isinstance(g, dict):
                    text = g.get("gap") or g.get("need") or g.get("text") or ""
                    if text:
                        gaps.append(str(text).strip())
    # requirement holes from fit-style flint/fit payloads
    reqs = flint.get("requirements") or []
    if isinstance(reqs, list):
        for r in reqs:
            if not isinstance(r, dict):
                continue
            status = str(r.get("status") or "").lower()
            if status in ("gap", "partial", "missing"):
                need = r.get("need") or r.get("requirement") or ""
                if need:
                    gaps.append(f"[{status}] {need}")
    # de-dupe preserve order
    seen: set[str] = set()
    out: list[str] = []
    for g in gaps:
        if g not in seen:
            seen.add(g)
            out.append(g)
    return out[:12]


def build_huddle_prompt(
    *,
    solicitation_type: str,
    topic_ctx: str,
    pitch: str,
    me_text: str,
    roster: list[dict[str, Any]],
    flint: Optional[dict[str, Any]],
    fit_gaps: Optional[list[str]] = None,
    prior_ask: Optional[str] = None,
    writer_reply: Optional[str] = None,
) -> str:
    gaps = _flint_gaps(flint)
    if fit_gaps:
        for g in fit_gaps:
            if g and g not in gaps:
                gaps.append(g)
    roster_slim = []
    for r in roster or []:
        roster_slim.append(
            {
                "user_id": r.get("user_id"),
                "display_name": r.get("display_name") or r.get("user_id"),
                "skills": r.get("skills") or [],
            }
        )
    parts = [
        f"solicitation_type: {(solicitation_type or 'CSO').upper()}",
        "SOLICITATION RULES:\n" + load_solicitation_blurb(solicitation_type),
        topic_ctx or "TARGET TOPIC: (none provided)",
        "ME (writer resume / capabilities):\n" + (me_text or "(empty)")[:8000],
        "ROSTER (only people you may name):\n" + json.dumps(roster_slim, indent=2)[:6000],
        "FLINT_OR_FIT_GAPS (call out only if pitch leaves them open):\n"
        + json.dumps(gaps, indent=2),
        "WRITER PITCH (talk-through):\n" + (pitch or "")[:8000],
    ]
    if writer_reply:
        parts.append(
            "PRIOR HUDDLE ASKED / CONTEXT:\n"
            + (prior_ask or "")[:2000]
            + "\n\nWRITER FOLLOW-UP REPLY:\n"
            + writer_reply[:6000]
            + "\n\nUpdate the JSON board. Re-check which gaps are still open given their reply."
        )
    else:
        parts.append(
            "Respond to this first pitch. Mirror, challenge, leverage roster, "
            "unaddressed gaps only, then ask what's your plan."
        )
    return "\n\n".join(parts)


def normalize_huddle_result(data: dict[str, Any], roster: list[dict[str, Any]]) -> dict[str, Any]:
    """Clamp shape + drop leverage entries that invent people."""
    allowed = {}
    for r in roster or []:
        uid = str(r.get("user_id") or "").strip().lower()
        name = str(r.get("display_name") or "").strip().lower()
        if uid:
            allowed[uid] = r
        if name:
            allowed[name] = r

    def _ok_person(person: str, user_id: str) -> bool:
        p = (person or "").strip().lower()
        u = (user_id or "").strip().lower()
        if u and u in allowed:
            return True
        if p and p in allowed:
            return True
        # allow first-name match against display_name
        for key, r in allowed.items():
            dn = str(r.get("display_name") or "").lower()
            if p and (p == dn or p in dn.split()):
                return True
            if u and u == str(r.get("user_id") or "").lower():
                return True
        return False

    lev_in = data.get("leverage") if isinstance(data.get("leverage"), list) else []
    leverage = []
    for item in lev_in:
        if not isinstance(item, dict):
            continue
        person = str(item.get("person") or "")
        uid = str(item.get("user_id") or "")
        if _ok_person(person, uid):
            leverage.append(item)

    def _list_dicts(key: str) -> list:
        raw = data.get(key)
        return [x for x in raw if isinstance(x, dict)] if isinstance(raw, list) else []

    ask = data.get("ask_writer")
    if not isinstance(ask, list):
        ask = []
    ask = [str(a) for a in ask if a][:3]

    return {
        "mirror": str(data.get("mirror") or ""),
        "challenges": _list_dicts("challenges")[:6],
        "leverage": leverage[:8],
        "unaddressed_gaps": _list_dicts("unaddressed_gaps")[:10],
        "covered_gaps": _list_dicts("covered_gaps")[:10],
        "ask_writer": ask,
        "hard_warn": str(data.get("hard_warn") or ""),
        "raw_keys": sorted(data.keys()),
    }
