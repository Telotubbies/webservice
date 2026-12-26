"""core.bg.spawn keeps a strong ref until the task ends and logs failures
(asyncio holds only weak refs to tasks; a bare ensure_future can vanish and
its exception is never seen)."""

from __future__ import annotations

import asyncio
import logging

from app.core import bg


def test_spawn_holds_ref_until_done_then_releases():
    async def run():
        gate = asyncio.Event()

        async def work():
            await gate.wait()

        t = bg.spawn(work(), name="w")
        assert t in bg._tasks
        gate.set()
        await t
        await asyncio.sleep(0)
        assert t not in bg._tasks

    asyncio.run(run())


def test_spawn_logs_exceptions(caplog):
    async def boom():
        raise ValueError("kaput")

    async def run():
        t = bg.spawn(boom(), name="boom-task")
        await asyncio.gather(t, return_exceptions=True)
        await asyncio.sleep(0)

    with caplog.at_level(logging.ERROR, logger="backend.bg"):
        asyncio.run(run())
    assert any("boom-task" in r.getMessage() for r in caplog.records)
