"""Bound how many prompts hit the model at once.

One local GPU running gpt-oss:20b can do a single generation. Extra people
still get their request accepted: they wait here, and the API keeps serving
everything else. Past LLM_MAX_QUEUE the call fails fast with 503 instead of
timing out behind a pile of GPU work.

Bedrock defaults to a wider gate because AWS scales the model, not one card.
"""
from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

from .config import settings


class LlmBusy(Exception):
    def __init__(self, detail: str, retry_after: int = 5):
        super().__init__(detail)
        self.detail = detail
        self.retry_after = retry_after


class Gate:
    def __init__(self) -> None:
        self._sem: asyncio.Semaphore | None = None
        self._limit = 0
        self.inflight = 0
        self.waiting = 0
        self._mu = asyncio.Lock()

    def _semaphore(self) -> asyncio.Semaphore:
        limit = max(1, settings.resolved_llm_inflight)
        if self._sem is None or self._limit != limit:
            self._sem = asyncio.Semaphore(limit)
            self._limit = limit
            self.inflight = 0
            self.waiting = 0
        return self._sem

    async def acquire(self) -> None:
        sem = self._semaphore()
        async with self._mu:
            if self.waiting + self.inflight >= max(1, settings.llm_max_queue):
                raise LlmBusy("The model queue is full. Try again in a few seconds.")
            self.waiting += 1
        acquired = False
        try:
            await asyncio.wait_for(sem.acquire(), timeout=max(1.0, settings.llm_queue_timeout))
            acquired = True
        except asyncio.TimeoutError as exc:
            raise LlmBusy(
                "Timed out waiting for the model. It is busy with other prompts.",
                retry_after=10,
            ) from exc
        finally:
            async with self._mu:
                self.waiting = max(0, self.waiting - 1)
                if acquired:
                    self.inflight += 1

    async def release(self) -> None:
        async with self._mu:
            self.inflight = max(0, self.inflight - 1)
        if self._sem is not None:
            self._sem.release()

    def stats(self) -> dict:
        return {
            "inflight": self.inflight,
            "waiting": self.waiting,
            "limit": max(1, settings.resolved_llm_inflight),
            "queue_max": max(1, settings.llm_max_queue),
        }


_gate = Gate()


def stats() -> dict:
    return _gate.stats()


def reset_for_tests(*, inflight: int, queue: int, timeout: float) -> None:
    global _gate
    settings.llm_max_inflight = inflight
    settings.llm_max_queue = queue
    settings.llm_queue_timeout = timeout
    _gate = Gate()


@asynccontextmanager
async def slot():
    await _gate.acquire()
    try:
        yield
    finally:
        await _gate.release()
