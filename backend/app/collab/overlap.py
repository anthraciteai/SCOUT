"""Deterministic (no-LLM) overlap report across approach cards: shared tools,
token Jaccard, and matching section headings → who-covers-what split suggestions.
"""
from __future__ import annotations

from .cards import _norm_tool, _tokens


def _shared_label(tokens: set[str], sparks_a: list[str], sparks_b: list[str]) -> str:
    # Prefer a spark title that contains 2+ shared tokens.
    for title in sparks_a + sparks_b:
        hit = _tokens(title) & tokens
        if len(hit) >= 2:
            return title[:80]
    # Else the most distinctive shared tokens.
    prefer = [t for t in ("mqtt", "cop", "ulog", "tak", "health", "ollama", "jetson", "px4", "vein", "davy") if t in tokens]
    rest = sorted(tokens - set(prefer), key=len, reverse=True)
    words = prefer + rest
    if not words:
        return "technical approach"
    return " ".join(words[:4])


def overlap_report(cards: list[dict]) -> dict:
    overlaps: list[dict] = []
    seen_pairs: set[tuple[str, str]] = set()
    for i, a in enumerate(cards):
        for b in cards[i + 1 :]:
            ta = {_norm_tool(t).lower() for t in (a.get("tools") or []) if t}
            tb = {_norm_tool(t).lower() for t in (b.get("tools") or []) if t}
            shared_tools = sorted(ta & tb)
            tok_a = _tokens(*(a.get("sparks") or []), *(a.get("claims") or []), *(a.get("tools") or []))
            tok_b = _tokens(*(b.get("sparks") or []), *(b.get("claims") or []), *(b.get("tools") or []))
            shared_tok = tok_a & tok_b
            union = tok_a | tok_b
            jacc = (len(shared_tok) / len(union)) if union else 0.0
            sections_a = {s.lower() for s in (a.get("sections") or [])}
            sections_b = {s.lower() for s in (b.get("sections") or [])}
            same_heading = sorted(sections_a & sections_b)
            score = len(shared_tools) * 2 + len(shared_tok) + (1 if same_heading else 0) + (2 if jacc >= 0.2 else 0)
            if score < 3 and not (shared_tools and len(shared_tok) >= 2):
                continue
            who = tuple(sorted([a["user_id"], b["user_id"]]))
            if who in seen_pairs:
                continue
            seen_pairs.add(who)
            theme = _shared_label(shared_tok | {t.lower() for t in shared_tools}, a.get("sparks") or [], b.get("sparks") or [])
            only_a = sorted(ta - tb)
            only_b = sorted(tb - ta)
            split = (
                f"{a.get('display_name') or a['user_id']} covers {', '.join(only_a) or 'their stack'}; "
                f"{b.get('display_name') or b['user_id']} covers {', '.join(only_b) or 'theirs'}."
            )
            overlaps.append(
                {
                    "theme": theme,
                    "who": list(who),
                    "score": score,
                    "tools": shared_tools[:8],
                    "split": split,
                    "sections": same_heading[:4],
                }
            )
    overlaps.sort(key=lambda o: (-int(o.get("score") or 0), o.get("theme") or ""))

    overlapped = {uid for o in overlaps for uid in o.get("who") or []}
    gaps: list[str] = []
    for c in cards:
        uid = c.get("user_id")
        if uid in overlapped:
            continue
        name = c.get("display_name") or uid
        tools = ", ".join(c.get("tools") or []) or "no shared tools yet"
        gaps.append(f"{name} has an approach card ({tools}) but no technical overlap yet — capture / win-theme slot.")

    return {
        "overlaps": overlaps,
        "gaps": gaps,
    }
