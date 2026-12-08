"""Read-side serialization of catalog passes and indexed topics."""
from __future__ import annotations

import json
from typing import Any, Optional

from sqlmodel import Session, select

from ..models import CatalogPass, TopicIndex
from .tags import parse_tags


def serialize_pass(row: CatalogPass, open_ids: Optional[list[str]] = None) -> dict[str, Any]:
    return {
        "id": row.id,
        "pages": row.pages,
        "listed": row.listed,
        "new_topics": row.new_topics,
        "reused": row.reused,
        "enriched": row.enriched,
        "newest_open_ms": row.newest_open_ms,
        "embed_model": row.embed_model,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "open_ids": open_ids or [],
        "open_count": len(open_ids or []),
    }


def serialize_index(row: TopicIndex) -> dict[str, Any]:
    tags = parse_tags(row.tags_json)
    try:
        raw = json.loads(row.raw_json or "{}")
    except json.JSONDecodeError:
        raw = {}
    return {
        "topic_id": row.topic_id,
        "topic_code": row.topic_code,
        "title": row.title,
        "component": row.component,
        "program": row.program,
        "topic_status": row.topic_status,
        "solicitation_title": row.solicitation_title,
        "fingerprint": row.fingerprint,
        "phrases": tags.get("phrases") or [],
        "kinds": tags.get("kinds") or {},
        "source": tags.get("source"),
        "dsip_keywords": tags.get("dsip_keywords") or raw.get("keywords") or "",
        "has_embedding": bool(row.embedding_json),
        "enriched": bool(row.enriched),
        "open_ms": row.open_ms,
        "close_ms": row.close_ms,
        "prerelease_ms": row.prerelease_ms,
        "indexed_at": row.indexed_at.isoformat() if row.indexed_at else None,
        "topic": raw,
    }


def open_rows(session: Session, open_ids: list[str]) -> list[TopicIndex]:
    if not open_ids:
        return []
    want = set(open_ids)
    rows = session.exec(select(TopicIndex)).all()
    return [r for r in rows if r.topic_id in want]


def latest_pass(session: Session) -> Optional[CatalogPass]:
    return session.exec(select(CatalogPass).order_by(CatalogPass.created_at.desc())).first()
