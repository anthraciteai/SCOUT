"""The always-on desk payload: cards + set-diff, with a cached Collier note,
plus promotion of a chosen theme into the shared proposal.
"""
from __future__ import annotations

from typing import Optional

from ..identity import Identity
from ..vault import Vault, _now, _ok
from ._util import content_sha, fingerprint
from .cards import sync_cards
from .llm import suggest
from .overlap import overlap_report


def load_cached(vault: Vault, topic_id: str, company_id: str, fp: str) -> Optional[dict]:
    obj = vault.read_json(vault.collab_key(topic_id, company_id))
    if not isinstance(obj, dict):
        return None
    if obj.get("fingerprint") != fp:
        return None
    return obj


def workspace_collab(vault: Vault, topic_id: str, company_id: str) -> dict:
    """Always-on desk payload: cards + set-diff. LLM note only if cache matches."""
    cards = sync_cards(vault, topic_id, company_id)
    det = overlap_report(cards)
    fp = fingerprint(cards)
    cached = load_cached(vault, topic_id, company_id, fp) if len(cards) >= 2 else None
    promote = (cached or {}).get("promote") or []
    overlaps = (cached or {}).get("overlaps") or det["overlaps"]
    gaps = (cached or {}).get("gaps") or det["gaps"]
    proposal = vault.read_text(f"sbir/{_ok(topic_id)}/{_ok(company_id)}/shared/proposal.md")
    return {
        "fingerprint": fp,
        "cards": cards,
        "overlaps": overlaps,
        "gaps": gaps,
        "promote": promote,
        "llm": bool(cached and cached.get("llm")),
        "cached": bool(cached),
        "stale": bool(len(cards) >= 2 and not cached),
        "proposal_sha": content_sha(proposal),
    }


async def refresh_collab(vault: Vault, topic_id: str, company_id: str, force: bool = False) -> dict:
    cards = sync_cards(vault, topic_id, company_id)
    det = overlap_report(cards)
    fp = fingerprint(cards)
    if len(cards) < 2:
        body = {
            "fingerprint": fp,
            "cards": cards,
            "overlaps": [],
            "gaps": det.get("gaps") or [],
            "promote": [],
            "llm": False,
            "cached": False,
            "stale": False,
            "proposal_sha": content_sha(
                vault.read_text(f"sbir/{_ok(topic_id)}/{_ok(company_id)}/shared/proposal.md")
            ),
        }
        return body
    if not force:
        cached = load_cached(vault, topic_id, company_id, fp)
        if cached:
            cached["cached"] = True
            cached["stale"] = False
            cached["cards"] = cards
            cached["proposal_sha"] = content_sha(
                vault.read_text(f"sbir/{_ok(topic_id)}/{_ok(company_id)}/shared/proposal.md")
            )
            return cached
    try:
        merged = await suggest(cards, det)
        llm_ok = True
    except Exception:
        merged = {**det, "promote": []}
        llm_ok = False
    body = {
        "fingerprint": fp,
        "cards": cards,
        "overlaps": merged.get("overlaps") or det["overlaps"],
        "gaps": merged.get("gaps") or det["gaps"],
        "promote": merged.get("promote") or [],
        "llm": llm_ok,
        "cached": False,
        "stale": False,
        "updated_at": _now(),
        "proposal_sha": content_sha(
            vault.read_text(f"sbir/{_ok(topic_id)}/{_ok(company_id)}/shared/proposal.md")
        ),
    }
    vault.write_json(vault.collab_key(topic_id, company_id), body)
    return body


def promote_into_shared(
    vault: Vault,
    topic_id: str,
    ident: Identity,
    *,
    theme: str = "",
    bullets: Optional[list[str]] = None,
    expected_sha: Optional[str] = None,
) -> dict:
    key = vault.shared_path(topic_id, ident, "proposal.md")
    current = vault.read_text(key)
    sha = content_sha(current)
    if expected_sha and expected_sha != sha:
        return {"ok": False, "conflict": True, "proposal_sha": sha, "shared_proposal": current}
    lines: list[str] = []
    heading = (theme or "Desk overlap").strip()
    marker = heading.lower()
    if marker and marker in current.lower():
        # Already promoted this theme — still ok, just don't duplicate.
        return {"ok": True, "conflict": False, "proposal_sha": sha, "shared_proposal": current, "skipped": True}
    lines.append(f"## {heading}")
    lines.append("")
    for b in bullets or []:
        text = str(b).strip()
        if not text:
            continue
        if not text.startswith("-"):
            text = f"- {text}"
        lines.append(text)
    if len(lines) <= 2:
        return {"ok": True, "conflict": False, "proposal_sha": sha, "shared_proposal": current, "skipped": True}
    lines.append("")
    block = "\n".join(lines)
    new = (current.rstrip() + "\n\n" + block) if current.strip() else block
    vault.write_text(key, new)
    return {
        "ok": True,
        "conflict": False,
        "proposal_sha": content_sha(new),
        "shared_proposal": new,
        "skipped": False,
    }
