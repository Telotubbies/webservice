"""Contract tests for RabbitMQ job routing, hint publishing, and quorum consumers."""

from __future__ import annotations

import asyncio
import inspect
import json
import sys
from dataclasses import dataclass
from enum import Enum
from pathlib import Path
from types import ModuleType, SimpleNamespace
from typing import Any
from uuid import uuid4

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))

from app.core import broker as broker_mod  # noqa: E402
from app.core import job_consumers, jobs  # noqa: E402
from app.core.broker import (  # noqa: E402
    Broker,
    EXCHANGE_JOBS,
    PermanentError,
    QUEUE_JOBS_INTEGRATION,
    QUEUE_JOBS_MODEL_CONVERT,
    QUEUE_JOBS_NOTIFY,
    QUEUE_JOBS_WEBHOOK,
)


# --- Lightweight aio-pika doubles --------------------------------------------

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
        self.callback = None
        self.no_ack: bool | None = None
        self.cancelled_tags: list[str] = []

    async def bind(self, exchange: _FakeExchange, *, routing_key: str) -> None:
        pass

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


def _fake_module(monkeypatch, name: str, **attrs: Any) -> None:
    mod = ModuleType(name)
    for k, v in attrs.items():
        setattr(mod, k, v)
    monkeypatch.setitem(sys.modules, name, mod)
    parent_name, _, child_name = name.rpartition(".")
    if parent_name and parent_name in sys.modules:
        monkeypatch.setattr(sys.modules[parent_name], child_name, mod, raising=False)


# --- 1. queue_for_kind routing & enqueue signature ---------------------------

def test_queue_for_kind_routes_all_four_domains_and_handles_unknown():
    assert jobs.queue_for_kind("notify_send") == QUEUE_JOBS_NOTIFY
    assert jobs.queue_for_kind("send_email") == QUEUE_JOBS_NOTIFY
    assert jobs.queue_for_kind("webhook") == QUEUE_JOBS_WEBHOOK
    assert jobs.queue_for_kind("webhook_deliver") == QUEUE_JOBS_WEBHOOK
    assert jobs.queue_for_kind("integration") == QUEUE_JOBS_INTEGRATION
    assert jobs.queue_for_kind("integration_dispatch") == QUEUE_JOBS_INTEGRATION
    assert jobs.queue_for_kind("model_convert") == QUEUE_JOBS_MODEL_CONVERT

    assert jobs.queue_for_kind("unknown_kind") is None
    assert jobs.queue_for_kind("") is None
    assert jobs.queue_for_kind(None) is None  # type: ignore[arg-type]


def test_enqueue_signature_is_backward_compatible():
    sig = inspect.signature(jobs.enqueue)
    assert list(sig.parameters) == [
        "conn",
        "kind",
        "payload",
        "org_id",
        "run_at",
        "max_attempts",
    ]
    assert sig.parameters["org_id"].default is None
    assert sig.parameters["run_at"].default is None
    assert sig.parameters["max_attempts"].default == 5


# --- 2. dispatch_job_hint publishing & safe fallbacks ------------------------

def test_dispatch_job_hint_publishes_to_wds_jobs_with_org_id_header(monkeypatch):
    conns = _install_fake_aio_pika(monkeypatch)
    org_id = uuid4()
    job_id = uuid4()

    async def _run():
        b = Broker("amqp://wds:pass@rabbitmq:5672/")
        await b.connect()
        await b.declare_topology()

        ok = await jobs.dispatch_job_hint(
            b,
            job_id,
            "notify_send",
            org_id=org_id,
            correlation_id="corr-notify-1",
        )
        assert ok is True

        jobs_ex = conns[0].channels[0].exchanges[EXCHANGE_JOBS]
        assert len(jobs_ex.published) == 1
        msg, routing_key = jobs_ex.published[0]
        assert routing_key == QUEUE_JOBS_NOTIFY
        assert msg.delivery_mode is _FakeDeliveryMode.PERSISTENT
        assert msg.headers["org_id"] == str(org_id)
        assert msg.headers["correlation_id"] == "corr-notify-1"
        assert json.loads(msg.body.decode("utf-8")) == {
            "job_id": str(job_id),
            "kind": "notify_send",
            "org_id": str(org_id),
        }

        # Unknown kind does not publish
        assert await jobs.dispatch_job_hint(b, job_id, "unknown_kind", org_id=org_id) is False
        assert len(jobs_ex.published) == 1

        await b.close()

    asyncio.run(_run())


def test_dispatch_job_hint_noop_when_disabled_or_broker_down(monkeypatch):
    monkeypatch.delenv("RABBITMQ_URL", raising=False)
    monkeypatch.setattr(
        broker_mod,
        "_import_aio_pika",
        lambda: (_ for _ in ()).throw(AssertionError("aio_pika must not be imported when disabled")),
    )

    async def _run():
        disabled = Broker.from_env()
        assert disabled.enabled is False
        assert await jobs.dispatch_job_hint(disabled, "j-1", "webhook", org_id="org-1") is False
        assert await jobs.dispatch_job_hint(None, "j-1", "webhook", org_id="org-1") is False

        # Enabled but disconnected broker degrades gracefully instead of raising
        disconnected = Broker("amqp://wds:pass@rabbitmq:5672/")
        assert await jobs.dispatch_job_hint(disconnected, "j-2", "integration", org_id="org-1") is False

    asyncio.run(_run())


# --- 3. run_job_consumers dispatch, PermanentError->DLX, and disabled no-op --

def test_run_job_consumers_dispatches_all_four_queues_and_acks(monkeypatch):
    conns = _install_fake_aio_pika(monkeypatch)
    calls: list[tuple[str, Any]] = []

    async def _notify_worker(st):
        calls.append(("notify", st))

    async def _job_runner(st):
        calls.append(("webhook", st))
        return 1

    async def _dispatch_due(pools):
        calls.append(("integration", pools))
        return 1

    async def _ingest_once(pools):
        calls.append(("model_convert", pools))
        return 1

    _fake_module(monkeypatch, "app.alarming.notify", notify_jobs_worker=_notify_worker)
    _fake_module(monkeypatch, "app.tenancy.workers", job_runner=_job_runner)
    _fake_module(monkeypatch, "app.integration.dispatcher", dispatch_due=_dispatch_due)
    _fake_module(monkeypatch, "app.vision.models", ingest_once=_ingest_once)

    async def _run():
        b = Broker("amqp://wds:pass@rabbitmq:5672/")
        await b.connect()
        pools = object()
        st = SimpleNamespace(broker=b, pools=pools)

        handles = await job_consumers.run_job_consumers(st)
        assert [h.queue_name for h in handles] == [
            QUEUE_JOBS_NOTIFY,
            QUEUE_JOBS_WEBHOOK,
            QUEUE_JOBS_INTEGRATION,
            QUEUE_JOBS_MODEL_CONVERT,
        ]

        # Channels: [0] = publisher, [1..4] = the 4 queue consumers
        queues_by_name = {
            q_name: q
            for ch in conns[0].channels[1:]
            for q_name, q in ch.queues.items()
        }

        cases = [
            (QUEUE_JOBS_NOTIFY, "notify_send", ("notify", st)),
            (QUEUE_JOBS_WEBHOOK, "webhook", ("webhook", st)),
            (QUEUE_JOBS_INTEGRATION, "integration", ("integration", pools)),
            (QUEUE_JOBS_MODEL_CONVERT, "model_convert", ("model_convert", pools)),
        ]
        for q_name, kind, expected_call in cases:
            msg = _FakeIncomingMessage(
                json.dumps({"job_id": f"id-{kind}", "kind": kind, "org_id": "org-1"}).encode("utf-8"),
                headers={"org_id": "org-1"},
                correlation_id=f"corr-{kind}",
            )
            await queues_by_name[q_name].callback(msg)
            assert msg.acked is True
            assert msg.nacked == []
            assert calls[-1] == expected_call

        await b.close()

    asyncio.run(_run())


def test_run_job_consumers_routes_malformed_payloads_to_dlx_and_requeues_transient(monkeypatch):
    conns = _install_fake_aio_pika(monkeypatch)
    invoked: list[str] = []

    async def _flaky_notify(st):
        invoked.append("notify")
        raise RuntimeError("transient db blip")

    _fake_module(monkeypatch, "app.alarming.notify", notify_jobs_worker=_flaky_notify)

    # Direct validation check raises PermanentError
    with pytest.raises(PermanentError):
        job_consumers._validate_hint({"kind": "notify_send"}, QUEUE_JOBS_NOTIFY)
    with pytest.raises(PermanentError):
        job_consumers._validate_hint({"job_id": "1", "kind": "webhook"}, QUEUE_JOBS_NOTIFY)

    async def _run():
        b = Broker("amqp://wds:pass@rabbitmq:5672/")
        await b.connect()
        st = SimpleNamespace(broker=b, pools=object())
        await job_consumers.run_job_consumers(st)

        notify_q = conns[0].channels[1].queues[QUEUE_JOBS_NOTIFY]

        malformed_payloads = [
            {"kind": "notify_send", "org_id": "org-1"},                   # missing job_id
            {"job_id": "", "kind": "notify_send", "org_id": "org-1"},     # empty job_id
            {"job_id": "1", "kind": "unknown_kind", "org_id": "org-1"},   # unknown kind
            {"job_id": "1", "kind": "webhook", "org_id": "org-1"},        # wrong queue
            {"job_id": "1", "kind": "notify_send", "org_id": 12345},      # bad org_id type
        ]
        for body in malformed_payloads:
            msg = _FakeIncomingMessage(json.dumps(body).encode("utf-8"))
            await notify_q.callback(msg)
            assert msg.acked is False
            assert msg.nacked == [False], f"expected DLX nack(requeue=False) for {body}"

        # Malformed JSON also dead-lettered
        bad_json = _FakeIncomingMessage(b"{corrupt")
        await notify_q.callback(bad_json)
        assert bad_json.acked is False
        assert bad_json.nacked == [False]

        # Handler was never called for any malformed payload
        assert invoked == []

        # Valid payload whose handler raises transient error -> nack(requeue=True)
        valid_msg = _FakeIncomingMessage(
            json.dumps({"job_id": "j-ok", "kind": "notify_send", "org_id": "org-1"}).encode("utf-8")
        )
        await notify_q.callback(valid_msg)
        assert invoked == ["notify"]
        assert valid_msg.acked is False
        assert valid_msg.nacked == [True]

        await b.close()

    asyncio.run(_run())


def test_run_job_consumers_noop_when_broker_disabled_or_missing(monkeypatch):
    monkeypatch.delenv("RABBITMQ_URL", raising=False)
    monkeypatch.setattr(
        broker_mod,
        "_import_aio_pika",
        lambda: (_ for _ in ()).throw(AssertionError("aio_pika must not be imported when disabled")),
    )

    async def _run():
        st_disabled = SimpleNamespace(broker=Broker.from_env(), pools=object())
        assert await job_consumers.run_job_consumers(st_disabled) == []

        st_no_broker = SimpleNamespace(pools=object())
        assert await job_consumers.run_job_consumers(st_no_broker) == []

    asyncio.run(_run())
