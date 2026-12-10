"""MQTT ingest worker and message dispatch handlers."""

from __future__ import annotations

import asyncio
import json
import logging
import math
import time
from typing import TYPE_CHECKING
from uuid import UUID

from pydantic import BaseModel, field_validator

from ..core import config
from ..datasources.publisher import parse_cfg_req
from ..db.context import tenant_tx
from ..db.util import parse_ts, utcnow
from ..edge import edgelogs
from ..production.ingest import record_batch, record_sample
from ..vision import events as vision_events
from ..vision import stream as vision_stream

if TYPE_CHECKING:
    from .state import State

log = logging.getLogger("backend.main")


def _finite(v):
    if isinstance(v, float) and not math.isfinite(v):
        raise ValueError("non-finite value")
    return v


class TelemetryMsg(BaseModel):
    v: float | bool
    q: str = "good"
    ts: str

    _v_finite = field_validator("v")(_finite)

    @field_validator("q")
    @classmethod
    def q_enum(cls, v: str) -> str:
        if v not in ("good", "bad", "stale", "uncertain"):
            raise ValueError("bad quality")
        return v

    @field_validator("ts")
    @classmethod
    def ts_iso(cls, v: str) -> str:
        parse_ts(v)
        return v


def new_ingest_counters() -> dict:
    return {
        "telemetry_unknown_tag": 0,
        "telemetry_bad_payload": 0,
        "telemetry_future_ts": 0,
        "telemetry_too_old": 0,
        # doc 17 §4 — security events, counted + logged
        "mqtt_topic_identity_mismatch": 0,
        "mqtt_bad_topic": 0,
        "cfg_bad_payload": 0,
    }


def _count(st: State, key: str, msg: str, **extra) -> None:
    st.counters[key] += 1
    if st.counters[key] % 100 == 1:
        log.warning(msg, extra={"count": st.counters[key], **extra})


TELEMETRY_BATCH_MAX = 100


async def _flush_tele_batch(st: State, batch: list[tuple] | None) -> None:
    if not batch:
        return
    try:
        await record_batch(st, list(batch))
    except Exception:  # noqa: BLE001 — one bad batch must not kill ingest
        log.exception("ingest telemetry batch error", extra={"batch_size": len(batch)})
    finally:
        batch.clear()


async def ingest_worker(st: State) -> None:
    while True:
        first = await st.mqtt.queue.get()
        drained = [first]
        while len(drained) < TELEMETRY_BATCH_MAX:
            try:
                drained.append(st.mqtt.queue.get_nowait())
            except asyncio.QueueEmpty:
                break

        tele_batch: list[tuple] = []
        for msg in drained:
            try:
                await _handle_message(st, msg, batch=tele_batch)
            except Exception:  # noqa: BLE001 — one bad message must not kill ingest
                log.exception("ingest error", extra={"topic": getattr(msg, "topic", "?")})
        await _flush_tele_batch(st, tele_batch)


async def _handle_message(
    st: State, msg, *, batch: list[tuple] | None = None
) -> None:
    """doc 17 §4 trust rules: org/site/edge come FROM THE TOPIC, never the
    payload. The topic edge must exist, be active, and match both topic ids —
    the broker ACL is the primary fence, this is defense in depth."""
    parts = msg.topic.split("/")
    if len(parts) < 5 or parts[0] != "v2":
        return _count(
            st, "mqtt_bad_topic", "non-v2 topic reached ingest — dropped",
            topic=msg.topic,
        )
    try:
        org_id, site_id, edge_id = UUID(parts[1]), UUID(parts[2]), UUID(parts[3])
    except ValueError:
        return _count(
            st, "mqtt_bad_topic", "v2 topic with non-uuid ids — dropped",
            topic=msg.topic,
        )
    await st.registry.maybe_refresh()
    edge = st.registry.edge(edge_id)
    if (
        edge is None
        or edge.status != "active"
        or edge.org_id != org_id
        or edge.site_id != site_id
    ):
        return _count(
            st, "mqtt_topic_identity_mismatch",
            "mqtt.topic_identity_mismatch — dropped",
            topic=msg.topic,
        )

    kind = parts[4]
    if kind == "tele" and len(parts) >= 6:
        sample = _parse_telemetry(st, msg, edge, "/".join(parts[5:]))
        if sample is not None:
            if batch is not None:
                batch.append(sample)
            else:
                await record_sample(st, *sample)
        return
    if kind == "hb" and len(parts) == 5:
        await _flush_tele_batch(st, batch)
        return await _handle_heartbeat(st, msg, edge)
    if kind in ("cfg-req", "cfg-ack") and len(parts) == 5:
        await _flush_tele_batch(st, batch)
        return await _handle_cfg(st, msg, edge, kind)
    if kind == "vision" and len(parts) == 7 and parts[5] == "frame":
        await _flush_tele_batch(st, batch)
        return await vision_stream.handle_frame(st, msg, edge, parts[6])
    if kind == "vision" and len(parts) == 6 and parts[5] == "stat":
        await _flush_tele_batch(st, batch)
        return await vision_stream.handle_stat(st, msg, edge)
    if kind == "vision" and len(parts) == 6 and parts[5] == "caps":
        await _flush_tele_batch(st, batch)
        return await vision_stream.handle_caps(st, msg, edge)
    if kind == "vision" and len(parts) == 6 and parts[5] == "event":
        await _flush_tele_batch(st, batch)
        return await vision_events.handle_event(st, msg, edge)
    if kind == "vision" and len(parts) == 6 and parts[5] == "audit":
        await _flush_tele_batch(st, batch)
        return await vision_events.handle_audit(st, msg, edge)
    if kind == "vision" and len(parts) == 6 and parts[5] == "count":
        await _flush_tele_batch(st, batch)
        return await vision_events.handle_count(st, msg, edge)
    if kind == "logs" and len(parts) == 5:
        await _flush_tele_batch(st, batch)
        return await edgelogs.ingest_edge_log(
            st, org_id, site_id, edge_id, msg.payload
        )
    if kind == "cmd-resp" and len(parts) == 6:
        await _flush_tele_batch(st, batch)
        return _handle_cmd_resp(st, msg, org_id, edge_id)
    return _count(
        st, "mqtt_bad_topic", "unrecognized v2 subtree — dropped",
        topic=msg.topic,
    )


async def _handle_cfg(st: State, msg, edge, kind: str) -> None:
    try:
        payload = json.loads(msg.payload)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return _count(st, "cfg_bad_payload", f"bad {kind} payload", topic=msg.topic)
    if kind == "cfg-req":
        valid, have = parse_cfg_req(payload)
        if not valid:
            return _count(st, "cfg_bad_payload", "bad cfg-req payload", topic=msg.topic)
        return await st.cfgpub.on_request(edge, have)
    await st.cfgpub.on_ack(edge, payload)


def _parse_telemetry(st: State, msg, edge, path: str) -> tuple | None:
    # rule 3: the tag path must resolve to a tag of THAT site bound to THIS
    # edge — (site, path) keyed since T9; two orgs may share a path string.
    tag = st.registry.by_path(edge.site_id, path)
    if tag is None or tag.edge_id != edge.id:
        _count(
            st, "telemetry_unknown_tag", "telemetry_unknown_tag — dropping",
            topic=msg.topic,
        )
        return None
    try:
        payload = TelemetryMsg.model_validate_json(msg.payload)
    except Exception:
        _count(
            st, "telemetry_bad_payload", "bad telemetry payload", topic=msg.topic
        )
        return None
    ts = parse_ts(payload.ts)
    age = (utcnow() - ts).total_seconds()
    if age < -config.FUTURE_SKEW_S:
        _count(
            st, "telemetry_future_ts", "telemetry ts in the future — dropped",
            topic=msg.topic,
        )
        return None
    if age > config.HISTORY_MAX_AGE_S:
        _count(
            st, "telemetry_too_old", "telemetry older than 8h — dropped",
            topic=msg.topic,
        )
        return None
    return (tag, edge.org_id, edge.site_id, payload.v, payload.q, ts, payload.ts)


async def _handle_telemetry(st: State, msg, edge, path: str) -> None:
    sample = _parse_telemetry(st, msg, edge, path)
    if sample is not None:
        await record_sample(st, *sample)


async def _handle_heartbeat(st: State, msg, edge) -> None:
    was = st.edge_status()
    try:
        payload = json.loads(msg.payload)
        if not isinstance(payload, dict):
            payload = {}
    except (json.JSONDecodeError, UnicodeDecodeError):
        payload = {}
    is_v1_edge = edge.id == config.V1_EDGE_ID
    if is_v1_edge:
        st.edge.update(
            last_rx=time.monotonic(),
            last_heartbeat_ts=payload.get("ts"),
            clock_ok=payload.get("clock_ok"),
            adapter=payload.get("adapter"),
        )
    clock_ok = payload.get("clock_ok") if isinstance(payload.get("clock_ok"), bool) else None
    adapter = payload.get("adapter") if isinstance(payload.get("adapter"), str) else None
    buf_d = payload.get("buffer_depth") if isinstance(payload.get("buffer_depth"), int) else None
    buf_dr = payload.get("buffer_dropped") if isinstance(payload.get("buffer_dropped"), int) else None
    async with tenant_tx(st.pools.system, edge.org_id) as tc:
        await tc.execute(
            "UPDATE edges SET last_hb_at=now(), clock_ok=$2, adapter=$3,"
            " buffer_depth=COALESCE($4, buffer_depth),"
            " buffer_dropped=COALESCE($5, buffer_dropped) WHERE id=$1",
            edge.id, clock_ok, adapter, buf_d, buf_dr,
        )
    if is_v1_edge and st.edge_status() != was:
        # the tracked edge is the shim org's — scope the event to it
        st.ws.broadcast(st.health_event(), org_id=config.V1_ORG_ID)


def _handle_cmd_resp(st: State, msg, org_id: UUID, edge_id: UUID) -> None:
    try:
        payload = json.loads(msg.payload)
    except (json.JSONDecodeError, UnicodeDecodeError):
        log.warning("bad cmd-resp payload", extra={"topic": msg.topic})
        return
    if not isinstance(payload, dict):
        return
    cid, status = payload.get("command_id"), payload.get("status")
    if not cid or not status:
        log.warning("cmd-resp missing fields", extra={"topic": msg.topic})
        return
    if cid != msg.topic.rsplit("/", 1)[-1]:
        log.warning("cmd-resp id mismatch — dropped", extra={"topic": msg.topic})
        return
    # edge ops (test_source/browse) answer here, before any commands-table lookup
    if st.commands.resolve_op(cid, edge_id, payload):
        return
    # CONTRACT.v2 §6 names the field `reason`; `detail` tolerated for compat
    asyncio.ensure_future(
        st.commands.handle_response(
            cid, status, payload.get("reason") or payload.get("detail"),
            org_id, edge_id,
        )
    )
