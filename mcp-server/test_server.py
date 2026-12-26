"""Unit tests for mcp-server/server.py security and validation guards."""
from __future__ import annotations

import importlib.util
from pathlib import Path

import pytest

_SPEC = importlib.util.spec_from_file_location(
    "vissointan_mcp_server",
    Path(__file__).resolve().parent / "server.py",
)
assert _SPEC and _SPEC.loader
mcp = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(mcp)


def test_validate_base_url_blocks_non_http_schemes():
    assert mcp.validate_base_url("http://localhost:5199/") == "http://localhost:5199"
    assert mcp.validate_base_url("https://ops.example.com") == "https://ops.example.com"
    for bad in ("file:///etc/passwd", "ftp://10.0.0.1", "javascript:alert(1)", "http://"):
        with pytest.raises(ValueError):
            mcp.validate_base_url(bad)


def test_api_path_must_stay_under_api_prefix():
    with pytest.raises(ValueError):
        mcp._api("GET", "/metrics")


def test_redact_secret_masks_token():
    assert mcp.redact_secret("err Bearer wds_sk_secret123 failed", "wds_sk_secret123") == "err Bearer [REDACTED] failed"


def test_dry_run_plc_command_validates_inputs():
    with pytest.raises(ValueError, match="tag"):
        mcp.handle_tool("dry_run_plc_command", {"tag": "bad tag\n", "value": 1, "reason": "ok"})
    with pytest.raises(ValueError, match="reason"):
        mcp.handle_tool("dry_run_plc_command", {"tag": "plant1.mixer.cmd", "value": 1, "reason": "   "})
    with pytest.raises(ValueError, match="Setpoint"):
        mcp.handle_tool("dry_run_plc_command", {"tag": "plant1.mixer.cmd", "value": "rm -rf", "reason": "test"})
