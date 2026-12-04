"""Concurrent prompts share one model slot and queue instead of overlapping."""
import asyncio

import pytest

from app import llm_gate
from app.llm_gate import LlmBusy, slot


@pytest.fixture(autouse=True)
def _reset():
    llm_gate.reset_for_tests(inflight=1, queue=4, timeout=2)
    yield
    llm_gate.reset_for_tests(inflight=1, queue=32, timeout=600)


def test_one_slot_runs_prompts_one_at_a_time():
    async def main():
        order: list[tuple[str, int]] = []

        async def work(n: int) -> None:
            async with slot():
                order.append(("start", n))
                await asyncio.sleep(0.05)
                order.append(("end", n))

        await asyncio.gather(work(1), work(2))
        # Whichever request won the slot finishes before the other starts.
        assert [kind for kind, _ in order] == ["start", "end", "start", "end"]
        assert order[0][1] == order[1][1]
        assert order[2][1] == order[3][1]

    asyncio.run(main())


def test_queue_full_fails_fast():
    async def main():
        llm_gate.reset_for_tests(inflight=1, queue=1, timeout=2)
        async with slot():
            with pytest.raises(LlmBusy):
                async with slot():
                    pass

    asyncio.run(main())


def test_waiter_runs_after_the_holder_finishes():
    async def main():
        llm_gate.reset_for_tests(inflight=1, queue=4, timeout=2)
        started = asyncio.Event()

        async def hold() -> None:
            async with slot():
                started.set()
                await asyncio.sleep(0.05)

        async def follow() -> str:
            await started.wait()
            async with slot():
                return "ok"

        _, result = await asyncio.gather(hold(), follow())
        assert result == "ok"
        assert llm_gate.stats()["inflight"] == 0

    asyncio.run(main())
