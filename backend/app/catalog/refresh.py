"""The incremental open-window catalog pass: paginate DSIP, enrich the delta.

Monthly solicitation drops show up as new topic_ids / changed fingerprints; we
only call details + LLM on the delta.
"""
from __future__ import annotations

import json
from datetime import datetime
from typing import Any, Optional

from sqlmodel import Session

from .. import dsip, ollama_client
from ..commons.text import strip_html as _strip_html
from ..config import settings
from ..models import CatalogPass, TopicIndex
from .fingerprints import _ms, content_sha, fingerprint
from .query import serialize_pass
from .tags import parse_tags, write_topic_tags
from .text import embed_text, extract_phrases, fallback_phrases


def _topic_id(topic: dict[str, Any]) -> Optional[str]:
    tid = topic.get("topicId") or topic.get("id")
    return str(tid) if tid else None


async def paginate_open_window() -> tuple[list[dict[str, Any]], int]:
    """Full open + pre-release listing. Search JSON is cheap; this is not the LLM."""
    page_size = max(10, int(settings.catalog_page_size or 50))
    max_pages = max(1, int(settings.catalog_max_pages or 40))
    out: list[dict[str, Any]] = []
    pages = 0
    total_hint: Optional[int] = None
    param = dsip.build_search_param(
        solicitation_cycle_names=["openTopics"],
        topic_release_status=[591, 592],
        sort_by="topicStartDate,desc",
    )
    for page in range(max_pages):
        res = await dsip.search_topics(param, size=page_size, page=page)
        pages += 1
        if isinstance(res, dict) and res.get("total") is not None:
            try:
                total_hint = int(res["total"])
            except (TypeError, ValueError):
                total_hint = None
        rows = res.get("data") if isinstance(res, dict) else res
        if not isinstance(rows, list) or not rows:
            break
        out.extend(t for t in rows if isinstance(t, dict))
        if total_hint is not None and len(out) >= total_hint:
            break
        if len(rows) < page_size:
            break
    return out, pages


def _row_from_summary(topic: dict[str, Any], fp: str) -> dict[str, Any]:
    tid = _topic_id(topic) or ""
    return {
        "topic_id": tid,
        "topic_code": topic.get("topicCode") or topic.get("finalTopicCode"),
        "title": topic.get("topicTitle") or topic.get("title"),
        "component": topic.get("component"),
        "program": topic.get("program"),
        "topic_status": topic.get("topicStatus"),
        "solicitation_title": topic.get("solicitationTitle"),
        "fingerprint": fp,
        "open_ms": _ms(topic, "topicStartDate"),
        "close_ms": _ms(topic, "topicEndDate"),
        "prerelease_ms": _ms(topic, "topicPreReleaseStartDate"),
        "raw_json": json.dumps(topic),
    }


async def _enrich(topic: dict[str, Any]) -> tuple[dict[str, Any], Optional[list[float]], dict[str, Any]]:
    tid = _topic_id(topic)
    merged = dict(topic)
    if tid:
        try:
            details = await dsip.get_topic(tid)
            if isinstance(details, dict):
                inner = details.get("topic") if isinstance(details.get("topic"), dict) else details
                merged = {**merged, **inner}
        except Exception:
            pass
    # Full solicitation text: Docling OCR of the official PDF (DSIP-JSON fallback
    # lives inside _ensure_text). This is the "extract every word" step — the LLM
    # tagger reads the whole document, not just the DSIP objective/description.
    full_text = ""
    if tid:
        try:
            from ..routers import topic_intel  # lazy: avoid import cycle

            tx = await topic_intel._ensure_text(tid)
            full_text = (tx.get("text") or "").strip()
        except Exception:
            full_text = ""
    tags = await extract_phrases(merged, full_text=full_text)
    tags["dsip_keywords"] = merged.get("keywords") or ""
    title = str(merged.get("topicTitle") or merged.get("title") or "")
    # Embed the whole solicitation when we OCR'd it (semantic signal over the real
    # document), falling back to the phrase+title bag when there's no PDF text.
    body = _strip_html(full_text).strip()
    embed_src = f"{title}\n{body[:6000]}" if len(body) >= 200 else embed_text(tags.get("phrases") or [], title)
    vec = await ollama_client.embed(embed_src)
    return tags, vec, merged


def _enrich_cap(enrich_limit: Optional[int]) -> int:
    """0 in settings (or a huge explicit cap) means every open topic."""
    if enrich_limit is not None:
        return max(0, int(enrich_limit))
    n = int(settings.catalog_enrich_per_pass or 0)
    return n if n > 0 else 10**9


async def refresh_catalog(
    session: Session,
    *,
    force: bool = False,
    enrich_limit: Optional[int] = None,
    skip_existing: bool = False,
) -> dict[str, Any]:
    """Pull the open DSIP window into TopicIndex.

    skip_existing=True (Fresh pull): insert brand-new topic ids only. Never
    rewrite tags/raw/fingerprint for a row that is already on disk.
    """
    summaries, pages = await paginate_open_window()
    cap = _enrich_cap(enrich_limit)
    listed = 0
    new_topics = 0
    reused = 0
    skipped = 0
    enriched_n = 0
    newest = 0
    open_ids: list[str] = []

    for topic in summaries:
        tid = _topic_id(topic)
        if not tid:
            continue
        listed += 1
        open_ids.append(tid)
        fp = fingerprint(topic)
        open_ms = _ms(topic, "topicStartDate") or 0
        if open_ms > newest:
            newest = open_ms
        row = session.get(TopicIndex, tid)
        meta = _row_from_summary(topic, fp)

        # Fresh pull: leave anything already indexed alone.
        if row is not None and skip_existing:
            skipped += 1
            reused += 1
            continue

        if row is None:
            new_topics += 1
            row = TopicIndex(topic_id=tid, first_seen_at=datetime.utcnow())
        unchanged = (
            not force
            and bool(row.fingerprint)
            and row.fingerprint == fp
            and bool(row.tags_json)
            and row.tags_json != "{}"
        )
        if unchanged:
            reused += 1
            for k, v in meta.items():
                if k == "raw_json" and row.raw_json:
                    continue
                setattr(row, k, v)
            session.add(row)
            session.commit()
            try:
                write_topic_tags(tid, parse_tags(row.tags_json), fp)
            except Exception:
                pass
        else:
            fallback = fallback_phrases(topic)
            row.tags_json = json.dumps(fallback)
            row.content_sha = content_sha(topic)
            row.enriched = False
            for k, v in meta.items():
                setattr(row, k, v)
            row.indexed_at = datetime.utcnow()
            session.add(row)
            session.commit()
            try:
                write_topic_tags(tid, fallback, fp)
            except Exception:
                pass

        need_llm = force or not bool(row.enriched)
        if need_llm and enriched_n < cap:
            tags, vec, merged = await _enrich(topic)
            row = session.get(TopicIndex, tid)
            if row:
                row.tags_json = json.dumps(tags)
                row.content_sha = content_sha(merged)
                row.raw_json = json.dumps(merged)
                row.enriched = True
                if vec:
                    row.embedding_json = json.dumps(vec)
                row.indexed_at = datetime.utcnow()
                session.add(row)
                session.commit()
                try:
                    write_topic_tags(tid, tags, fp)
                except Exception:
                    pass
            enriched_n += 1

    st = {}
    try:
        st = await ollama_client.status()
    except Exception:
        st = {}
    embed_model = settings.ollama_embed_model if st.get("embed_ready") else ""
    pass_row = CatalogPass(
        pages=pages,
        listed=listed,
        new_topics=new_topics,
        reused=reused,
        enriched=enriched_n,
        newest_open_ms=newest or None,
        embed_model=embed_model or "",
    )
    session.add(pass_row)
    session.commit()
    session.refresh(pass_row)
    out = serialize_pass(pass_row, open_ids=open_ids)
    out["skipped"] = skipped
    out["skip_existing"] = skip_existing
    out["cap_hit"] = enriched_n >= cap
    return out
