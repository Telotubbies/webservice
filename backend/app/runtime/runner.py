"""Headless process runner for standalone worker and scheduler roles.

Usage:
    python -m app.runtime.runner --role worker
    python -m app.runtime.runner --role scheduler
    python -m app.worker
    python -m app.scheduler
"""

from __future__ import annotations

import argparse
import asyncio
import signal

from .lifecycle import boot_runtime, shutdown_runtime
from .roles import ProcessRole, resolve_role


async def run_headless(role: ProcessRole) -> None:
    """Boot a non-HTTP process role and run until SIGINT/SIGTERM."""
    active_role = resolve_role(role)
    if active_role == "api":
        raise ValueError("api role serves HTTP/WS; run with uvicorn app.main:app")

    st, tasks = await boot_runtime(active_role)
    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except (NotImplementedError, RuntimeError):
            # Windows ProactorEventLoop does not implement add_signal_handler
            signal.signal(sig, lambda *_args: loop.call_soon_threadsafe(stop_event.set))

    try:
        await stop_event.wait()
    finally:
        await shutdown_runtime(st, tasks, active_role)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Run a WDS headless backend role.")
    parser.add_argument(
        "--role",
        choices=("worker", "scheduler"),
        default=None,
        help="Process role to run (defaults to WDS_PROCESS_ROLE).",
    )
    args = parser.parse_args(argv)
    role = resolve_role(args.role)
    asyncio.run(run_headless(role))


if __name__ == "__main__":
    main()
