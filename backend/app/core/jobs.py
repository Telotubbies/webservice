"""Internal job queue — one row per unit of background work (roadmap §12).

Producers call `enqueue` inside tenant_tx (or as wds_system for org-less
jobs). There is no central handler registry: each feature polls the kinds
it owns with `claim_due` from a loop scheduled by main.py's `_every`, then
calls `complete` or `fail` inside the same transaction as its side effects
where that is practical.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Sequence
from datetime import datetime, timezone
from typing import Any

from .broker import (
    QUEUE_JOBS_INTEGRATION,
    QUEUE_JOBS_MODEL_CONVERT,
    QUEUE_JOBS_NOTIFY,
    QUEUE_JOBS_WEBHOOK,
)

log = logging.getLogger("wds.jobs")

KIND_TO_QUEUE: dict[str, str] = {
    "notify_send": QUEUE_JOBS_NOTIFY,
    "send_email": QUEUE_JOBS_NOTIFY,
    "webhook": QUEUE_JOBS_WEBHOOK,
    "webhook_deliver": QUEUE_JOBS_WEBHOOK,
    "integration": QUEUE_JOBS_INTEGRATION,
    "integration_dispatch": QUEUE_JOBS_INTEGRATION,
    "model_convert": QUEUE_JOBS_MODEL_CONVERT,
}


def queue_for_kind(kind: str) -> str | None:
    """Return the RabbitMQ quorum queue name for a job kind, or None if unmapped."""
    if not isinstance(kind, str):
        return None
    return KIND_TO_QUEUE.get(kind)


async def dispatch_job_hint(
    broker: Any,
    job_id: Any,
    kind: str,
    *,
    org_id: Any = None,
    correlation_id: str | None = None,
) -> bool:
    """Publish a lightweight post-commit wake hint to `wds.jobs`.

    Safe no-op when `broker` is None/disabled or `kind` is unmapped. If the
    broker publish fails transiently, logs a warning and returns False so the
    committed Postgres `jobs` row is still picked up by DB polling.
    """
    if broker is None or not getattr(broker, "enabled", False):
        return False
    queue = queue_for_kind(kind)
    if queue is None:
        log.warning("unmapped job kind for broker dispatch kind=%s job_id=%s", kind, job_id)
        return False

    payload: dict[str, Any] = {
        "job_id": str(job_id),
        "kind": kind,
        "org_id": str(org_id) if org_id is not None else None,
    }
    try:
        return bool(
            await broker.publish_job(
                queue,
                payload,
                org_id=org_id,
                correlation_id=correlation_id,
            )
        )
    except Exception as exc:  # noqa: BLE001 — Postgres outbox remains durable fallback
        log.warning(
            "broker job hint publish failed; falling back to DB polling "
            "queue=%s kind=%s job_id=%s err=%s",
            queue,
            kind,
            job_id,
            type(exc).__name__,
        )
        return False


async def enqueue(conn, kind: str, payload: dict, *, org_id=None,
                  run_at: datetime | None = None, max_attempts: int = 5):
    return await conn.fetchval(
        "INSERT INTO jobs (org_id, kind, payload, run_at, max_attempts)"
        " VALUES ($1, $2, $3, $4, $5) RETURNING id",
        org_id, kind, json.dumps(payload),
        run_at or datetime.now(timezone.utc), max_attempts)


_CLAIM = """
UPDATE jobs SET status='running', attempts=attempts+1, locked_at=now()
WHERE id IN (
  SELECT id FROM jobs
  WHERE status='pending' AND kind=ANY($1::text[]) AND run_at<=now()
  ORDER BY run_at LIMIT $2 FOR UPDATE SKIP LOCKED)
RETURNING *
"""


async def claim_due(conn, kinds: Sequence[str], limit: int = 10):
    """Atomically take due jobs of the given kinds. Caller holds the tx."""
    return await conn.fetch(_CLAIM, list(kinds), limit)


async def reap_stuck(conn) -> int:
    """Requeue 'running' jobs whose claim is >10min old (the worker crashed
    or lost the row). attempts is kept — the retry budget is spent by real
    failures, not by the reaper. Returns rows requeued."""
    tag = await conn.execute(
        "UPDATE jobs SET status='pending', locked_at=NULL"
        " WHERE status='running'"
        " AND locked_at < now() - interval '10 minutes'")
    return int(tag.split()[-1])


async def prune(conn, *, days: int = 30) -> int:
    """Drop terminal jobs older than `days` (retention). done_at is only set
    by complete(); dead jobs fall back to created_at. System pool only."""
    tag = await conn.execute(
        "DELETE FROM jobs WHERE status IN ('done','dead')"
        " AND COALESCE(done_at, created_at)"
        "     < now() - ($1 || ' days')::interval", str(days))
    return int(tag.split()[-1])


async def complete(conn, job_id) -> None:
    await conn.execute(
        "UPDATE jobs SET status='done', done_at=now(), locked_at=NULL"
        " WHERE id=$1", job_id)


async def fail(conn, job_id, error, *, retry_in_s: int = 60) -> None:
    """Retry with linear backoff; the job goes 'dead' after max_attempts."""
    await conn.execute("""
UPDATE jobs SET
  status = CASE WHEN attempts >= max_attempts THEN 'dead' ELSE 'pending' END,
  locked_at = NULL,
  last_error = $2,
  run_at = CASE WHEN attempts >= max_attempts THEN run_at
                ELSE now() + ($3 * attempts || ' seconds')::interval END
WHERE id = $1""", job_id, str(error)[:4000], retry_in_s)
