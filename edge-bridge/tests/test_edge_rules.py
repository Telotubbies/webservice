"""OT Fail-Safe reconnect auto-disarm tests for edge_bridge.vision.rules.

Proves that:
  (a) a brief MQTT disconnect within `offline_write_window_s` does NOT disarm;
  (b) a disconnect at/beyond `offline_write_window_s` latches `reconnect_disarmed`
      across MQTT reconnect so AI PLC writes remain blocked (`reconnect_disarmed`)
      even after the link recovers;
  (c) receiving a fresh cloud cfg/arming update clears the latch cleanly, while
      stale/duplicate cfg versions do not.
"""

from __future__ import annotations

import json
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import edge_bridge.vision.rules as rules_mod  # noqa: E402
from edge_bridge.adapters.base import Quality, TagValue, WriteResult  # noqa: E402
from edge_bridge.cfg import AdapterHolder, CfgClient  # noqa: E402
from edge_bridge.vision.rules import DEFAULT_OFFLINE_WINDOW_S, RuleEngine  # noqa: E402


def _det(cid=0, score=0.9):
    return {"class_id": cid, "score": score, "bbox": [0.1, 0.1, 0.2, 0.2]}


class _FakeAdapter:
    name = "fake"

    def __init__(self):
        self.writes: list[tuple[str, object]] = []
        self._meta = {"site.a.b.motor": {"writable": True}}

    def tag_map(self):
        return self._meta

    def read_all(self):
        return [TagValue(name="site.a.b.motor", v=False, q=Quality.GOOD,
                         ts=datetime.now(timezone.utc))]

    def write(self, tag, value):
        self.writes.append((tag, value))
        return WriteResult.done()

    def close(self):
        pass


class _FakeBridge:
    def __init__(self, online=True):
        self.connected = threading.Event()
        if online:
            self.connected.set()
        self.events: list[dict] = []
        self.audits: list[dict] = []
        self.acks: list[dict] = []

    def subscribe(self, topic, qos=1):
        pass

    def publish_json(self, topic, payload, qos=1):
        if topic.endswith("/event"):
            self.events.append(payload)
        elif topic.endswith("/audit"):
            self.audits.append(payload)
        elif topic.endswith("/cfg-ack"):
            self.acks.append(payload)
        return self.connected.is_set()


class _FakeCfg:
    site_code = "site"
    enrolled = False
    state_key = None
    vision_event_topic = "v2/o/s/e/vision/event"
    vision_audit_topic = "v2/o/s/e/vision/audit"
    vision_count_topic = "v2/o/s/e/vision/count"
    cfg_topic = "v2/o/s/e/cfg"
    cfg_req_topic = "v2/o/s/e/cfg-req"
    cfg_ack_topic = "v2/o/s/e/cfg-ack"

    def __init__(self, state_dir: str):
        self.state_dir = state_dir

    def credentials(self):
        return "user", "pw-secret"


class _FakeClock:
    clock_ok = True

    def now(self):
        return datetime.now(timezone.utc)


def _rule(rule_id="r1", offline_write_window_s=None, dry_run=False):
    r = {
        "id": rule_id,
        "name": "test",
        "enabled": True,
        "dry_run": dry_run,
        "conditions": {"class_ids": [0], "min_score": 0.5},
        "actions": [{"kind": "plc_write", "tag_path": "a/b/motor", "value": True}],
    }
    if offline_write_window_s is not None:
        r["offline_write_window_s"] = offline_write_window_s
    return r


def _cam(rules, window_s=DEFAULT_OFFLINE_WINDOW_S, cid="c1"):
    gate = {"control_enabled": True, "ai_plc_write": True}
    if window_s is not None:
        gate["offline_write_window_s"] = window_s
    return {
        "id": cid,
        "enabled": True,
        "gate": gate,
        "model": {"version_id": "mv1", "placement": "edge", "class_config": {}},
        "rules": rules,
    }


def _engine(tmp_path, online=True):
    adapter = _FakeAdapter()
    bridge = _FakeBridge(online=online)
    cfg = _FakeCfg(str(tmp_path))
    holder = AdapterHolder(adapter, 1000)
    engine = RuleEngine(holder, bridge, cfg, str(tmp_path), clock=_FakeClock())
    return engine, adapter, bridge, cfg, holder


def _wait_writes(adapter, n=1, timeout=3.0):
    end = time.time() + timeout
    while time.time() < end and len(adapter.writes) < n:
        time.sleep(0.02)
    return adapter.writes


def test_brief_disconnect_within_window_does_not_disarm(tmp_path, monkeypatch):
    """(a) A brief outage shorter than offline_write_window_s must NOT disarm."""
    monkeypatch.setattr(rules_mod, "MIN_REFIRE_S", 0.0)
    e, adapter, bridge, _cfg, _holder = _engine(tmp_path)
    cam = _cam([_rule()], window_s=30)

    # Brief 5s disconnect (< 30s window) followed by reconnect
    bridge.connected.clear()
    e.note_disconnected(bridge)
    e._offline_since = time.monotonic() - 5.0
    bridge.connected.set()
    e.note_connected(bridge)

    assert e.reconnect_disarmed is False
    e.on_detections(cam, [_det()], None)
    assert _wait_writes(adapter, 1) == [("site.a.b.motor", True)]
    e._pool.shutdown(wait=True)
    assert e.reconnect_disarmed is False


def test_outage_beyond_window_latches_disarm_across_reconnect(tmp_path, monkeypatch):
    """(b) Outage >= offline_write_window_s latches disarm across reconnect until re-armed."""
    monkeypatch.setattr(rules_mod, "MIN_REFIRE_S", 0.0)
    e, adapter, bridge, _cfg, _holder = _engine(tmp_path)
    cam = _cam([_rule()], window_s=30)

    # Silent outage > 30s (no detections while offline), then MQTT reconnects
    bridge.connected.clear()
    e.note_disconnected(bridge)
    e._offline_since = time.monotonic() - 45.0
    bridge.connected.set()
    e.note_connected(bridge)

    # First post-reconnect fire is blocked with reconnect_disarmed
    e.on_detections(cam, [_det()], None)
    # Clear edge-trigger and fire again: latch must remain active
    e.on_detections(cam, [], None)
    e.on_detections(cam, [_det()], None)
    e._pool.shutdown(wait=True)

    assert e.reconnect_disarmed is True
    assert adapter.writes == []
    assert [ev["blocked_reason"] for ev in bridge.events] == [
        "reconnect_disarmed",
        "reconnect_disarmed",
    ]


def test_offline_block_then_reconnect_remains_disarmed(tmp_path, monkeypatch):
    """(b2) Write blocked by offline_window while down stays blocked as reconnect_disarmed when back up."""
    monkeypatch.setattr(rules_mod, "MIN_REFIRE_S", 0.0)
    e, adapter, bridge, _cfg, _holder = _engine(tmp_path, online=False)
    cam = _cam([_rule()], window_s=30)

    e.note_disconnected(bridge)
    e._offline_since = time.monotonic() - 35.0
    e.on_detections(cam, [_det()], None)
    assert bridge.events[-1]["blocked_reason"] == "offline_window"
    assert e.reconnect_disarmed is True

    # Reconnect without a fresh cloud config/arming update
    bridge.connected.set()
    e.note_connected(bridge)
    e.on_detections(cam, [], None)
    e.on_detections(cam, [_det()], None)
    e._pool.shutdown(wait=True)

    assert adapter.writes == []
    assert bridge.events[-1]["blocked_reason"] == "reconnect_disarmed"


def test_fresh_config_update_clears_reconnect_disarm_latch(tmp_path, monkeypatch):
    """(c) A fresh cloud cfg/arming update clears the latch; stale/duplicate versions do not."""
    monkeypatch.setattr(rules_mod, "MIN_REFIRE_S", 0.0)
    e, adapter, bridge, cfg, holder = _engine(tmp_path)
    # Keep the fake PLC adapter across empty-sources cfg pushes in this unit test
    monkeypatch.setattr(holder, "swap", lambda _a, _p, **_kw: adapter)
    cam = _cam([_rule()], window_s=30)

    cfg_client = CfgClient(cfg, holder, bridge, cfg.site_code,
                           on_cfg_applied=e.note_config_applied)
    # Apply initial version 1 while online
    msg_v1 = SimpleNamespace(
        retain=False,
        payload=json.dumps({"version": 1, "sources": [], "cameras": [cam]}).encode(),
    )
    cfg_client.handle(msg_v1)

    # Simulate outage > 30s and reconnect
    bridge.connected.clear()
    e.note_disconnected(bridge)
    e._offline_since = time.monotonic() - 60.0
    bridge.connected.set()
    e.note_connected(bridge)

    e.on_detections(cam, [_det()], None)
    assert e.reconnect_disarmed is True
    assert adapter.writes == []
    assert bridge.events[-1]["blocked_reason"] == "reconnect_disarmed"

    # Re-delivering the old/same version 1 must NOT clear the latch
    cfg_client.handle(msg_v1)
    assert e.reconnect_disarmed is True

    # Fresh cloud cfg/arming update (version 2) clears the latch cleanly
    msg_v2 = SimpleNamespace(
        retain=False,
        payload=json.dumps({"version": 2, "sources": [], "cameras": [cam]}).encode(),
    )
    cfg_client.handle(msg_v2)
    assert e.reconnect_disarmed is False

    # Re-trigger rule: PLC write now succeeds
    e.on_detections(cam, [], None)
    e.on_detections(cam, [_det()], None)
    assert _wait_writes(adapter, 1) == [("site.a.b.motor", True)]
    e._pool.shutdown(wait=True)
