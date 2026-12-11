"""Background full-window enrichment: run the LLM details pass off-request."""
from __future__ import annotations

import asyncio
import time
from typing import Optional

from sqlmodel import Session

from ..config import settings
from .refresh import refresh_catalog

_enrich_task: Optional[asyncio.Task] = None
_LAST_PASS_KEY = "catalog/enrich_last_pass.json"


def enrich_running() -> bool:
    return bool(_enrich_task and not _enrich_task.done())


def _last_pass_age_hours() -> Optional[float]:
    from ..vault import get_vault

    data = get_vault().read_json(_LAST_PASS_KEY) or {}
    try:
        return (time.time() - float(data["at"])) / 3600
    except (KeyError, TypeError, ValueError):
        return None


def schedule_enrich_all(*, throttle: bool = False) -> bool:
    """Run the LLM details pass over every open sbir_id in the background.

    throttle=True (post-scan) skips the pass when one finished less than
    CATALOG_ENRICH_MIN_HOURS ago; explicit catalog refreshes always run."""
    global _enrich_task
    if enrich_running():
        return False
    if throttle and settings.catalog_enrich_min_hours > 0:
        age = _last_pass_age_hours()
        if age is not None and age < settings.catalog_enrich_min_hours:
            return False
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return False
    _enrich_task = loop.create_task(_enrich_all_job())
    return True


async def _enrich_all_job() -> None:
    from ..db import engine
    from ..vault import get_vault

    with Session(engine) as session:
        out = await refresh_catalog(session)
    # A capped pass leaves a backlog (e.g. a new solicitation drop); let the next
    # scan keep working through it instead of waiting out the throttle.
    if not out.get("cap_hit"):
        get_vault().write_json(_LAST_PASS_KEY, {"at": time.time()})
