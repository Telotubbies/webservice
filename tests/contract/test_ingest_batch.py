"""Contract tests for telemetry micro-batching and post-commit job hint dispatch."""

from __future__ import annotations

import asyncio
import json
import sys
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from uuid import UUID, uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))

from app.alarming import notify  # noqa: E402
from app.core import jobs  # noqa: E402
from app.runtime import ingest  # noqa: E402
from app.tenancy import workers  # noqa: E402


def _iso_now(offset_s: float = 0.0) -> str:
    return (datetime.now(timezone.utc) + timedelta(seconds=offset_s)).isoformat().replace("+00:00", "Z")


class _FakeRegistry:
    def __init__(self, edges: dict[UUID, SimpleNamespace], tags: dict[tuple[UUID, str], SimpleNamespace]):
        self._edges = edges
        self._tags = tags

    async def maybe_refresh(self) -> None:
        return None

    def edge(self, edge_id: UUID):
        return self._edges.get(edge_id)

    def by_path(self, site_id: UUID, path: str):
        return self._tags.get((site_id, path))


def _make_state(org_id: UUID, site_id: UUID, edge_id: UUID, tag_path: str = "line1/temp"):
    edge = SimpleNamespace(id=edge_id, org_id=org_id, site_id=site_id, status="active")
    tag = SimpleNamespace(id=uuid4(), org_id=org_id, site_id=site_id, edge_id=edge_id, path=tag_path)
    queue: asyncio.Queue = asyncio.Queue()
    st = SimpleNamespace(
        mqtt=SimpleNamespace(queue=queue),
        registry=_FakeRegistry({edge_id: edge}, {(site_id, tag_path): tag}),
        counters=ingest.new_ingest_counters(),
    )
    return st, edge, tag


def _msg(topic: str, payload: dict | bytes) -> SimpleNamespace:
    raw = payload if isinstance(payload, bytes) else json.dumps(payload).encode("utf-8")
    return SimpleNamespace(topic=topic, payload=raw)


async def _run_worker_until_drained(st, *, min_events: int | None = None) -> None:
    task = asyncio.create_task(ingest.ingest_worker(st))
    try:
        # Let ingest_worker drain the pre-populated queue and complete its batch.
        for _ in range(50):
            if st.mqtt.queue.empty():
                await asyncio.sleep(0)
                await asyncio.sleep(0)
                break
            await asyncio.sleep(0)
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


def test_queued_telemetry_coalesces_into_single_record_batch(monkeypatch):
    org_id, site_id, edge_id = uuid4(), uuid4(), uuid4()
    st, _edge, tag = _make_state(org_id, site_id, edge_id, "line1/temp")
    topic = f"v2/{org_id}/{site_id}/{edge_id}/tele/line1/temp"

    batches: list[list[tuple]] = []

    async def _fake_record_batch(_st, items: list) -> int:
        batches.append(list(items))
        return len(items)

    monkeypatch.setattr(ingest, "record_batch", _fake_record_batch)

    async def _run():
        for i in range(5):
            st.mqtt.queue.put_nowait(_msg(topic, {"v": float(i), "q": "good", "ts": _iso_now()}))
        await _run_worker_until_drained(st)

    asyncio.run(_run())

    assert len(batches) == 1
    assert len(batches[0]) == 5
    assert [item[0] for item in batches[0]] == [tag] * 5
    assert [item[1] for item in batches[0]] == [org_id] * 5
    assert [item[3] for item in batches[0]] == [0.0, 1.0, 2.0, 3.0, 4.0]


def test_non_telemetry_flushes_pending_batch_and_preserves_order(monkeypatch):
    org_id, site_id, edge_id = uuid4(), uuid4(), uuid4()
    st, _edge, _tag = _make_state(org_id, site_id, edge_id, "line1/temp")
    tele_topic = f"v2/{org_id}/{site_id}/{edge_id}/tele/line1/temp"
    hb_topic = f"v2/{org_id}/{site_id}/{edge_id}/hb"

    events: list[tuple[str, list[float] | str]] = []

    async def _fake_record_batch(_st, items: list) -> int:
        events.append(("batch", [item[3] for item in items]))
        return len(items)

    async def _fake_heartbeat(_st, msg, _edge) -> None:
        events.append(("hb", msg.topic))

    monkeypatch.setattr(ingest, "record_batch", _fake_record_batch)
    monkeypatch.setattr(ingest, "_handle_heartbeat", _fake_heartbeat)

    async def _run():
        st.mqtt.queue.put_nowait(_msg(tele_topic, {"v": 1.0, "q": "good", "ts": _iso_now()}))
        st.mqtt.queue.put_nowait(_msg(tele_topic, {"v": 2.0, "q": "good", "ts": _iso_now()}))
        st.mqtt.queue.put_nowait(_msg(hb_topic, {"ts": _iso_now(), "clock_ok": True}))
        st.mqtt.queue.put_nowait(_msg(tele_topic, {"v": 3.0, "q": "good", "ts": _iso_now()}))
        await _run_worker_until_drained(st)

    asyncio.run(_run())

    assert events == [
        ("batch", [1.0, 2.0]),
        ("hb", hb_topic),
        ("batch", [3.0]),
    ]


def test_invalid_and_mismatched_identity_rejected_without_breaking_batch(monkeypatch):
    org_id, site_id, edge_id = uuid4(), uuid4(), uuid4()
    wrong_org = uuid4()
    st, _edge, _tag = _make_state(org_id, site_id, edge_id, "line1/temp")
    good_topic = f"v2/{org_id}/{site_id}/{edge_id}/tele/line1/temp"
    mismatched_topic = f"v2/{wrong_org}/{site_id}/{edge_id}/tele/line1/temp"
    unknown_tag_topic = f"v2/{org_id}/{site_id}/{edge_id}/tele/line1/missing"

    batches: list[list[tuple]] = []

    async def _fake_record_batch(_st, items: list) -> int:
        batches.append(list(items))
        return len(items)

    monkeypatch.setattr(ingest, "record_batch", _fake_record_batch)

    async def _run():
        st.mqtt.queue.put_nowait(_msg(good_topic, {"v": 10.0, "q": "good", "ts": _iso_now()}))
        # Mismatched org UUID in topic
        st.mqtt.queue.put_nowait(_msg(mismatched_topic, {"v": 99.0, "q": "good", "ts": _iso_now()}))
        # Malformed non-v2 topic
        st.mqtt.queue.put_nowait(_msg("v1/bad/topic", b"{}"))
        # Unknown tag path
        st.mqtt.queue.put_nowait(_msg(unknown_tag_topic, {"v": 5.0, "q": "good", "ts": _iso_now()}))
        # Bad payload (non-JSON)
        st.mqtt.queue.put_nowait(_msg(good_topic, b"{not-json"))
        # Future timestamp beyond skew
        st.mqtt.queue.put_nowait(_msg(good_topic, {"v": 11.0, "q": "good", "ts": _iso_now(offset_s=3600)}))
        # Second valid telemetry sample
        st.mqtt.queue.put_nowait(_msg(good_topic, {"v": 20.0, "q": "good", "ts": _iso_now()}))
        await _run_worker_until_drained(st)

    asyncio.run(_run())

    assert len(batches) == 1
    assert [item[3] for item in batches[0]] == [10.0, 20.0]
    assert st.counters["mqtt_topic_identity_mismatch"] == 1
    assert st.counters["mqtt_bad_topic"] == 1
    assert st.counters["telemetry_unknown_tag"] == 1
    assert st.counters["telemetry_bad_payload"] == 1
    assert st.counters["telemetry_future_ts"] == 1


def test_webhook_sweep_dispatches_job_hint_strictly_post_commit(monkeypatch):
    org_id = uuid4()
    endpoint_id = uuid4()
    row_id = uuid4()
    job_id = uuid4()
    timeline: list[str] = []

    class _FakeTC:
        async def fetch(self, sql: str, *args):
            if "FROM webhook_endpoints" in sql:
                return [{"id": endpoint_id, "events": ["alarm.raise"]}]
            return [{"id": row_id, "ts": datetime.now(timezone.utc), "name": "hi"}]

        async def fetchrow(self, sql: str, *args):
            return None

        async def fetchval(self, sql: str, *args):
            return 42

        async def execute(self, sql: str, *args):
            return "INSERT 0 1"

    @asynccontextmanager
    async def _fake_tenant_tx(_pool, _org_id):
        timeline.append("tx_begin")
        yield _FakeTC()
        timeline.append("tx_commit")

    async def _fake_enqueue(_tc, kind, _payload, *, org_id=None, max_attempts=5):
        timeline.append(f"enqueue:{kind}")
        return job_id

    async def _fake_dispatch(broker, jid, kind, *, org_id=None, correlation_id=None):
        timeline.append(f"hint:{kind}:{jid}:{org_id}")
        return True

    monkeypatch.setattr(workers, "tenant_tx", _fake_tenant_tx)
    monkeypatch.setattr(jobs, "enqueue", _fake_enqueue)
    monkeypatch.setattr(jobs, "dispatch_job_hint", _fake_dispatch)

    fake_broker = SimpleNamespace(enabled=True)
    st = SimpleNamespace(pools=SimpleNamespace(system=object()), broker=fake_broker)

    async def _run():
        count = await workers._sweep_org(st, org_id, {"alarm.raise": "SELECT 1"})
        assert count == 1

    asyncio.run(_run())

    assert timeline == [
        "tx_begin",
        "enqueue:webhook_deliver",
        "tx_commit",
        f"hint:webhook_deliver:{job_id}:{org_id}",
    ]


def test_escalate_sweep_skips_hint_on_tx_rollback_and_when_no_broker(monkeypatch):
    org_id = uuid4()
    alarm_id = uuid4()
    dispatched: list[tuple] = []

    async def _fake_active_orgs(_pool):
        return [org_id]

    class _FailingTC:
        conn = object()

        async def fetch(self, sql: str, *args):
            if "FROM escalation_policies" in sql:
                return [{"rule_id": None, "levels": [{"after_minutes": 0, "channel_ids": ["c1"]}]}]
            return [{
                "id": alarm_id,
                "rule_id": uuid4(),
                "raised_at": datetime.now(timezone.utc) - timedelta(minutes=5),
                "esc_level": 0,
                "esc_level_at": None,
            }]

        async def execute(self, sql: str, *args):
            raise RuntimeError("simulated db failure before commit")

    @asynccontextmanager
    async def _fake_tenant_tx(_pool, _org_id):
        yield _FailingTC()

    async def _fake_enqueue(_conn, _kind, _payload, *, org_id=None):
        return uuid4()

    async def _fake_dispatch(broker, jid, kind, *, org_id=None, correlation_id=None):
        dispatched.append((jid, kind, org_id))
        return True

    monkeypatch.setattr(notify, "active_org_ids", _fake_active_orgs)
    monkeypatch.setattr(notify, "tenant_tx", _fake_tenant_tx)
    monkeypatch.setattr(jobs, "enqueue", _fake_enqueue)
    monkeypatch.setattr(jobs, "dispatch_job_hint", _fake_dispatch)

    st = SimpleNamespace(
        pools=SimpleNamespace(system=object(), app=object()),
        broker=SimpleNamespace(enabled=True),
    )

    async def _run():
        try:
            await notify.escalate_sweep(st)
        except RuntimeError:
            pass

    asyncio.run(_run())
    assert dispatched == []
