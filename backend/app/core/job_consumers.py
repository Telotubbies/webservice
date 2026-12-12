"""RabbitMQ quorum-queue consumers for Postgres-backed background jobs.

Postgres `jobs` (and outbox/spool tables) remain the durable source of truth.
Each consumer receives lightweight wake hints `{job_id, kind, org_id}` from
`wds.jobs` and triggers the existing feature worker on arrival. When
`RABBITMQ_URL` is unset (`not st.broker.enabled`), `run_job_consumers` is a
clean no-op and existing DB polling loops handle all due work.
"""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from typing import Any

from .broker import (
    DEFAULT_PREFETCH_COUNT,
    QUEUE_JOBS_INTEGRATION,
    QUEUE_JOBS_MODEL_CONVERT,
    QUEUE_JOBS_NOTIFY,
    QUEUE_JOBS_WEBHOOK,
    ConsumerHandle,
    PermanentError,
)
from .jobs import queue_for_kind

log = logging.getLogger("wds.job_consumers")

JobRunner = Callable[[Any, dict[str, Any], dict[str, Any]], Awaitable[None]]


def _validate_hint(payload: dict[str, Any], expected_queue: str) -> None:
    """Validate wake-hint envelope; raise PermanentError so broker dead-letters it."""
    if not isinstance(payload, dict):
        raise PermanentError("job hint payload must be a JSON object")

    job_id = payload.get("job_id")
    if job_id is None or isinstance(job_id, bool) or not str(job_id).strip():
        raise PermanentError("missing or invalid job_id")

    kind = payload.get("kind")
    if not isinstance(kind, str) or not kind.strip():
        raise PermanentError("missing or invalid kind")

    routed_queue = queue_for_kind(kind)
    if routed_queue != expected_queue:
        raise PermanentError(
            f"job kind {kind!r} does not belong to queue {expected_queue!r}"
        )

    org_id = payload.get("org_id")
    if org_id is not None and (not isinstance(org_id, str) or not org_id.strip()):
        raise PermanentError("invalid org_id")


async def _run_notify(st: Any, payload: dict[str, Any], headers: dict[str, Any]) -> None:
    from ..alarming import notify

    await notify.notify_jobs_worker(st)


async def _run_webhook(st: Any, payload: dict[str, Any], headers: dict[str, Any]) -> None:
    from ..tenancy import workers

    await workers.job_runner(st)


async def _run_integration(st: Any, payload: dict[str, Any], headers: dict[str, Any]) -> None:
    from ..integration import dispatcher as integration_dispatcher

    await integration_dispatcher.dispatch_due(st.pools)


async def _run_model_convert(st: Any, payload: dict[str, Any], headers: dict[str, Any]) -> None:
    from ..vision import models as vision_models

    await vision_models.ingest_once(st.pools)


JOB_QUEUE_RUNNERS: tuple[tuple[str, JobRunner], ...] = (
    (QUEUE_JOBS_NOTIFY, _run_notify),
    (QUEUE_JOBS_WEBHOOK, _run_webhook),
    (QUEUE_JOBS_INTEGRATION, _run_integration),
    (QUEUE_JOBS_MODEL_CONVERT, _run_model_convert),
)


def _make_handler(queue_name: str, runner: JobRunner, st: Any):
    async def _handler(payload: dict[str, Any], headers: dict[str, Any]) -> None:
        _validate_hint(payload, queue_name)
        await runner(st, payload, headers)

    return _handler


async def run_job_consumers(
    st: Any,
    *,
    prefetch_count: int = DEFAULT_PREFETCH_COUNT,
) -> list[ConsumerHandle]:
    """Attach consumers for all four job quorum queues when broker is enabled.

    Returns an empty list cleanly when `st.broker` is missing or disabled.
    """
    broker = getattr(st, "broker", None)
    if broker is None or not broker.enabled:
        return []

    handles: list[ConsumerHandle] = []
    for queue_name, runner in JOB_QUEUE_RUNNERS:
        handle = await broker.consume(
            queue_name,
            _make_handler(queue_name, runner, st),
            prefetch_count=prefetch_count,
        )
        if handle is not None:
            handles.append(handle)
    return handles
