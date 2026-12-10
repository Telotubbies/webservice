"""RabbitMQ async messaging backbone (Quorum queues, DLX, WS fan-out).

Edge gateways stay on Mosquitto/MQTT (OT standard). This module handles
enterprise backend messaging:
  - `wds.events` (durable topic exchange) for WS fan-out across API replicas
  - `wds.jobs`   (durable direct exchange) for async job dispatch
  - `wds.dlx`    (durable topic exchange) + `wds.dlq` (quorum) for dead letters
  - Quorum work queues with `x-delivery-limit`, `x-message-ttl`, and DLX args

Safe disabled mode: when `RABBITMQ_URL` is unset/empty, every method is a
no-op and `aio_pika` is never imported, so standalone unit/contract tests run
without a broker.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote, urlsplit, urlunsplit
from uuid import UUID, uuid4

log = logging.getLogger("wds.broker")

# --- Topology constants ------------------------------------------------------

EXCHANGE_EVENTS = "wds.events"
EXCHANGE_JOBS = "wds.jobs"
EXCHANGE_DLX = "wds.dlx"

QUEUE_DLQ = "wds.dlq"
QUEUE_JOBS_NOTIFY = "jobs.notify"
QUEUE_JOBS_WEBHOOK = "jobs.webhook"
QUEUE_JOBS_INTEGRATION = "jobs.integration"
QUEUE_JOBS_MODEL_CONVERT = "jobs.model_convert"
QUEUE_TELEMETRY_INGEST = "telemetry.ingest"

DEFAULT_DELIVERY_LIMIT = 5
JOB_MESSAGE_TTL_MS = 86_400_000      # 24 h
TELEMETRY_MESSAGE_TTL_MS = 300_000   # 5 min
DEFAULT_PREFETCH_COUNT = 16


@dataclass(frozen=True)
class QueueSpec:
    name: str
    routing_key: str
    message_ttl_ms: int = JOB_MESSAGE_TTL_MS
    delivery_limit: int = DEFAULT_DELIVERY_LIMIT

    def arguments(self) -> dict[str, Any]:
        return {
            "x-queue-type": "quorum",
            "x-dead-letter-exchange": EXCHANGE_DLX,
            "x-dead-letter-routing-key": f"{self.name}.dead",
            "x-delivery-limit": self.delivery_limit,
            "x-message-ttl": self.message_ttl_ms,
        }


DLQ_ARGUMENTS: dict[str, Any] = {
    "x-queue-type": "quorum",
}

WORK_QUEUES: tuple[QueueSpec, ...] = (
    QueueSpec(QUEUE_JOBS_NOTIFY, QUEUE_JOBS_NOTIFY),
    QueueSpec(QUEUE_JOBS_WEBHOOK, QUEUE_JOBS_WEBHOOK),
    QueueSpec(QUEUE_JOBS_INTEGRATION, QUEUE_JOBS_INTEGRATION),
    QueueSpec(QUEUE_JOBS_MODEL_CONVERT, QUEUE_JOBS_MODEL_CONVERT),
    QueueSpec(
        QUEUE_TELEMETRY_INGEST,
        QUEUE_TELEMETRY_INGEST,
        message_ttl_ms=TELEMETRY_MESSAGE_TTL_MS,
    ),
)

WORK_QUEUE_MAP: dict[str, QueueSpec] = {q.name: q for q in WORK_QUEUES}


class PermanentError(Exception):
    """Non-retryable handler error: nack(requeue=False) straight to DLX."""


MessageHandler = Callable[[dict[str, Any], dict[str, Any]], Awaitable[None]]


def _import_aio_pika():
    import aio_pika  # lazy: disabled mode & unit tests need no broker driver
    return aio_pika


def _read_secret_file(path: str | None) -> str | None:
    if not path:
        return None
    try:
        with open(path, encoding="utf-8") as fh:
            val = fh.read().strip()
            return val or None
    except OSError:
        return None


def resolve_rabbitmq_url(
    url: str | None = None,
    password_file: str | None = None,
) -> str | None:
    """Build the AMQP URL from env/args, injecting password from file if needed.

    Matches the repo's password-less DSN + mounted secret file convention so
    credentials never appear in `docker inspect`.
    """
    raw = (os.environ.get("RABBITMQ_URL") if url is None else url) or ""
    raw = raw.strip()
    if not raw:
        return None

    pw_file = (
        os.environ.get("RABBITMQ_PASSWORD_FILE")
        if password_file is None
        else password_file
    )
    pw = _read_secret_file(pw_file)
    if not pw:
        return raw

    parts = urlsplit(raw)
    if parts.username and parts.password is None and parts.hostname:
        host = f"[{parts.hostname}]" if ":" in parts.hostname else parts.hostname
        port = f":{parts.port}" if parts.port is not None else ""
        netloc = f"{parts.username}:{quote(pw, safe='')}@{host}{port}"
        return urlunsplit((parts.scheme, netloc, parts.path, parts.query, parts.fragment))
    return raw


class ConsumerHandle:
    """Graceful shutdown handle for a running queue consumer."""

    def __init__(
        self,
        queue_name: str,
        consumer_tag: str,
        queue: Any,
        channel: Any,
        idle_event: asyncio.Event,
    ) -> None:
        self.queue_name = queue_name
        self.consumer_tag = consumer_tag
        self._queue = queue
        self._channel = channel
        self._idle_event = idle_event
        self._stopped = False

    async def stop(self, timeout: float = 10.0) -> None:
        if self._stopped:
            return
        self._stopped = True
        try:
            await self._queue.cancel(self.consumer_tag)
        except Exception:  # noqa: BLE001
            log.warning("consumer cancel failed queue=%s", self.queue_name, exc_info=True)
        try:
            await asyncio.wait_for(self._idle_event.wait(), timeout=timeout)
        except asyncio.TimeoutError:
            log.warning("consumer drain timed out queue=%s", self.queue_name)
        try:
            await self._channel.close()
        except Exception:  # noqa: BLE001
            log.warning("consumer channel close failed queue=%s", self.queue_name, exc_info=True)


class Broker:
    """Minimal, production-safe RabbitMQ client with disabled no-op mode."""

    def __init__(self, url: str | None = None) -> None:
        self._url = (url or "").strip() or None
        self._connection: Any = None
        self._pub_channel: Any = None
        self._exchanges: dict[str, Any] = {}
        self._consumers: list[ConsumerHandle] = []

    @classmethod
    def from_env(cls) -> Broker:
        return cls(resolve_rabbitmq_url())

    @property
    def enabled(self) -> bool:
        return self._url is not None

    @property
    def connected(self) -> bool:
        return self._connection is not None and self._pub_channel is not None

    async def connect(self) -> bool:
        """Open a robust connection and confirm-mode publisher channel."""
        if not self.enabled:
            return False
        if self.connected:
            return True
        aio_pika = _import_aio_pika()
        self._connection = await aio_pika.connect_robust(self._url)
        self._pub_channel = await self._connection.channel(publisher_confirms=True)
        return True

    async def declare_topology(self) -> None:
        """Declare exchanges, DLX/DLQ, and all quorum work queues idempotently."""
        if not self.enabled:
            return
        if not self.connected:
            raise RuntimeError("broker is not connected")

        aio_pika = _import_aio_pika()
        ch = self._pub_channel

        events_ex = await ch.declare_exchange(
            EXCHANGE_EVENTS, aio_pika.ExchangeType.TOPIC, durable=True
        )
        jobs_ex = await ch.declare_exchange(
            EXCHANGE_JOBS, aio_pika.ExchangeType.DIRECT, durable=True
        )
        dlx_ex = await ch.declare_exchange(
            EXCHANGE_DLX, aio_pika.ExchangeType.TOPIC, durable=True
        )
        self._exchanges = {
            EXCHANGE_EVENTS: events_ex,
            EXCHANGE_JOBS: jobs_ex,
            EXCHANGE_DLX: dlx_ex,
        }

        dlq = await ch.declare_queue(QUEUE_DLQ, durable=True, arguments=dict(DLQ_ARGUMENTS))
        await dlq.bind(dlx_ex, routing_key="#")

        for spec in WORK_QUEUES:
            q = await ch.declare_queue(spec.name, durable=True, arguments=spec.arguments())
            await q.bind(jobs_ex, routing_key=spec.routing_key)

    async def publish(
        self,
        exchange_name: str,
        routing_key: str,
        payload: dict[str, Any],
        *,
        org_id: str | UUID | None = None,
        correlation_id: str | None = None,
        headers: dict[str, Any] | None = None,
        persistent: bool = True,
    ) -> bool:
        """Serialize JSON payload and publish with confirm mode + tracing headers."""
        if not self.enabled:
            return False
        if not self.connected:
            raise RuntimeError("broker is not connected")

        aio_pika = _import_aio_pika()
        exchange = self._exchanges.get(exchange_name)
        if exchange is None:
            exchange = await self._pub_channel.get_exchange(exchange_name, ensure=False)
            self._exchanges[exchange_name] = exchange

        corr_id = correlation_id or str(uuid4())
        msg_headers: dict[str, Any] = dict(headers) if headers else {}
        msg_headers["correlation_id"] = corr_id
        if org_id is not None:
            msg_headers["org_id"] = str(org_id)

        body = json.dumps(payload, default=str, separators=(",", ":")).encode("utf-8")
        delivery_mode = (
            aio_pika.DeliveryMode.PERSISTENT
            if persistent
            else aio_pika.DeliveryMode.NOT_PERSISTENT
        )
        message = aio_pika.Message(
            body=body,
            content_type="application/json",
            delivery_mode=delivery_mode,
            correlation_id=corr_id,
            headers=msg_headers,
        )
        await exchange.publish(message, routing_key=routing_key)
        return True

    async def publish_job(
        self,
        queue_name: str,
        payload: dict[str, Any],
        *,
        org_id: str | UUID | None = None,
        correlation_id: str | None = None,
        headers: dict[str, Any] | None = None,
    ) -> bool:
        """Publish a persistent job message to `wds.jobs`."""
        return await self.publish(
            EXCHANGE_JOBS,
            queue_name,
            payload,
            org_id=org_id,
            correlation_id=correlation_id,
            headers=headers,
            persistent=True,
        )

    async def publish_event(
        self,
        routing_key: str,
        payload: dict[str, Any],
        *,
        org_id: str | UUID | None = None,
        correlation_id: str | None = None,
        headers: dict[str, Any] | None = None,
    ) -> bool:
        """Publish a real-time fan-out event to `wds.events`."""
        return await self.publish(
            EXCHANGE_EVENTS,
            routing_key,
            payload,
            org_id=org_id,
            correlation_id=correlation_id,
            headers=headers,
            persistent=False,
        )

    async def consume(
        self,
        queue_name: str,
        handler: MessageHandler,
        *,
        prefetch_count: int = DEFAULT_PREFETCH_COUNT,
        permanent_errors: tuple[type[BaseException], ...] = (
            PermanentError,
            ValueError,
            KeyError,
        ),
    ) -> ConsumerHandle | None:
        """Start a QoS-bounded consumer with manual ack/nack and DLX routing.

        - Success: `ack()`
        - Invalid JSON or `permanent_errors`: `nack(requeue=False)` -> `wds.dlx`
        - Other exceptions: `nack(requeue=True)` -> retried up to `x-delivery-limit`
        """
        if not self.enabled:
            return None
        if not self.connected:
            raise RuntimeError("broker is not connected")

        channel = await self._connection.channel()
        await channel.set_qos(prefetch_count=prefetch_count)
        queue = await channel.get_queue(queue_name, ensure=False)

        in_flight = 0
        idle_event = asyncio.Event()
        idle_event.set()

        async def _on_message(message: Any) -> None:
            nonlocal in_flight
            in_flight += 1
            idle_event.clear()
            try:
                try:
                    raw = json.loads(message.body.decode("utf-8"))
                    if not isinstance(raw, dict):
                        raise ValueError("message payload must be a JSON object")
                except (UnicodeDecodeError, json.JSONDecodeError, ValueError) as exc:
                    log.warning("dead-lettering malformed message queue=%s err=%s", queue_name, exc)
                    await message.nack(requeue=False)
                    return

                hdrs = dict(getattr(message, "headers", None) or {})
                if "correlation_id" not in hdrs and getattr(message, "correlation_id", None):
                    hdrs["correlation_id"] = message.correlation_id

                try:
                    await handler(raw, hdrs)
                except permanent_errors as exc:
                    log.warning(
                        "dead-lettering permanent error queue=%s corr=%s err=%s",
                        queue_name,
                        hdrs.get("correlation_id"),
                        exc,
                    )
                    await message.nack(requeue=False)
                except Exception:  # noqa: BLE001
                    log.exception(
                        "requeuing transient error queue=%s corr=%s",
                        queue_name,
                        hdrs.get("correlation_id"),
                    )
                    await message.nack(requeue=True)
                else:
                    await message.ack()
            finally:
                in_flight -= 1
                if in_flight == 0:
                    idle_event.set()

        consumer_tag = await queue.consume(_on_message, no_ack=False)
        handle = ConsumerHandle(queue_name, consumer_tag, queue, channel, idle_event)
        self._consumers.append(handle)
        return handle

    async def close(self, timeout: float = 10.0) -> None:
        """Gracefully cancel all consumers, then close publisher channel and connection."""
        for handle in list(self._consumers):
            await handle.stop(timeout=timeout)
        self._consumers.clear()
        self._exchanges.clear()

        if self._pub_channel is not None:
            try:
                await self._pub_channel.close()
            except Exception:  # noqa: BLE001
                log.warning("publisher channel close failed", exc_info=True)
            self._pub_channel = None

        if self._connection is not None:
            try:
                await self._connection.close()
            except Exception:  # noqa: BLE001
                log.warning("broker connection close failed", exc_info=True)
            self._connection = None
