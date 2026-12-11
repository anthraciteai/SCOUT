"""Tag packs: parse, persist (topic / company / resume), and refresh-on-edit.

A tag pack is ``{phrases, kinds, source, updated_at, ...}``. Company/resume
packs get an immediate fallback write, then an LLM upgrade is scheduled.
"""
from __future__ import annotations

import asyncio
import json
from datetime import datetime
from typing import Any, Optional

from ..commons.hashing import sha16
from .text import extract_phrases, fallback_phrases


def parse_tags(raw: str) -> dict[str, Any]:
    try:
        obj = json.loads(raw or "{}")
    except json.JSONDecodeError:
        obj = {}
    if not isinstance(obj, dict):
        obj = {}
    obj.setdefault("phrases", [])
    obj.setdefault("kinds", {})
    return obj


def parse_embedding(raw: Optional[str]) -> Optional[list[float]]:
    if not raw:
        return None
    try:
        vec = json.loads(raw)
    except json.JSONDecodeError:
        return None
    if isinstance(vec, list) and vec and isinstance(vec[0], (int, float)):
        return [float(x) for x in vec]
    return None


def _tag_pack(tags: dict[str, Any], extra: Optional[dict[str, Any]] = None) -> dict[str, Any]:
    body = {
        "phrases": list(tags.get("phrases") or []),
        "kinds": tags.get("kinds") or {},
        "source": tags.get("source") or "",
        "updated_at": datetime.utcnow().isoformat() + "Z",
    }
    if extra:
        body.update(extra)
    return body


def write_topic_tags(topic_id: str, tags: dict[str, Any], fingerprint: str = "") -> None:
    """sbirs/{sbir_id}/tags.json — existence means this solicitation was tagged."""
    from ..vault import get_vault

    v = get_vault()
    pack = _tag_pack(
        tags,
        {
            "fingerprint": fingerprint,
            "dsip_keywords": tags.get("dsip_keywords") or "",
            "topic_id": topic_id,
        },
    )
    v.write_json(v.topic_tags_key(topic_id), pack)


def write_company_tags(company_id: str, tags: dict[str, Any]) -> None:
    from ..vault import get_vault

    v = get_vault()
    v.write_json(v.company_tags_key(company_id), _tag_pack(tags))


def apply_published_tags(topic_id: str, tags: dict[str, Any]) -> None:
    """Make a curated tag pack the live one: legacy vault key + SQLite hot row."""
    from ..db import engine
    from ..models import TopicIndex
    from sqlmodel import Session

    write_topic_tags(topic_id, tags)
    with Session(engine) as session:
        row = session.get(TopicIndex, topic_id)
        if row:
            row.tags_json = json.dumps({"phrases": tags.get("phrases") or [], "kinds": tags.get("kinds") or {}})
            row.indexed_at = datetime.utcnow()
            session.add(row)
            session.commit()


def write_resume_tags(user_id: str, tags: dict[str, Any], text: str, kind: str = "me") -> str:
    """Bytes at resume/v/{sha}/tags.json. Live tags.json is a pointer — existence means tagged."""
    from ..vault import get_vault

    sha = sha16(text or "")
    v = get_vault()
    pack = _tag_pack(tags, {"sha": sha, "kind": kind})
    v.write_json(v.resume_tags_key(user_id, sha), pack)
    pointer = {"sha": sha, "kind": kind, "updated_at": pack["updated_at"]}
    v.write_json(v.resume_tags_key(user_id), pointer, compact=True)
    v.write_json(v.resume_current_key(user_id), pointer, compact=True)
    return sha


def _resume_pack(user_id: str) -> dict[str, Any]:
    from ..vault import get_vault

    v = get_vault()
    if not v.exists(v.resume_tags_key(user_id)):
        return {}
    pack = v.read_json(v.resume_tags_key(user_id)) or {}
    sha = pack.get("sha")
    if sha and "phrases" not in pack:
        return v.read_json(v.resume_tags_key(user_id, str(sha))) or {}
    return pack


def load_side_phrases(company_id: Optional[str] = None, user_id: Optional[str] = None) -> list[str]:
    """Company pack + current resume version. Prefix-listable; no SBIR dump."""
    from ..vault import get_vault

    v = get_vault()
    out: list[str] = []
    if company_id:
        pack = v.read_json(v.company_tags_key(company_id)) or {}
        out.extend(str(p) for p in (pack.get("phrases") or []) if p)
    if user_id:
        pack = _resume_pack(user_id)
        out.extend(str(p) for p in (pack.get("phrases") or []) if p)
    return out


def _synth_topic(title: str, description: str) -> dict[str, Any]:
    return {
        "topicTitle": title,
        "keywords": "",
        "description": description,
        "objective": description[:2500],
        "component": title,
    }


def refresh_company_tags_from_vault(company_id: str) -> None:
    """Write fallback tags immediately, then schedule an LLM upgrade.

    Products/mission need real open-vocab phrases (`unmanned aviation`,
    `TAK plugin`, `on-device inference`) for the matcher to lift SBIRs an
    employee's raw resume doesn't literally mention.
    """
    from ..vault import get_vault

    v = get_vault()
    mission = v.read_text(f"companies/{company_id}/mission.txt")
    products = v.read_text(f"companies/{company_id}/products.md")
    blob = f"{mission}\n{products}".strip()
    tags = fallback_phrases(_synth_topic(company_id, blob))
    # Fold explicit per-product build-prompt keywords straight into the phrase
    # pack so they ALWAYS count in matching (not left to LLM phrase extraction).
    kw = _product_keywords(v, company_id)
    if kw:
        tags["phrases"] = list(dict.fromkeys([*(tags.get("phrases") or []), *kw]))
    write_company_tags(company_id, tags)
    _schedule_llm(_llm_company_tags(company_id, blob, mission, products))


def _product_keywords(v, company_id: str) -> list[str]:
    """Explicit keywords from the structured per-product profiles, if any."""
    stored = v.read_json(f"companies/{company_id}/products.json")
    products = stored.get("products") if isinstance(stored, dict) else stored
    out: list[str] = []
    for p in products or []:
        if not isinstance(p, dict) or p.get("enabled") is False:
            continue
        for k in p.get("keywords") or []:
            k = str(k).strip()
            if k:
                out.append(k)
    return out


def refresh_resume_tags_from_text(user_id: str, text: str, kind: str = "me") -> None:
    """Immediate fallback tags for the user's ME resume. LLM upgrade is scheduled."""
    tags = fallback_phrases(_synth_topic(user_id, text))
    write_resume_tags(user_id, tags, text, kind=kind)
    _schedule_llm(_llm_resume_tags(user_id, text, kind))


def refresh_resume_tags_from_bundle(user_id: str, company_id: str) -> None:
    """Merge ME + company mission/products so the resume tag pack reflects the role
    the user actually plays at their company. Fallback first, LLM in background."""
    from ..vault import get_vault

    v = get_vault()
    me = v.read_text(f"users/{user_id}/me.md").strip()
    mission = v.read_text(f"companies/{company_id}/mission.txt").strip()
    products = v.read_text(f"companies/{company_id}/products.md").strip()
    blob = "\n\n".join(x for x in (me, mission, products) if x)
    if not blob:
        return
    tags = fallback_phrases(_synth_topic(user_id, blob))
    write_resume_tags(user_id, tags, blob, kind="me")
    _schedule_llm(_llm_resume_tags(user_id, blob, "me"))


async def _llm_company_tags(
    company_id: str, blob: str, mission: str, products: str
) -> None:
    if not blob:
        return
    try:
        tags = await extract_phrases(_synth_topic(company_id, blob))
    except Exception:
        return
    if not tags.get("phrases"):
        return
    tags.setdefault("source", "llm")
    tags["mission_chars"] = len(mission or "")
    tags["product_chars"] = len(products or "")
    write_company_tags(company_id, tags)


async def _llm_resume_tags(user_id: str, blob: str, kind: str) -> None:
    if not blob:
        return
    try:
        tags = await extract_phrases(_synth_topic(user_id, blob))
    except Exception:
        return
    if not tags.get("phrases"):
        return
    tags.setdefault("source", "llm")
    write_resume_tags(user_id, tags, blob, kind=kind)


def _schedule_llm(coro) -> None:
    """Fire-and-forget an async LLM upgrade. Silently drops if no loop is running."""
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        # No loop (called from a sync endpoint outside FastAPI). Just close it.
        try:
            coro.close()
        except Exception:
            pass
        return
    loop.create_task(coro)
