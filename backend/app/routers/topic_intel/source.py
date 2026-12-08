"""Raw topic text: official solicitation PDF (Docling OCR) with a DSIP-JSON
fallback. PDF bytes + OCR text are cached in the vault, one copy per topic.
"""
from __future__ import annotations

import asyncio
import re
import time
from typing import Any

from ... import docling_service, dsip, jobs
from ...vault import get_vault
from .storage import _read_shared, _write_shared


def _strip_html(s: str) -> str:
    return re.sub(r"<[^>]+>", " ", s or "")


def _harvest_strings(node: Any, out: list[str], budget: int = 24000) -> None:
    """Recursively pull human-readable string leaves out of the DSIP details
    JSON (schema varies by component), HTML-stripped and deduped by caller."""
    if sum(len(x) for x in out) > budget:
        return
    if isinstance(node, str):
        text = _strip_html(node).strip()
        if len(text) >= 3:
            out.append(text)
    elif isinstance(node, dict):
        for v in node.values():
            _harvest_strings(v, out, budget)
    elif isinstance(node, list):
        for v in node:
            _harvest_strings(v, out, budget)


async def _details_text(topic_id: str) -> str:
    try:
        details = await dsip.get_topic(topic_id)
    except Exception:
        return ""
    parts: list[str] = []
    _harvest_strings(details, parts)
    seen: set[str] = set()
    uniq: list[str] = []
    for p in parts:
        key = p.lower()
        if key in seen:
            continue
        seen.add(key)
        uniq.append(p)
    return "\n".join(uniq).strip()


async def ensure_topic_pdf(topic_id: str, *, force: bool = False) -> bytes:
    """Return official PDF bytes, vault-cached under ``source/topic.pdf``.

    Scalable: one object per topic on disk/S3 (not RAM). Download + OCR + the
    Master iframe all share the same key so DSIP is hit at most once per topic
    until ``force``.
    """
    v = get_vault()
    key = v.source_pdf_key(topic_id)
    if not force:
        cached = v.read_bytes(key)
        if cached:
            return cached
    resp = await dsip.get_bytes(f"/topics/{topic_id}/download/PDF")
    data = resp.content if resp else b""
    if data:
        v.write_bytes(key, data)
    return data


async def _ensure_text(topic_id: str, force: bool = False) -> dict[str, Any]:
    if not force:
        cached = _read_shared(topic_id, "text")
        if cached and (cached.get("text") or "").strip():
            return cached

    text = ""
    source = ""
    # Primary: the official solicitation PDF, OCR'd by Docling.
    jobs.progress("Downloading & reading the solicitation PDF (OCR)…", 15)
    try:
        data = await ensure_topic_pdf(topic_id, force=force)
        if data:
            text = await asyncio.to_thread(
                docling_service.extract_text, f"topic_{topic_id}.pdf", data
            )
            if (text or "").strip():
                source = "pdf-ocr"
    except Exception:
        text = ""

    # Fallback: the structured /details JSON (what Browse already shows).
    if not (text or "").strip():
        text = await _details_text(topic_id)
        if text:
            source = "dsip-json"

    text = (text or "").strip()
    out = {
        "topic_id": topic_id,
        "chars": len(text),
        "source": source or "none",
        "cached_at": time.time(),
        "text": text,
    }
    _write_shared(topic_id, "text", out)
    return out
