"""Re-run the OCR-driven enrich (full-text LLM tags + embedding) for topics.

Usage (inside scout-backend):
    python -m app._reenrich 3            # first 3 topics (validation)
    python -m app._reenrich all          # every cached topic (heavy)
Safe to delete afterwards.
"""
import asyncio
import json
import sys
import time

from sqlmodel import Session, select

from app.db import engine
from app import catalog
from app.models import TopicIndex


async def main() -> None:
    arg = sys.argv[1] if len(sys.argv) > 1 else "3"
    with Session(engine) as session:
        rows = session.exec(select(TopicIndex).order_by(TopicIndex.open_ms)).all()
    if arg != "all":
        rows = rows[: int(arg)]
    total = len(rows)
    print(f"re-enriching {total} topic(s)")

    for i, row in enumerate(rows, 1):
        try:
            topic = json.loads(row.raw_json or "{}")
        except json.JSONDecodeError:
            topic = {}
        topic.setdefault("topicId", row.topic_id)
        before = len(catalog.parse_tags(row.tags_json or "{}").get("phrases") or [])
        t0 = time.time()
        tags, vec, merged = await catalog._enrich(topic)
        dt = time.time() - t0
        phrases = tags.get("phrases") or []
        with Session(engine) as s2:
            r2 = s2.get(TopicIndex, row.topic_id)
            if r2:
                r2.tags_json = json.dumps(tags)
                r2.raw_json = json.dumps(merged)
                r2.enriched = True
                if vec:
                    r2.embedding_json = json.dumps(vec)
                r2.indexed_at = catalog.datetime.utcnow()
                s2.add(r2)
                s2.commit()
                try:
                    catalog.write_topic_tags(row.topic_id, tags, r2.fingerprint)
                except Exception:
                    pass
        print(
            f"[{i}/{total}] {row.topic_code or row.topic_id}: "
            f"phrases {before}->{len(phrases)} src={tags.get('source')} "
            f"embed={'y' if vec else 'n'} {dt:.1f}s"
        )
        if i <= 3:
            print("   sample:", ", ".join(phrases[:14]))
    print("DONE")


if __name__ == "__main__":
    asyncio.run(main())
