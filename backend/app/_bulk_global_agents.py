"""Bulk-generate GLOBAL agents (objectives + program_office) for every topic,
namespaced by the generating model. Run inside the backend container:

  python -m app._bulk_global_agents qwen3.5:9b
  python -m app._bulk_global_agents llama3.1:8b

Optional: python -m app._bulk_global_agents qwen3.5:9b objectives 10
"""
from __future__ import annotations

import asyncio
import sys
import time
from typing import Any

from sqlmodel import Session, select

from . import agents, catalog
from .db import engine
from .models import TopicIndex
from .vault import get_vault

KINDS = ("objectives", "program_office")


async def _one(topic_id: str, kind: str, model: str) -> dict[str, Any]:
    payload, used = await catalog.run_topic_agent(topic_id, kind)
    # Force the namespace to the model we asked for (run_topic_agent may
    # report whatever resolve_model returned — we pin the vault key).
    used = model or used
    v = get_vault()
    key = v.agent_manifest_key(topic_id, kind, used)
    man = v.add_version(
        key,
        payload,
        source="scout",
        author="scout",
        note=f"bulk {used}",
        model=used,
        publish=True,  # each model keeps its own published pointer
    )
    # Mirror to the flat response.json the frontend reads (last model wins).
    v.write_json(v.agent_response_key(topic_id, kind), payload, compact=True)
    return {"sha": man.get("published"), "model": used}


async def main(model: str, kinds: list[str], limit: int | None) -> None:
    # Bypass resolve_model cache: pin settings so chat_json / retag pick this model.
    from . import ollama_client
    from .config import settings

    settings.ollama_model = model
    ollama_client._resolved_model = model  # type: ignore[attr-defined]

    with Session(engine) as session:
        rows = list(session.exec(select(TopicIndex).order_by(TopicIndex.open_ms)).all())
    if limit:
        rows = rows[:limit]
    total = len(rows) * len(kinds)
    print(f"=== bulk global agents · model={model} · topics={len(rows)} · kinds={kinds} · jobs={total}", flush=True)
    n = 0
    t0 = time.time()
    for row in rows:
        for kind in kinds:
            n += 1
            label = f"[{n}/{total}] {row.topic_code or row.topic_id[:12]} · {kind}"
            try:
                out = await _one(row.topic_id, kind, model)
                print(f"{label} · ok sha={(out.get('sha') or '')[:8]}", flush=True)
            except Exception as e:
                print(f"{label} · FAIL {e}", flush=True)
    print(f"=== done model={model} in {time.time()-t0:.0f}s", flush=True)


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args:
        print("usage: python -m app._bulk_global_agents <model> [kind ...] [limit]", file=sys.stderr)
        sys.exit(2)
    model = args[0]
    rest = args[1:]
    limit = None
    kinds = []
    for a in rest:
        if a.isdigit():
            limit = int(a)
        elif a in KINDS or a in agents.GLOBAL_AGENTS:
            kinds.append(a)
        else:
            print(f"unknown arg: {a}", file=sys.stderr)
            sys.exit(2)
    if not kinds:
        kinds = list(KINDS)
    asyncio.run(main(model, kinds, limit))
