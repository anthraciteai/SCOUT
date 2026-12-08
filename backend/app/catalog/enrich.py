"""Background full-window enrichment: run the LLM details pass off-request."""
from __future__ import annotations

import asyncio
from typing import Optional

from sqlmodel import Session

from .refresh import refresh_catalog

_enrich_task: Optional[asyncio.Task] = None


def enrich_running() -> bool:
    return bool(_enrich_task and not _enrich_task.done())


def schedule_enrich_all() -> bool:
    """Run the LLM details pass over every open sbir_id in the background."""
    global _enrich_task
    if enrich_running():
        return False
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return False
    _enrich_task = loop.create_task(_enrich_all_job())
    return True


async def _enrich_all_job() -> None:
    from ..db import engine

    with Session(engine) as session:
        await refresh_catalog(session)
