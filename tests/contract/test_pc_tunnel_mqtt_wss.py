"""Contract tests for Local PC + Cloudflare Tunnel overlay and MQTT-over-WSS support."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
EDGE_DIR = ROOT / "edge-bridge"
if str(EDGE_DIR) not in sys.path:
    sys.path.insert(0, str(EDGE_DIR))


def test_mosquitto_and_nginx_enable_mqtt_websockets():
    mosq = (ROOT / "infra" / "mosquitto.conf").read_text(encoding="utf-8")
    assert "listener 9001" in mosq
    assert "protocol websockets" in mosq
    assert "allow_anonymous false" in mosq

    nginx = (ROOT / "web" / "nginx.conf").read_text(encoding="utf-8")
    assert "location = /mqtt" in nginx
    assert "proxy_pass http://mosquitto:9001;" in nginx
    assert "Upgrade $http_upgrade" in nginx


def test_edge_bridge_supports_mqtt_websockets_config(monkeypatch):
    from edge_bridge.config import Config
    from edge_bridge.mqtt_bridge import MqttBridge

    monkeypatch.setenv("MQTT_HOST", "console.example.com")
    monkeypatch.setenv("MQTT_PORT", "443")
    monkeypatch.setenv("MQTT_TRANSPORT", "websockets")
    monkeypatch.setenv("MQTT_WS_PATH", "/mqtt")

    cfg = Config.from_env()
    assert cfg.mqtt_transport == "websockets"
    assert cfg.mqtt_ws_path == "/mqtt"
    assert cfg.mqtt_port == 443

    # Construct MqttBridge with websockets transport (no network call)
    bridge = MqttBridge(
        cfg.mqtt_host,
        cfg.mqtt_port,
        client_id="edge-test-ws",
        transport=cfg.mqtt_transport,
        ws_path=cfg.mqtt_ws_path,
        spool=False,  # type: ignore[arg-type]
    )
    assert bridge._client._transport == "websockets"

    with pytest.raises(ValueError, match="unsupported mqtt transport"):
        MqttBridge("localhost", 8883, client_id="bad", transport="quic", spool=False)  # type: ignore[arg-type]


def test_pc_cloudflare_compose_overlay_validates_and_has_no_plaintext_token():
    pc_yml = (ROOT / "docker-compose.pc.yml").read_text(encoding="utf-8")
    assert "cloudflare/cloudflared:2025.2.1" in pc_yml
    assert "/run/secrets/cloudflare_tunnel_token" in pc_yml

    env = dict(os.environ)
    env.setdefault("PUBLIC_URL", "https://console.example.com")
    env.setdefault("BACKUP_S3_ENDPOINT", "http://garage:3900")
    res = subprocess.run(
        [
            "docker", "compose",
            "-f", "docker-compose.yml",
            "-f", "docker-compose.prod.yml",
            "-f", "docker-compose.pc.yml",
            "config", "-q",
        ],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
    )
    assert res.returncode == 0, res.stderr


def test_default_offline_write_window_is_30s_and_edge_enroll_script_is_valid():
    from app.vision.rulecfg import _plan_window
    from edge_bridge.vision.rules import DEFAULT_OFFLINE_WINDOW_S

    assert _plan_window(None) == 30
    assert _plan_window({}) == 30
    assert DEFAULT_OFFLINE_WINDOW_S == 30

    script = ROOT / "scripts" / "ops" / "edge-enroll.sh"
    assert script.is_file()
    text = script.read_text(encoding="utf-8")
    assert "MQTT_TRANSPORT" in text and "MQTT_WS_PATH" in text and "ENROLL_CODE" in text
