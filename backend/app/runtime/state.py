"""Structured JSON logging and shared backend runtime state."""

from __future__ import annotations

import json
import logging
import os
import time
from datetime import datetime, timezone
from uuid import uuid4

from ..alarming.alarms import AlarmEngine
from ..alarming.insights import InsightEngine
from ..core import config
from ..core.broker import Broker
from ..core.ratelimit import RateLimiter
from ..datasources.publisher import CfgPublisher
from ..db.pool import Pools
from ..db.util import iso_z
from ..edge.commands import CommandManager
from ..edge.dynsec import DynsecAdmin, Reconciler
from ..edge.mqtt_client import MQTTBridge
from ..edge.registry import Registry
from ..edge.ws import WSManager
from ..iam.security import Security
from ..production.derived import DerivedEngine
from ..production.ingest import record_sample
from ..vision import stream as vision_stream
from ..vision.relay import FrameRelay
from .ingest import new_ingest_counters

START_TIME = time.monotonic()

_LOG_STD = {
    "name", "msg", "args", "levelname", "levelno", "pathname", "filename",
    "module", "exc_info", "exc_text", "stack_info", "lineno", "funcName",
    "created", "msecs", "relativeCreated", "thread", "threadName",
    "processName", "process", "message", "asctime", "taskName",
}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        obj = {
            "ts": iso_z(datetime.fromtimestamp(record.created, timezone.utc)),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
        }
        for k, v in record.__dict__.items():
            if k not in _LOG_STD and not k.startswith("_"):
                try:
                    json.dumps(v)
                    obj[k] = v
                except (TypeError, ValueError):
                    obj[k] = str(v)
        if record.exc_info:
            obj["exc"] = self.formatException(record.exc_info)
        return json.dumps(obj, separators=(",", ":"))


def setup_logging() -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(os.environ.get("LOG_LEVEL", "INFO"))
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)


class State:
    def __init__(self, pools: Pools):
        self.pools = pools
        self.instance_id: str = uuid4().hex
        self.broker = Broker.from_env()
        self.ws = WSManager(instance_id=self.instance_id)
        self.mqtt = MQTTBridge(
            config.MQTT_HOST, config.MQTT_PORT,
            username=config.MQTT_USER, password=config.MQTT_PASSWORD,
            ca_file=config.MQTT_CA_FILE,
        )
        # svc-dynsec-admin channel (doc 17 §2): provisioning API + reconciler
        self.dynsec = DynsecAdmin(
            config.MQTT_HOST, config.MQTT_PORT,
            config.DYNSEC_ADMIN_USER, config.DYNSEC_ADMIN_PASSWORD or "",
            ca_file=config.MQTT_CA_FILE,
        )
        self.reconciler = Reconciler(
            pools, self.dynsec, reconcile_s=config.DYNSEC_RECONCILE_S,
            svc_backend_pw_file=config.SVC_BACKEND_PW_FILE,
            tester_pw_file=config.TESTER_PW_FILE,
            edge_bootstrap_pw_file=config.EDGE_BOOTSTRAP_PW_FILE,
        )
        self.registry = Registry(pools.system)
        # v4 T4 rate budgets — in-process buckets (single replica; see
        # ratelimit.py for the horizontal-scale note)
        self.cmd_limiter = RateLimiter(
            config.RATE_COMMANDS_PER_TAG, config.RATE_COMMANDS_WINDOW_S
        )
        self.mutation_limiter = RateLimiter(
            config.RATE_MUTATIONS_PER_USER, config.RATE_MUTATIONS_WINDOW_S
        )
        # backchannel logout is an unauthenticated JWKS-verified endpoint —
        # each forged attempt burns a JWKS verify; keep a tight per-IP bucket
        self.logout_limiter = RateLimiter(
            config.RATE_LOGOUT_PER_IP, config.RATE_LOGOUT_WINDOW_S
        )
        # unauthenticated enroll endpoint: tight per-IP bucket (code guessing)
        self.enroll_limiter = RateLimiter(
            config.RATE_ENROLL_PER_IP, config.RATE_ENROLL_WINDOW_S
        )
        self.commands = CommandManager(
            pools, self.ws, self.mqtt, self.registry,
            cmd_limiter=self.cmd_limiter,
        )
        self.alarms = AlarmEngine(pools, self.ws, self.registry, broker=self.broker)
        self.cfgpub = CfgPublisher(pools, self.mqtt, self.registry)
        self.relay = FrameRelay(vision_stream.cameras_lookup(pools))
        self.insights = InsightEngine(pools, self.ws, self.registry)
        self.auth = Security(pools, self.ws)  # v4 T5 — OIDC verify + authz
        self.history_buf: list[tuple] = []
        self.derived = DerivedEngine(pools, self.registry, self._emit_derived)
        self.edge = {
            "last_rx": None,
            "last_heartbeat_ts": None,
            "clock_ok": None,
            "adapter": None,
        }
        self.counters = new_ingest_counters()
        self.db_ok = True

    async def _emit_derived(self, tag, org_id, site_id, v, q, ts) -> None:
        await record_sample(self, tag, org_id, site_id, v, q, ts)

    def edge_status(self) -> str:
        last = self.edge["last_rx"]
        if last is None or (time.monotonic() - last) > config.EDGE_STALE_AFTER_S:
            return "stale"
        return "up"

    def health_event(self) -> dict:
        return {
            "type": "health",
            "mqtt": "up" if self.mqtt.connected else "down",
            "edge": self.edge_status(),
        }
