"""Approach cards: distill each person's flint/council/draft into an org-visible
card (tools, sparks, section names, short claims) — never the private narrative.
"""
from __future__ import annotations

import json
import re
from typing import Any, Optional

from ..identity import Identity
from ..vault import Vault, _now, _ok
from ._util import content_sha

_HEADING = re.compile(r"^(#{1,3})\s+(.+)$")
_WORD = re.compile(r"[a-z0-9][a-z0-9+.#/-]{1,}")
_STOP = {
    "the", "and", "for", "with", "that", "this", "from", "into", "onto", "over",
    "your", "their", "have", "has", "are", "was", "were", "will", "can", "not",
    "but", "our", "you", "they", "them", "its", "use", "used", "using", "via",
    "then", "than", "also", "just", "more", "than", "able", "make", "made",
    "already", "existing", "proposal", "topic", "approach", "technical",
    "section", "draft", "shared", "private", "would", "could", "should",
}


def _norm_tool(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip())


def _tokens(*parts: str) -> set[str]:
    bag: set[str] = set()
    for part in parts:
        for w in _WORD.findall((part or "").lower()):
            if w in _STOP or len(w) < 3:
                continue
            bag.add(w)
    return bag


def _flint_blob(vault: Vault, topic_id: str, company_id: str, user_id: str) -> dict:
    tid, cid, uid = _ok(topic_id), _ok(company_id), _ok(user_id)
    cached = vault.cache_get(f"sbir/{tid}/{cid}/users/{uid}/flint.json") or {}
    result = cached.get("result") if isinstance(cached, dict) else None
    if isinstance(result, dict) and (result.get("sparks") or result.get("tools_in_play")):
        return result
    council = vault.cache_get(f"sbir/{tid}/{cid}/users/{uid}/council.json") or {}
    inner = council.get("result") if isinstance(council, dict) else None
    agents = (inner or {}).get("agents") if isinstance(inner, dict) else {}
    flint = (agents or {}).get("Flint") if isinstance(agents, dict) else None
    return flint if isinstance(flint, dict) else {}


def _davy_blob(vault: Vault, topic_id: str, company_id: str, user_id: str) -> dict:
    tid, cid, uid = _ok(topic_id), _ok(company_id), _ok(user_id)
    cached = vault.cache_get(f"sbir/{tid}/{cid}/users/{uid}/davy.json") or {}
    result = cached.get("result") if isinstance(cached, dict) else None
    if isinstance(result, dict) and (result.get("win_themes") or result.get("discriminators")):
        return result
    council = vault.cache_get(f"sbir/{tid}/{cid}/users/{uid}/council.json") or {}
    inner = council.get("result") if isinstance(council, dict) else None
    agents = (inner or {}).get("agents") if isinstance(inner, dict) else {}
    davy = (agents or {}).get("Davy") if isinstance(agents, dict) else None
    return davy if isinstance(davy, dict) else {}


def _draft_skeleton(text: str) -> tuple[list[str], list[str]]:
    """Heading names + one short claim per section. Not the private narrative."""
    if not (text or "").strip():
        return [], []
    sections: list[dict[str, Any]] = []
    current = {"heading": "", "body": []}
    for line in text.splitlines():
        m = _HEADING.match(line.strip())
        if m:
            if current["heading"] or any(x.strip() for x in current["body"]):
                sections.append(current)
            current = {"heading": m.group(2).strip(), "body": []}
        else:
            current["body"].append(line)
    if current["heading"] or any(x.strip() for x in current["body"]):
        sections.append(current)
    headings: list[str] = []
    claims: list[str] = []
    for sec in sections:
        heading = (sec.get("heading") or "").strip()
        body = " ".join(ln.strip() for ln in sec.get("body") or [] if ln.strip())
        if heading:
            headings.append(heading)
        claim_src = heading
        if body:
            # First sentence-ish, capped — enough to fingerprint the take, not the essay.
            snippet = re.split(r"(?<=[.!?])\s+", body, maxsplit=1)[0].strip()
            snippet = snippet[:140].rstrip()
            if heading:
                claim_src = f"{heading}: {snippet}" if snippet else heading
            elif snippet:
                claim_src = snippet
        if claim_src:
            claims.append(claim_src)
    return headings, claims[:8]


def extract_card(vault: Vault, topic_id: str, company_id: str, user_id: str) -> Optional[dict]:
    tid, cid, uid = _ok(topic_id), _ok(company_id), _ok(user_id)
    flint = _flint_blob(vault, tid, cid, uid)
    davy = _davy_blob(vault, tid, cid, uid)
    draft = vault.read_text(f"sbir/{tid}/{cid}/users/{uid}/draft.md")
    headings, claims = _draft_skeleton(draft)
    skills = vault.lines(f"users/{uid}/skills.txt")

    tools: list[str] = []
    seen_tools: set[str] = set()

    def add_tool(raw: str) -> None:
        t = _norm_tool(raw)
        key = t.lower()
        if not t or key in seen_tools:
            return
        seen_tools.add(key)
        tools.append(t)

    for row in flint.get("tools_in_play") or []:
        if isinstance(row, dict):
            add_tool(str(row.get("tool") or ""))
        elif row:
            add_tool(str(row))
    sparks: list[str] = []
    spark_tools: list[str] = []
    for spark in flint.get("sparks") or []:
        if not isinstance(spark, dict):
            continue
        title = (spark.get("title") or "").strip()
        hook = (spark.get("hook") or "").strip()
        label = title or hook
        if label:
            sparks.append(label[:160])
        for t in spark.get("tools") or []:
            add_tool(str(t))
            spark_tools.append(str(t))
    left = (flint.get("left_field") or "").strip()
    if left:
        sparks.append(left[:160])

    for theme in (davy.get("win_themes") or []) + (davy.get("discriminators") or []):
        s = str(theme).strip()
        if s:
            claims.append(s[:140])

    for sk in skills:
        # Only keep skills that actually appear in the flint/draft skeleton.
        blob = " ".join(sparks + claims + spark_tools + tools).lower()
        if sk.lower() in blob:
            add_tool(sk)

    if not (tools or sparks or headings or claims):
        return None

    display = vault.read_text(f"users/{uid}/display_name.txt").strip() or uid
    body = {
        "user_id": uid,
        "display_name": display,
        "tools": tools[:16],
        "sparks": sparks[:8],
        "sections": headings[:12],
        "claims": claims[:10],
    }
    raw = json.dumps(body, sort_keys=True, ensure_ascii=False)
    body["sha"] = content_sha(raw)
    body["updated_at"] = _now()
    return body


def publish_card(vault: Vault, topic_id: str, ident: Identity) -> Optional[dict]:
    card = extract_card(vault, topic_id, ident.company_id, ident.user_id)
    key = vault.approach_key(topic_id, ident.company_id, ident.user_id)
    if not card:
        return None
    existing = vault.read_json(key) or {}
    if existing.get("sha") == card.get("sha"):
        return existing
    vault.write_json(key, card)
    return card


def sync_cards(vault: Vault, topic_id: str, company_id: str) -> list[dict]:
    """Rebuild stale approach cards from flint/council/draft. No LLM."""
    cid = _ok(company_id)
    cards: list[dict] = []
    for uid in vault.company_employees(cid):
        card = extract_card(vault, topic_id, cid, uid)
        if not card:
            continue
        key = vault.approach_key(topic_id, cid, uid)
        existing = vault.read_json(key) or {}
        if existing.get("sha") != card.get("sha"):
            vault.write_json(key, card)
        cards.append(card)
    cards.sort(key=lambda c: c.get("user_id") or "")
    return cards
