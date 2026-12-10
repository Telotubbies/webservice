"""Standalone scheduler process entrypoint (rollups, sweeps, retention, syncs).

Run with: ``python -m app.scheduler``
"""

from __future__ import annotations

import asyncio

from .runtime.runner import run_headless


def main() -> None:
    asyncio.run(run_headless("scheduler"))


if __name__ == "__main__":
    main()
