"""Pure helpers for structured per-product build-prompts (products.json/.md)."""
from __future__ import annotations

import re
from typing import Optional


def _slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-") or "product"


def _clean_keywords(raw) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for k in raw or []:
        k = str(k).strip()
        if k and k.lower() not in seen:
            seen.add(k.lower())
            out.append(k)
    return out


def _coerce_profiles(stored) -> Optional[list[dict]]:
    """Normalize whatever is in products.json into a list, or None if absent."""
    if isinstance(stored, dict):
        stored = stored.get("products")
    if not isinstance(stored, list):
        return None
    out: list[dict] = []
    for p in stored:
        if not isinstance(p, dict):
            continue
        name = str(p.get("name") or "").strip()
        if not name:
            continue
        out.append(
            {
                "id": str(p.get("id") or "").strip() or _slug(name),
                "name": name,
                "summary": str(p.get("summary") or "").strip(),
                "prompt": str(p.get("prompt") or "").strip(),
                "keywords": _clean_keywords(p.get("keywords")),
                "enabled": p.get("enabled") is not False,
            }
        )
    return out


def _parse_products_md(md: str) -> list[dict]:
    """Best-effort migration of the legacy `**NAME** — summary` markdown into
    structured profiles so an existing org isn't starting from scratch."""
    out: list[dict] = []
    for block in re.split(r"\n\s*\n", (md or "").strip()):
        block = block.strip()
        if not block or block.startswith("#"):
            continue
        m = re.match(r"\*\*(.+?)\*\*\s*[—\-:]*\s*(.*)", block, re.S)
        if not m:
            continue
        name = m.group(1).strip()
        summary = " ".join(m.group(2).split())
        out.append(
            {
                "id": _slug(name),
                "name": name,
                "summary": summary[:400],
                "prompt": "",
                "keywords": [],
                "enabled": True,
            }
        )
    return out


def _profiles_to_md(profiles: list[dict]) -> str:
    """Render structured products back to markdown so the existing tag pipeline
    and other readers of products.md keep working."""
    lines = ["# Products", ""]
    for p in profiles:
        summary = p.get("summary") or ""
        lines.append(f"**{p['name']}**{(' — ' + summary) if summary else ''}")
        if p.get("prompt"):
            lines.append("")
            lines.append(p["prompt"])
        if p.get("keywords"):
            lines.append("")
            lines.append("Keywords: " + ", ".join(p["keywords"]))
        lines.append("")
    return "\n".join(lines).strip() + "\n"
