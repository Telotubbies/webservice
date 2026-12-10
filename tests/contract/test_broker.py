"""Contract tests for backend/app/core/broker.py (RabbitMQ topology, pub/sub, DLX, disabled mode)."""

from __future__ import annotations

import asyncio
import json
import sys
from dataclasses import dataclass
from enum import Enum
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from uuid import uuid4

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))

from app.core import broker as broker_mod  # noqa: E402
from app.core.broker import (  # noqa: E402
    Broker,
    DLQ_ARGUMENTS,
    EXCHANGE_DLX,
    EXCHANGE_EVENTS,
    EXCHANGE_JOBS,
    JOB_MESSAGE_TTL_MS,
    PermanentError,
    QUEUE_DLQ,
    QUEUE_JOBS_INTEGRATION,
    QUEUE_JOBS_MODEL_CONVERT,
    QUEUE_JOBS_NOTIFY,
    QUEUE_JOBS_WEBHOOK,
    QUEUE_TELEMETRY_INGEST,
    TELEMETRY_MESSAGE_TTL_MS,
    WORK_QUEUE_MAP,
    WORK_QUEUES,
    resolve_rabbitmq_url,
)


# --- Lightweight aio-pika test doubles ---------------------------------------

class _FakeExchangeType(Enum):
    DIRECT = "direct"
    TOPIC = "topic"


class _FakeDeliveryMode(Enum):
    NOT_PERSISTENT = 1
    PERSISTENT = 2


@dataclass
class _FakeMessage:
    body: bytes
    content_type: str | None = None
    delivery_mode: Any = None
    correlation_id: str | None = None
    headers: dict[str, Any] | None = None


class _FakeIncomingMessage:
    def __init__(
        self,
        body: bytes,
        *,
        headers: dict[str, Any] | None = None,
        correlation_id: str | None = None,
    ) -> None:
        self.body = body
        self.headers = headers
        self.correlation_id = correlation_id
        self.acked = False
        self.nacked: list[bool] = []

    async def ack(self) -> None:
        self.acked = True

    async def nack(self, *, requeue: bool = True) -> None:
        self.nacked.append(requeue)


class _FakeExchange:
    def __init__(self, name: str, ex_type: Any, durable: bool) -> None:
        self.name = name
        self.ex_type = ex_type
        self.durable = durable
        self.published: list[tuple[_FakeMessage, str]] = []

    async def publish(self, message: _FakeMessage, *, routing_key: str) -> None:
        self.published.append((message, routing_key))


class _FakeQueue:
    def __init__(self, name: str, durable: bool = True, arguments: dict[str, Any] | None = None) -> None:
        self.name = name
        self.durable = durable
        self.arguments = arguments or {}
        self.bindings: list[tuple[str, str]] = []
        self.callback = None
        self.no_ack: bool | None = None
        self.cancelled_tags: list[str] = []

    async def bind(self, exchange: _FakeExchange, *, routing_key: str) -> None:
        self.bindings.append((exchange.name, routing_key))

    async def consume(self, callback, *, no_ack: bool = False) -> str:
        self.callback = callback
        self.no_ack = no_ack
        return f"ctag-{self.name}"

    async def cancel(self, consumer_tag: str) -> None:
        self.cancelled_tags.append(consumer_tag)


class _FakeChannel:
    def __init__(self, publisher_confirms: bool = False) -> None:
        self.publisher_confirms = publisher_confirms
        self.exchanges: dict[str, _FakeExchange] = {}
        self.queues: dict[str, _FakeQueue] = {}
        self.prefetch_count: int | None = None
        self.closed = False

    async def declare_exchange(self, name: str, ex_type: Any, *, durable: bool = False) -> _FakeExchange:
        ex = _FakeExchange(name, ex_type, durable)
        self.exchanges[name] = ex
        return ex

    async def get_exchange(self, name: str, *, ensure: bool = True) -> _FakeExchange:
        return self.exchanges.setdefault(name, _FakeExchange(name, _FakeExchangeType.DIRECT, True))

    async def declare_queue(
        self, name: str, *, durable: bool = False, arguments: dict[str, Any] | None = None
    ) -> _FakeQueue:
        q = _FakeQueue(name, durable=durable, arguments=arguments)
        self.queues[name] = q
        return q

    async def get_queue(self, name: str, *, ensure: bool = True) -> _FakeQueue:
        return self.queues.setdefault(name, _FakeQueue(name))

    async def set_qos(self, *, prefetch_count: int) -> None:
        self.prefetch_count = prefetch_count

    async def close(self) -> None:
        self.closed = True


class _FakeConnection:
    def __init__(self, url: str) -> None:
        self.url = url
        self.channels: list[_FakeChannel] = []
        self.closed = False

    async def channel(self, *, publisher_confirms: bool = False) -> _FakeChannel:
        ch = _FakeChannel(publisher_confirms=publisher_confirms)
        self.channels.append(ch)
        return ch

    async def close(self) -> None:
        self.closed = True


def _install_fake_aio_pika(monkeypatch) -> list[_FakeConnection]:
    created: list[_FakeConnection] = []

    async def _connect_robust(url: str) -> _FakeConnection:
        conn = _FakeConnection(url)
        created.append(conn)
        return conn

    fake = SimpleNamespace(
        ExchangeType=_FakeExchangeType,
        DeliveryMode=_FakeDeliveryMode,
        Message=_FakeMessage,
        connect_robust=_connect_robust,
    )
    monkeypatch.setattr(broker_mod, "_import_aio_pika", lambda: fake)
    return created


# --- 1. Topology constants & queue arguments ---------------------------------

def test_topology_constants_and_quorum_dlx_args():
    assert EXCHANGE_EVENTS == "wds.events"
    assert EXCHANGE_JOBS == "wds.jobs"
    assert EXCHANGE_DLX == "wds.dlx"
    assert QUEUE_DLQ == "wds.dlq"
    assert DLQ_ARGUMENTS["x-queue-type"] == "quorum"

    expected_queues = {
        QUEUE_JOBS_NOTIFY,
        QUEUE_JOBS_WEBHOOK,
        QUEUE_JOBS_INTEGRATION,
        QUEUE_JOBS_MODEL_CONVERT,
        QUEUE_TELEMETRY_INGEST,
    }
    assert {q.name for q in WORK_QUEUES} == expected_queues

    for spec in WORK_QUEUES:
        args = spec.arguments()
        assert args["x-queue-type"] == "quorum"
        assert args["x-dead-letter-exchange"] == EXCHANGE_DLX
        assert args["x-dead-letter-routing-key"] == f"{spec.name}.dead"
        assert args["x-delivery-limit"] >= 1
        assert args["x-message-ttl"] > 0

    assert WORK_QUEUE_MAP[QUEUE_TELEMETRY_INGEST].message_ttl_ms == TELEMETRY_MESSAGE_TTL_MS
    assert WORK_QUEUE_MAP[QUEUE_JOBS_NOTIFY].message_ttl_ms == JOB_MESSAGE_TTL_MS
    assert TELEMETRY_MESSAGE_TTL_MS < JOB_MESSAGE_TTL_MS


def test_declare_topology_registers_exchanges_quorum_queues_and_bindings(monkeypatch):
    conns = _install_fake_aio_pika(monkeypatch)

    async def _run():
        b = Broker("amqp://wds:pass@rabbitmq:5672/")
        assert await b.connect() is True
        await b.declare_topology()

        assert len(conns) == 1
        pub_ch = conns[0].channels[0]
        assert pub_ch.publisher_confirms is True

        assert pub_ch.exchanges[EXCHANGE_EVENTS].ex_type is _FakeExchangeType.TOPIC
        assert pub_ch.exchanges[EXCHANGE_EVENTS].durable is True
        assert pub_ch.exchanges[EXCHANGE_JOBS].ex_type is _FakeExchangeType.DIRECT
        assert pub_ch.exchanges[EXCHANGE_JOBS].durable is True
        assert pub_ch.exchanges[EXCHANGE_DLX].ex_type is _FakeExchangeType.TOPIC
        assert pub_ch.exchanges[EXCHANGE_DLX].durable is True

        dlq = pub_ch.queues[QUEUE_DLQ]
        assert dlq.durable is True
        assert dlq.arguments["x-queue-type"] == "quorum"
        assert dlq.bindings == [(EXCHANGE_DLX, "#")]

        for spec in WORK_QUEUES:
            q = pub_ch.queues[spec.name]
            assert q.durable is True
            assert q.arguments == spec.arguments()
            assert q.bindings == [(EXCHANGE_JOBS, spec.routing_key)]

        await b.close()

    asyncio.run(_run())


# --- 2. Publisher confirm mode, JSON serialization & headers -----------------

def test_publish_job_and_event_headers_and_serialization(monkeypatch):
    conns = _install_fake_aio_pika(monkeypatch)
    org_id = uuid4()

    async def _run():
        b = Broker("amqp://wds:pass@rabbitmq:5672/")
        await b.connect()
        await b.declare_topology()

        ok_job = await b.publish_job(
            QUEUE_JOBS_MODEL_CONVERT,
            {"model_id": "m-1", "org": org_id},
            org_id=org_id,
            correlation_id="corr-123",
        )
        assert ok_job is True

        jobs_ex = conns[0].channels[0].exchanges[EXCHANGE_JOBS]
        assert len(jobs_ex.published) == 1
        msg, rk = jobs_ex.published[0]
        assert rk == QUEUE_JOBS_MODEL_CONVERT
        assert msg.content_type == "application/json"
        assert msg.delivery_mode is _FakeDeliveryMode.PERSISTENT
        assert msg.correlation_id == "corr-123"
        assert msg.headers["org_id"] == str(org_id)
        assert msg.headers["correlation_id"] == "corr-123"
        assert json.loads(msg.body.decode("utf-8")) == {"model_id": "m-1", "org": str(org_id)}

        ok_ev = await b.publish_event("ws.alarm.created", {"alarm_id": 42}, org_id=org_id)
        assert ok_ev is True

        events_ex = conns[0].channels[0].exchanges[EXCHANGE_EVENTS]
        ev_msg, ev_rk = events_ex.published[0]
        assert ev_rk == "ws.alarm.created"
        assert ev_msg.delivery_mode is _FakeDeliveryMode.NOT_PERSISTENT
        assert ev_msg.correlation_id
        assert ev_msg.headers["correlation_id"] == ev_msg.correlation_id
        assert ev_msg.headers["org_id"] == str(org_id)

        await b.close()

    asyncio.run(_run())


# --- 3. Consumer QoS, ack/nack->DLX semantics & graceful shutdown ------------

def test_consume_ack_permanent_nack_to_dlx_transient_requeue_and_shutdown(monkeypatch):
    conns = _install_fake_aio_pika(monkeypatch)
    seen: list[tuple[dict[str, Any], dict[str, Any]]] = []

    async def _handler(payload: dict[str, Any], headers: dict[str, Any]) -> None:
        kind = payload.get("kind")
        if kind == "permanent":
            raise PermanentError("bad payload")
        if kind == "transient":
            raise RuntimeError("downstream timeout")
        seen.append((payload, headers))

    async def _run():
        b = Broker("amqp://wds:pass@rabbitmq:5672/")
        await b.connect()
        handle = await b.consume(QUEUE_JOBS_WEBHOOK, _handler, prefetch_count=8)
        assert handle is not None

        consumer_ch = conns[0].channels[1]
        assert consumer_ch.prefetch_count == 8
        q = consumer_ch.queues[QUEUE_JOBS_WEBHOOK]
        assert q.no_ack is False
        assert q.callback is not None

        # 1) Valid message -> ack
        m_ok = _FakeIncomingMessage(
            json.dumps({"kind": "ok", "v": 1}).encode("utf-8"),
            headers={"org_id": "org-1"},
            correlation_id="c-1",
        )
        await q.callback(m_ok)
        assert m_ok.acked is True
        assert m_ok.nacked == []
        assert seen == [({"kind": "ok", "v": 1}, {"org_id": "org-1", "correlation_id": "c-1"})]

        # 2) PermanentError -> nack(requeue=False) -> DLX
        m_perm = _FakeIncomingMessage(json.dumps({"kind": "permanent"}).encode("utf-8"))
        await q.callback(m_perm)
        assert m_perm.acked is False
        assert m_perm.nacked == [False]

        # 3) Malformed JSON -> nack(requeue=False) -> DLX
        m_bad_json = _FakeIncomingMessage(b"{not-json")
        await q.callback(m_bad_json)
        assert m_bad_json.acked is False
        assert m_bad_json.nacked == [False]

        # 4) Non-object JSON -> nack(requeue=False) -> DLX
        m_list_json = _FakeIncomingMessage(b"[1,2,3]")
        await q.callback(m_list_json)
        assert m_list_json.acked is False
        assert m_list_json.nacked == [False]

        # 5) Transient error -> nack(requeue=True) -> retry up to x-delivery-limit
        m_trans = _FakeIncomingMessage(json.dumps({"kind": "transient"}).encode("utf-8"))
        await q.callback(m_trans)
        assert m_trans.acked is False
        assert m_trans.nacked == [True]

        # 6) Graceful shutdown cancels consumer tag & closes channels + connection
        await b.close()
        assert q.cancelled_tags == [f"ctag-{QUEUE_JOBS_WEBHOOK}"]
        assert consumer_ch.closed is True
        assert conns[0].channels[0].closed is True
        assert conns[0].closed is True

    asyncio.run(_run())


# --- 4. Disabled mode & password-file resolution -----------------------------

def test_disabled_mode_is_safe_noop_without_aio_pika(monkeypatch):
    monkeypatch.delenv("RABBITMQ_URL", raising=False)
    monkeypatch.delenv("RABBITMQ_PASSWORD_FILE", raising=False)
    monkeypatch.setattr(
        broker_mod,
        "_import_aio_pika",
        lambda: (_ for _ in ()).throw(AssertionError("aio_pika must not be imported when disabled")),
    )

    async def _noop_handler(payload, headers):
        pass

    async def _run():
        b = Broker.from_env()
        assert b.enabled is False
        assert b.connected is False
        assert await b.connect() is False
        await b.declare_topology()
        assert await b.publish(EXCHANGE_JOBS, QUEUE_JOBS_NOTIFY, {"a": 1}) is False
        assert await b.publish_job(QUEUE_JOBS_NOTIFY, {"a": 1}) is False
        assert await b.publish_event("ws.ping", {"a": 1}) is False
        assert await b.consume(QUEUE_JOBS_NOTIFY, _noop_handler) is None
        await b.close()

    asyncio.run(_run())


def test_resolve_rabbitmq_url_injects_password_file(tmp_path):
    pw_file = tmp_path / "rabbitmq_pw"
    pw_file.write_text("s3cr3t/p@ss\n", encoding="utf-8")

    # Password-less URL gets URL-encoded password from file
    resolved = resolve_rabbitmq_url("amqp://wds@rabbitmq:5672/", str(pw_file))
    assert resolved == "amqp://wds:s3cr3t%2Fp%40ss@rabbitmq:5672/"

    # URL that already has a password is left untouched
    explicit = resolve_rabbitmq_url("amqp://wds:inline@rabbitmq:5672/", str(pw_file))
    assert explicit == "amqp://wds:inline@rabbitmq:5672/"

    # Empty URL -> None (disabled)
    assert resolve_rabbitmq_url("", str(pw_file)) is None
