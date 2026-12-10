"""Contract tests for RabbitMQ WebSocket cross-replica fan-out & runtime wiring."""

from __future__ import annotations

import asyncio
import json
import sys
from dataclasses import dataclass
from enum import Enum
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))

from app.core import broker as broker_mod  # noqa: E402
from app.core.broker import Broker, EXCHANGE_EVENTS  # noqa: E402
from app.edge.ws import WSManager  # noqa: E402
from app.runtime import lifecycle as lc  # noqa: E402
from app.runtime.tasks import (  # noqa: E402
    WS_FANOUT_ROUTING_KEY,
    start_role_tasks,
    stop_tasks,
    ws_fanout_consumer,
)


# --- Lightweight aio-pika test doubles (in-memory topic fan-out) -------------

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


class _FakeExchange:
    def __init__(self, name: str, ex_type: Any, durable: bool) -> None:
        self.name = name
        self.ex_type = ex_type
        self.durable = durable
        self.published: list[tuple[_FakeMessage, str]] = []

    async def publish(self, message: _FakeMessage, *, routing_key: str) -> None:
        self.published.append((message, routing_key))


class _FakeQueue:
    def __init__(
        self,
        name: str,
        *,
        durable: bool = False,
        exclusive: bool = False,
        auto_delete: bool = False,
        arguments: dict[str, Any] | None = None,
    ) -> None:
        self.name = name
        self.durable = durable
        self.exclusive = exclusive
        self.auto_delete = auto_delete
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
        self.closed = False

    async def declare_exchange(
        self, name: str, ex_type: Any, *, durable: bool = False
    ) -> _FakeExchange:
        ex = _FakeExchange(name, ex_type, durable)
        self.exchanges[name] = ex
        return ex

    async def get_exchange(self, name: str, *, ensure: bool = True) -> _FakeExchange:
        return self.exchanges.setdefault(
            name, _FakeExchange(name, _FakeExchangeType.TOPIC, True)
        )

    async def declare_queue(
        self,
        name: str,
        *,
        durable: bool = False,
        exclusive: bool = False,
        auto_delete: bool = False,
        arguments: dict[str, Any] | None = None,
    ) -> _FakeQueue:
        q = _FakeQueue(
            name,
            durable=durable,
            exclusive=exclusive,
            auto_delete=auto_delete,
            arguments=arguments,
        )
        self.queues[name] = q
        return q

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


async def _connected_broker() -> Broker:
    b = Broker("amqp://wds:pass@rabbitmq:5672/")
    await b.connect()
    await b.declare_topology()
    return b


# --- 1. role=all delivers locally only (no duplicate broker publish) ---------

def test_role_all_delivers_locally_without_broker_publish(monkeypatch):
    conns = _install_fake_aio_pika(monkeypatch)
    org_id = uuid4()

    async def _run():
        broker = await _connected_broker()
        ws = WSManager()
        ws.configure_fanout(broker, "all")

        client = await ws.connect(
            MagicMock(), role="operator", org_id=org_id, org_roles={org_id: "operator"}
        )
        event = {"type": "sample", "tag": "temp.1", "v": 42.5}
        ws.broadcast(event, org_id=org_id)
        await ws.drain_fanout()

        assert client.queue.get_nowait() == event
        events_ex = conns[0].channels[0].exchanges[EXCHANGE_EVENTS]
        assert events_ex.published == []

        await broker.close()

    asyncio.run(_run())


# --- 2. role=worker publishes to wds.events with org routing key -------------

def test_role_worker_publishes_to_wds_events_with_org_routing_key(monkeypatch):
    conns = _install_fake_aio_pika(monkeypatch)
    org_id = uuid4()

    async def _run():
        broker = await _connected_broker()
        ws = WSManager()
        ws.configure_fanout(broker, "worker")

        # Org-scoped event
        ev1 = {"type": "alarm", "id": 7}
        ws.broadcast(ev1, org_id=org_id)
        # Global event (org_id=None)
        ev2 = {"type": "health", "mqtt": "up"}
        ws.broadcast(ev2, org_id=None)
        await ws.drain_fanout()

        events_ex = conns[0].channels[0].exchanges[EXCHANGE_EVENTS]
        assert len(events_ex.published) == 2

        msg1, rk1 = events_ex.published[0]
        assert rk1 == f"org.{org_id}.alarm"
        assert msg1.delivery_mode is _FakeDeliveryMode.NOT_PERSISTENT
        assert msg1.headers["org_id"] == str(org_id)
        assert json.loads(msg1.body.decode("utf-8")) == {
            "origin_id": ws.instance_id,
            "org_id": str(org_id),
            "event": ev1,
        }

        msg2, rk2 = events_ex.published[1]
        assert rk2 == "org.global.health"
        assert "org_id" not in msg2.headers
        assert json.loads(msg2.body.decode("utf-8")) == {
            "origin_id": ws.instance_id,
            "org_id": None,
            "event": ev2,
        }

        await broker.close()

    asyncio.run(_run())


# --- 3. role=api consumer delivers remote events & drops self echoes ---------

def test_role_api_fanout_consumer_delivers_remote_and_drops_self_echo(monkeypatch):
    conns = _install_fake_aio_pika(monkeypatch)
    org_a = uuid4()
    org_b = uuid4()

    async def _run():
        broker = await _connected_broker()
        ws = WSManager()
        ws.configure_fanout(broker, "api")

        client_a = await ws.connect(
            MagicMock(), role="viewer", org_id=org_a, org_roles={org_a: "viewer"}
        )
        client_b = await ws.connect(
            MagicMock(), role="operator", org_id=org_b, org_roles={org_b: "operator"}
        )
        st = SimpleNamespace(ws=ws, broker=broker)

        consumer_task = asyncio.create_task(ws_fanout_consumer(st))
        await asyncio.sleep(0)  # allow consumer to declare queue & bind

        # Verify exclusive auto-delete queue bound to wds.events with org.#
        consumer_ch = conns[0].channels[1]
        q_name = f"ws.fanout.{ws.instance_id}"
        assert q_name in consumer_ch.queues
        q = consumer_ch.queues[q_name]
        assert q.durable is False
        assert q.exclusive is True
        assert q.auto_delete is True
        assert q.bindings == [(EXCHANGE_EVENTS, WS_FANOUT_ROUTING_KEY)]
        assert q.no_ack is True
        assert q.callback is not None

        # A) API local broadcast delivers locally AND publishes to broker
        local_ev = {"type": "sample", "tag": "t.local", "v": 1}
        ws.broadcast(local_ev, org_id=org_a)
        await ws.drain_fanout()
        assert client_a.queue.get_nowait() == local_ev
        assert client_b.queue.empty()

        # Simulate broker echoing our own published message back to us -> MUST drop
        events_ex = conns[0].channels[0].exchanges[EXCHANGE_EVENTS]
        assert len(events_ex.published) == 1
        echo_msg, _ = events_ex.published[0]
        await q.callback(echo_msg)
        assert client_a.queue.empty()  # zero double-delivery!

        # B) Remote worker event for org_a -> delivered to client_a only
        remote_ev = {"type": "alarm", "tag": "t.remote", "state": "active"}
        remote_msg = _FakeMessage(
            body=json.dumps({
                "origin_id": "worker-replica-99",
                "org_id": str(org_a),
                "event": remote_ev,
            }).encode("utf-8")
        )
        await q.callback(remote_msg)
        assert client_a.queue.get_nowait() == remote_ev
        assert client_b.queue.empty()

        # C) Malformed JSON and invalid org_id are dropped safely without leaking
        await q.callback(_FakeMessage(body=b"{not-json"))
        await q.callback(_FakeMessage(body=b'{"origin_id":"w","org_id":"bad-uuid","event":{"type":"x"}}'))
        await q.callback(_FakeMessage(body=b'{"origin_id":"w","org_id":null,"event":"not-a-dict"}'))
        assert client_a.queue.empty()
        assert client_b.queue.empty()

        # D) Graceful cancellation cancels consumer tag and closes consumer channel
        await stop_tasks([consumer_task])
        assert q.cancelled_tags == [f"ctag-{q_name}"]
        assert consumer_ch.closed is True

        await broker.close()

    asyncio.run(_run())


# --- 4. Disabled broker degrades cleanly to local-only -----------------------

def test_disabled_broker_degrades_cleanly_to_local_only(monkeypatch):
    monkeypatch.delenv("RABBITMQ_URL", raising=False)
    monkeypatch.delenv("RABBITMQ_PASSWORD_FILE", raising=False)
    monkeypatch.setattr(
        broker_mod,
        "_import_aio_pika",
        lambda: (_ for _ in ()).throw(AssertionError("aio_pika must not be imported")),
    )
    org_id = uuid4()

    async def _run():
        broker = Broker.from_env()
        assert broker.enabled is False

        ws = WSManager()
        ws.configure_fanout(broker, "api")
        client = await ws.connect(
            MagicMock(), role="operator", org_id=org_id, org_roles={org_id: "operator"}
        )

        ev = {"type": "sample", "v": 99}
        ws.broadcast(ev, org_id=org_id)
        await ws.drain_fanout()
        assert client.queue.get_nowait() == ev

        # ws_fanout_consumer is a safe no-op when broker is disabled
        st = SimpleNamespace(ws=ws, broker=broker)
        await ws_fanout_consumer(st)

    asyncio.run(_run())


# --- 5. Runtime lifecycle & task registration wiring -------------------------

def test_start_role_tasks_registers_fanout_only_for_api_with_enabled_broker(monkeypatch):
    import app.runtime.tasks as tasks_mod

    monkeypatch.setattr(tasks_mod, "TASK_SPECS", ())

    async def _run():
        enabled_broker = SimpleNamespace(enabled=True, connected=False)
        disabled_broker = SimpleNamespace(enabled=False, connected=False)

        for role in ("all", "worker", "scheduler"):
            st = SimpleNamespace(ws=WSManager(), broker=enabled_broker)
            spawned = start_role_tasks(st, role)
            assert spawned == []

        st_disabled = SimpleNamespace(ws=WSManager(), broker=disabled_broker)
        assert start_role_tasks(st_disabled, "api") == []

        st_api = SimpleNamespace(ws=WSManager(), broker=enabled_broker)
        spawned_api = start_role_tasks(st_api, "api")
        assert [t.get_name() for t in spawned_api] == ["ws_fanout_consumer"]
        await stop_tasks(spawned_api)

    asyncio.run(_run())


def test_boot_and_shutdown_runtime_wires_broker_and_fanout(monkeypatch):
    conns = _install_fake_aio_pika(monkeypatch)
    broker = Broker("amqp://wds:pass@rabbitmq:5672/")
    ws = WSManager()
    fake_pools = SimpleNamespace(close=AsyncMock())
    fake_state = SimpleNamespace(
        pools=fake_pools,
        instance_id=ws.instance_id,
        broker=broker,
        ws=ws,
        registry=SimpleNamespace(refresh=AsyncMock()),
        alarms=SimpleNamespace(load_rules=AsyncMock()),
        dynsec=SimpleNamespace(start=MagicMock(), stop=MagicMock(), connected=True),
        reconciler=SimpleNamespace(reconcile=AsyncMock()),
        mqtt=SimpleNamespace(start=MagicMock(), stop=MagicMock(), on_state_change=None),
        commands=SimpleNamespace(sweep_interrupted=AsyncMock(), shutdown=AsyncMock()),
        health_event=MagicMock(return_value={"type": "health"}),
    )

    monkeypatch.setattr(lc, "setup_logging", lambda: None)
    monkeypatch.setattr(lc, "create_pools", AsyncMock(return_value=fake_pools))
    monkeypatch.setattr(lc, "seed", AsyncMock())
    monkeypatch.setattr(lc, "State", lambda pools: fake_state)
    monkeypatch.setattr(lc.RUNTIME, "bind", lambda st: None)
    monkeypatch.setattr(lc, "start_role_tasks", lambda st, role: [])

    async def _run():
        st, tasks = await lc.boot_runtime("api")
        assert st is fake_state
        assert broker.connected is True
        assert len(conns) == 1
        assert EXCHANGE_EVENTS in conns[0].channels[0].exchanges

        # Broadcast in api role publishes to broker
        org_id = uuid4()
        ws.broadcast({"type": "health"}, org_id=org_id)
        await ws.drain_fanout()
        assert len(conns[0].channels[0].exchanges[EXCHANGE_EVENTS].published) == 1

        await lc.shutdown_runtime(st, tasks, "api")
        assert broker.connected is False
        assert conns[0].closed is True
        assert fake_pools.close.called

    asyncio.run(_run())
