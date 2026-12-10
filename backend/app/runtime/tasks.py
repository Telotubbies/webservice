"""Role-partitioned background asyncio tasks (30 tasks across api, worker, scheduler).

Each task is declared once in ``TASK_SPECS`` with its owning role:
- ``api``: process-local cache/WS listeners & health watchdog (4 tasks)
- ``worker``: MQTT ingest, dynsec reconciler, reactive listeners, spool & job consumers (11 tasks)
- ``scheduler``: periodic rollups, sweeps, retention, syncs, reports & insights (15 tasks)

Running ``all`` starts all 30 tasks identically to the legacy monolithic lifespan.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
from collections.abc import Callable, Coroutine
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from ..alarming import notify
from ..alarming.alarms import rules_notify_listener
from ..core import config, jobs
from ..core.broker import EXCHANGE_EVENTS
from ..datasources.routes import tags_notify_listener
from ..iam.security import authz_listener, authz_sweep
from ..integration import dispatcher as integration_dispatcher
from ..integration import summary as integration_summary
from ..integration.routes import sync_odoo_all
from ..lifecycle import policy as lifecycle_policy
from ..production import rollup
from ..production.ingest import flush_history as _flush_history
from ..production.oee import downtime_sweep
from ..production.reports import report_sweep
from ..tenancy import plans, workers
from ..vision import models as vision_models
from .ingest import ingest_worker
from .roles import ProcessRole, TaskRole, role_includes

if TYPE_CHECKING:
    from .state import State

log = logging.getLogger("backend.main")


async def _prune_jobs(st: State) -> None:
    async with st.pools.system.acquire() as conn:
        await jobs.prune(conn)


async def _every(seconds: float, fn, name: str) -> None:
    while True:
        await asyncio.sleep(seconds)
        try:
            await fn()
        except Exception:  # noqa: BLE001
            log.exception(f"{name} failed")


async def health_watchdog(st: State) -> None:
    last = None
    while True:
        await asyncio.sleep(config.HEALTH_WATCHDOG_S)
        ev = st.health_event()
        cur = (ev["mqtt"], ev["edge"])
        if cur != last:
            last = cur
            # shim-org event (v1 edge + broker reachability)
            st.ws.broadcast(ev, org_id=config.V1_ORG_ID)


@dataclass(frozen=True)
class TaskSpec:
    name: str
    role: TaskRole
    factory: Callable[[State], Coroutine[Any, Any, Any]]


TASK_SPECS: tuple[TaskSpec, ...] = (
    # --- api (4): WS/authz/registry local listeners & health watchdog ---
    TaskSpec("health_watchdog", "api", lambda st: health_watchdog(st)),
    # wds_authz NOTIFY -> <=5s revocation (backchannel logout, disabled users,
    # membership changes) + missed-NOTIFY backstop sweep (v4 T5/T14, ADR-12 §7)
    TaskSpec("authz_listener", "api", lambda st: authz_listener(st.auth)),
    TaskSpec("authz_sweep", "api", lambda st: authz_sweep(st.auth, config.AUTHZ_SWEEP_S)),
    # wds_tags NOTIFY -> registry refresh on data-source/tag CRUD (spec 5.6)
    TaskSpec("tags_notify_listener", "api", lambda st: tags_notify_listener(st.registry, st.pools)),

    # --- worker (11): MQTT ingest, dynsec reconciler, reactive listeners & job consumers ---
    TaskSpec("ingest_worker", "worker", lambda st: ingest_worker(st)),
    TaskSpec("dynsec_reconciler", "worker", lambda st: st.reconciler.run_forever()),
    TaskSpec("derived_engine", "worker", lambda st: st.derived.run_forever()),
    TaskSpec(
        "history_flush",
        "worker",
        lambda st: _every(config.HISTORY_FLUSH_S, lambda: _flush_history(st), "history flush"),
    ),
    # alarm_rules_changed NOTIFY -> rule reload without restart (v4 T10)
    TaskSpec("rules_notify_listener", "worker", lambda st: rules_notify_listener(st.alarms)),
    # wds_cfg NOTIFY -> push edge config over MQTT (spec 5.4)
    TaskSpec("cfg_publisher", "worker", lambda st: st.cfgpub.start()),
    # converter spool -> model versions (plan M1-04)
    TaskSpec("vision_models_ingest", "worker", lambda st: vision_models.ingest_loop(st.pools)),
    # integration outbox delivery (signed, retried, dead-lettered)
    TaskSpec(
        "integration_dispatch",
        "worker",
        lambda st: _every(
            config.INTEGRATION_DISPATCH_S,
            lambda: integration_dispatcher.dispatch_due(st.pools),
            "integration dispatch",
        ),
    ),
    # notifications delivery retries
    TaskSpec(
        "notify_jobs",
        "worker",
        lambda st: _every(
            config.NOTIFY_POLL_S,
            lambda: notify.notify_jobs_worker(st),
            "notify jobs",
        ),
    ),
    # generic job runner (exports, webhook delivery)
    TaskSpec(
        "job_runner",
        "worker",
        lambda st: _every(config.JOBS_WORKER_S, lambda: workers.job_runner(st), "job runner"),
    ),
    TaskSpec(
        "webhook_sweep",
        "worker",
        lambda st: _every(
            config.WEBHOOK_SWEEP_S,
            lambda: workers.webhook_sweep(st),
            "webhook sweep",
        ),
    ),

    # --- scheduler (15): periodic rollups, sweeps, retention, syncs & reports ---
    # per-org plan retention replaces the single global window (6.2)
    TaskSpec(
        "retention_prune",
        "scheduler",
        lambda st: _every(
            config.HISTORY_PRUNE_S,
            lambda: plans.retention_prune(st.pools),
            "retention prune",
        ),
    ),
    # integration: close shift/hour totals
    TaskSpec(
        "integration_summaries",
        "scheduler",
        lambda st: _every(
            config.INTEGRATION_SUMMARY_S,
            lambda: integration_summary.close_periods(st.pools),
            "integration summaries",
        ),
    ),
    TaskSpec(
        "lifecycle_retention_sweep",
        "scheduler",
        lambda st: _every(
            config.LIFECYCLE_SWEEP_S,
            lambda: lifecycle_policy.retention_sweep(st.pools),
            "retention sweep",
        ),
    ),
    TaskSpec(
        "odoo_sync",
        "scheduler",
        lambda st: _every(config.ODOO_SYNC_S, lambda: sync_odoo_all(st.pools), "odoo sync"),
    ),
    # historian: rollups every minute, next months' partitions daily
    TaskSpec(
        "rollup_refresh",
        "scheduler",
        lambda st: _every(
            config.ROLLUP_REFRESH_S,
            lambda: rollup.refresh_all(st.pools),
            "rollup refresh",
        ),
    ),
    TaskSpec(
        "history_partitions",
        "scheduler",
        lambda st: _every(
            86400.0,
            lambda: rollup.ensure_partitions(st.pools),
            "history partitions",
        ),
    ),
    # finished/dead queue rows pruning
    TaskSpec(
        "jobs_prune",
        "scheduler",
        lambda st: _every(86400.0, lambda: _prune_jobs(st), "jobs prune"),
    ),
    TaskSpec(
        "stale_rule_sweep",
        "scheduler",
        lambda st: _every(
            config.STALE_RULE_CHECK_S,
            st.alarms.sweep_stale,
            "stale-rule sweep",
        ),
    ),
    TaskSpec("insights_engine", "scheduler", lambda st: st.insights.run_forever()),
    TaskSpec(
        "escalation_sweep",
        "scheduler",
        lambda st: _every(
            config.ESCALATE_SWEEP_S,
            lambda: notify.escalate_sweep(st),
            "escalation sweep",
        ),
    ),
    TaskSpec(
        "shelve_sweep",
        "scheduler",
        lambda st: _every(
            config.SHELVE_SWEEP_S,
            lambda: notify.shelve_sweep(st),
            "shelve sweep",
        ),
    ),
    TaskSpec(
        "vision_alarm_sweep",
        "scheduler",
        lambda st: _every(
            config.VISION_ALARM_SWEEP_S,
            lambda: notify.vision_alarm_sweep(st),
            "vision alarms",
        ),
    ),
    TaskSpec(
        "expired_exports_sweep",
        "scheduler",
        lambda st: _every(
            config.EXPORT_SWEEP_S,
            lambda: workers.expired_exports_sweep(st),
            "expired exports",
        ),
    ),
    # production KPIs: stop detection + scheduled reports
    TaskSpec(
        "downtime_sweep",
        "scheduler",
        lambda st: _every(60, lambda: downtime_sweep(st.pools), "downtime sweep"),
    ),
    TaskSpec(
        "report_sweep",
        "scheduler",
        lambda st: _every(60, lambda: report_sweep(st.pools, broker=st.broker), "report sweep"),
    ),
)


WS_FANOUT_ROUTING_KEY = "org.#"


async def ws_fanout_consumer(st: State) -> None:
    """Subscribe an API replica to `wds.events` (`org.#`) via an exclusive auto-delete queue."""
    broker = getattr(st, "broker", None)
    if broker is None or not broker.enabled or not broker.connected:
        return

    channel = await broker._connection.channel()
    consumer_tag: str | None = None
    queue = None
    try:
        exchange = await channel.get_exchange(EXCHANGE_EVENTS, ensure=False)
        queue_name = f"ws.fanout.{st.ws.instance_id}"
        queue = await channel.declare_queue(
            queue_name,
            durable=False,
            exclusive=True,
            auto_delete=True,
        )
        await queue.bind(exchange, routing_key=WS_FANOUT_ROUTING_KEY)

        async def _on_message(message: Any) -> None:
            try:
                raw = json.loads(message.body.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                log.warning("ws fan-out dropped malformed json: %s", exc)
                return
            if not isinstance(raw, dict):
                log.warning("ws fan-out dropped non-object payload")
                return
            st.ws.handle_fanout_message(raw)

        consumer_tag = await queue.consume(_on_message, no_ack=True)
        await asyncio.Future()
    except asyncio.CancelledError:
        raise
    finally:
        if queue is not None and consumer_tag is not None:
            try:
                await queue.cancel(consumer_tag)
            except Exception:  # noqa: BLE001
                log.warning("ws fan-out consumer cancel failed", exc_info=True)
        try:
            await channel.close()
        except Exception:  # noqa: BLE001
            log.warning("ws fan-out channel close failed", exc_info=True)


def tasks_for_role(role: ProcessRole) -> tuple[TaskSpec, ...]:
    """Return the task specs that belong to ``role`` (all 30 for ``all``)."""
    return tuple(spec for spec in TASK_SPECS if role_includes(role, spec.role))


def start_role_tasks(st: State, role: ProcessRole) -> list[asyncio.Task]:
    """Spawn asyncio tasks for ``role``."""
    tasks = [
        asyncio.create_task(spec.factory(st), name=spec.name)
        for spec in tasks_for_role(role)
    ]
    broker = getattr(st, "broker", None)
    if role == "api" and broker is not None and broker.enabled:
        tasks.append(
            asyncio.create_task(ws_fanout_consumer(st), name="ws_fanout_consumer")
        )
    return tasks


async def stop_tasks(tasks: list[asyncio.Task]) -> None:
    """Cancel and await all running background tasks cleanly."""
    for t in tasks:
        t.cancel()
    for t in tasks:
        with contextlib.suppress(asyncio.CancelledError):
            await t
