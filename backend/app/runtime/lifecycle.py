"""Shared startup/shutdown lifecycle for API, worker, scheduler, and all-in-one processes."""

from __future__ import annotations

import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI

from ..core import config
from ..core.job_consumers import run_job_consumers
from ..core.observability import RUNTIME
from ..db.pool import create_pools
from ..ops.seed import seed
from ..production import rollup
from ..production.ingest import flush_history as _flush_history
from .roles import (
    ProcessRole,
    needs_dynsec,
    needs_mqtt,
    resolve_role,
    role_includes,
    runs_partitions_on_boot,
    runs_reconcile_on_boot,
)
from .state import State, setup_logging
from .tasks import start_role_tasks, stop_tasks

log = logging.getLogger("backend.main")


async def boot_runtime(role: ProcessRole) -> tuple[State, list[asyncio.Task]]:
    """Initialize DB pools, role-scoped runtime clients, and background tasks."""
    setup_logging()
    # Prod fail-fast lives in config.py at import (v4 T7) — reaching boot
    # means the env already passed: no missing required vars, no dev-default
    # secrets, OIDC endpoints explicit, dev tokens don't exist.
    pools = await create_pools()
    if config.APP_ENV == "dev":
        await seed(pools)
    st = State(pools)
    RUNTIME.bind(st)  # /metrics runtime collector (v4 T8)
    broker = getattr(st, "broker", None)
    if broker is not None and broker.enabled:
        await broker.connect()
        await broker.declare_topology()
    if hasattr(st.ws, "configure_fanout"):
        st.ws.configure_fanout(
            broker, role, instance_id=getattr(st, "instance_id", None)
        )
    await st.registry.refresh()
    if role_includes(role, "worker") or role_includes(role, "scheduler"):
        await st.alarms.load_rules()

    loop = asyncio.get_running_loop()
    if needs_dynsec(role):
        # svc-dynsec-admin comes up first so the reconciler's initial pass can
        # mint svc-backend + edge clients BEFORE ingest connects (doc 17 §6).
        st.dynsec.start(loop)
        for _ in range(200):
            if st.dynsec.connected:
                break
            await asyncio.sleep(0.1)
        if runs_reconcile_on_boot(role):
            try:
                await asyncio.wait_for(st.reconciler.reconcile(), timeout=15.0)
            except Exception:  # noqa: BLE001 — reconcile retries on its own cadence
                log.exception("initial dynsec reconcile failed — continuing")

    if needs_mqtt(role):
        if role_includes(role, "api"):
            st.mqtt.on_state_change = lambda connected: st.ws.broadcast(
                st.health_event(), org_id=config.V1_ORG_ID
            )
        st.mqtt.start(loop)

    if runs_reconcile_on_boot(role):
        await st.commands.sweep_interrupted()  # I9 before accepting traffic

    if runs_partitions_on_boot(role):
        try:  # ingest/rollups must find the month's partition on the first sample
            await rollup.ensure_partitions(st.pools)
        except Exception:  # noqa: BLE001 — rows fall into the default partition meanwhile
            log.exception("initial history partitions failed — continuing")

    tasks = start_role_tasks(st, role)
    if role_includes(role, "worker") and broker is not None and broker.enabled:
        st._job_consumers = await run_job_consumers(st)
    log.info(
        "backend started",
        extra={
            "role": role,
            "tasks": len(tasks),
            "org_id": str(config.V1_ORG_ID),
            "site": config.V1_SITE_CODE,
        },
    )
    return st, tasks


async def shutdown_runtime(
    st: State, tasks: list[asyncio.Task], role: ProcessRole
) -> None:
    """Stop background tasks, flush buffers, and close network/DB clients."""
    await stop_tasks(tasks)
    if needs_mqtt(role):
        await st.commands.shutdown()
    if role_includes(role, "worker"):
        with contextlib.suppress(Exception):
            await _flush_history(st)
    if needs_mqtt(role):
        st.mqtt.stop()
    if needs_dynsec(role):
        st.dynsec.stop()
    if hasattr(st.ws, "drain_fanout"):
        await st.ws.drain_fanout()
    for handle in getattr(st, "_job_consumers", ()):
        with contextlib.suppress(Exception):
            await handle.close()
    broker = getattr(st, "broker", None)
    if broker is not None and broker.enabled:
        await broker.close()
    await st.pools.close()


def build_lifespan(role: ProcessRole | None = None):
    """Create a FastAPI lifespan context manager for the configured process role."""

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        active_role = resolve_role(role)
        st, tasks = await boot_runtime(active_role)
        app.state.st = st
        app.state.process_role = active_role
        try:
            yield
        finally:
            await shutdown_runtime(st, tasks, active_role)

    return lifespan
