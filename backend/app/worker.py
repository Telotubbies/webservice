"""Standalone worker process entrypoint (MQTT ingest, dynsec, job consumers).

Run with: ``python -m app.worker``
"""

from __future__ import annotations

import asyncio

from .runtime.runner import run_headless


def main() -> None:
    asyncio.run(run_headless("worker"))


if __name__ == "__main__":
    main()
