#!/usr/bin/env python3
"""Vissointan Universal MCP Server (Model Context Protocol — JSON-RPC 2.0 over stdio).

Allows ANY MCP-compatible client (Claude Desktop, Cursor, Antigravity, VS Code,
Windsurf, etc.) to inspect live factory telemetry, alarms, 3D plant models,
edge gateway health, and safely dry-run PLC commands against a Vissointan server.

Environment variables:
  VISSOINTAN_URL     Base URL of Vissointan API (default: http://localhost:5199)
  VISSOINTAN_TOKEN   Scoped Bearer API key or dev token (required)

Run:
  python mcp-server/server.py
"""
from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

BASE_URL = os.environ.get("VISSOINTAN_URL", "http://localhost:5199").rstrip("/")
API_TOKEN = os.environ.get("VISSOINTAN_TOKEN", "")
SERVER_INFO = {"name": "vissointan-factory-mcp", "version": "1.1.0"}
MAX_RESPONSE_BYTES = 4 * 1024 * 1024  # 4 MiB hard cap prevents OOM on runaway payloads
REQUEST_TIMEOUT_S = 10.0
_TAG_RE = re.compile(r"^[A-Za-z0-9_./:-]{1,200}$")


def validate_base_url(url: str) -> str:
    """Enforce http/https scheme only — prevents file:// or ftp:// SSRF via urllib."""
    parsed = urllib.parse.urlsplit(url.strip().rstrip("/"))
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError(f"VISSOINTAN_URL must use http:// or https:// with a host (got {parsed.scheme!r})")
    return url.strip().rstrip("/")


def redact_secret(text: str, token: str = "") -> str:
    tok = token or API_TOKEN
    if tok and tok in text:
        return text.replace(tok, "[REDACTED]")
    return text


TOOLS = [
    {
        "name": "factory_health",
        "description": "Check Vissointan platform, database, MQTT broker, and edge gateway health.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "list_tags",
        "description": "List all UNS PLC tags registered in the active factory site (writable flags and units).",
        "inputSchema": {
            "type": "object",
            "properties": {"query": {"type": "string", "description": "Optional substring filter"}},
            "additionalProperties": False,
        },
    },
    {
        "name": "read_live_values",
        "description": "Read latest live PLC/sensor tag values, quality, and timestamps.",
        "inputSchema": {
            "type": "object",
            "properties": {"prefix": {"type": "string", "description": "Optional tag prefix filter"}},
            "additionalProperties": False,
        },
    },
    {
        "name": "list_alarms",
        "description": "List active, acknowledged, or recent ISA-18.2 plant alarms.",
        "inputSchema": {
            "type": "object",
            "properties": {"only_open": {"type": "boolean", "default": True}},
            "additionalProperties": False,
        },
    },
    {
        "name": "list_insights",
        "description": "List AI anomaly/drift insights raised on plant signals.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "dry_run_plc_command",
        "description": "Run a non-destructive dry-run safety check (RBAC, interlocks, range) for a PLC write command. Never writes to hardware.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "tag": {"type": "string", "description": "Full UNS tag name"},
                "value": {"description": "Proposed setpoint number or boolean"},
                "reason": {"type": "string", "description": "Operator reason"},
            },
            "required": ["tag", "value", "reason"],
            "additionalProperties": False,
        },
    },
]


def _api(method: str, path: str, body: dict[str, Any] | None = None, *, base_url: str | None = None) -> Any:
    root = validate_base_url(base_url if base_url is not None else BASE_URL)
    if not path.startswith("/api/"):
        raise ValueError("API path must start with /api/")
    url = f"{root}{path}"
    data = json.dumps(body, allow_nan=False).encode("utf-8") if body is not None else None
    headers = {"Accept": "application/json", "User-Agent": "vissointan-mcp/1.1"}
    if API_TOKEN:
        headers["Authorization"] = f"Bearer {API_TOKEN}"
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_S) as resp:
            raw = resp.read(MAX_RESPONSE_BYTES + 1)
            if len(raw) > MAX_RESPONSE_BYTES:
                raise RuntimeError(f"Response from {path} exceeded {MAX_RESPONSE_BYTES} byte safety cap")
            return json.loads(raw.decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = redact_secret(exc.read(4096).decode("utf-8", errors="replace"))
        raise RuntimeError(f"HTTP {exc.code} from {path}: {detail}") from exc


def handle_tool(name: str, args: dict[str, Any]) -> Any:
    if name == "factory_health":
        return _api("GET", "/api/health")
    if name == "list_tags":
        tags = _api("GET", "/api/tags")
        q = str(args.get("query") or "").lower().strip()
        if q and isinstance(tags, list):
            tags = [t for t in tags if q in str(t.get("name", "")).lower()]
        return tags
    if name == "read_live_values":
        rows = _api("GET", "/api/latest")
        pref = str(args.get("prefix") or "").lower().strip()
        if pref and isinstance(rows, list):
            rows = [r for r in rows if pref in str(r.get("name", "")).lower()]
        return rows
    if name == "list_alarms":
        alarms = _api("GET", "/api/alarms")
        if args.get("only_open", True) and isinstance(alarms, list):
            alarms = [a for a in alarms if a.get("state") != "cleared"]
        return alarms
    if name == "list_insights":
        return _api("GET", "/api/insights?state=open")
    if name == "dry_run_plc_command":
        tag = str(args.get("tag") or "").strip()
        reason = str(args.get("reason") or "").strip()
        val = args.get("value")
        if not _TAG_RE.fullmatch(tag):
            raise ValueError("Invalid UNS tag format")
        if not reason or len(reason) > 240:
            raise ValueError("Operator reason is required (1-240 chars)")
        if not isinstance(val, (bool, int, float)):
            raise ValueError("Setpoint value must be a number or boolean")
        return _api("POST", "/api/commands", {
            "tag": tag,
            "value": val,
            "reason": reason,
            "dry_run": True,
        })
    raise ValueError(f"Unknown tool: {name}")


def respond(msg_id: Any, result: Any = None, error: dict[str, Any] | None = None) -> None:
    payload: dict[str, Any] = {"jsonrpc": "2.0", "id": msg_id}
    if error is not None:
        payload["error"] = error
    else:
        payload["result"] = result
    sys.stdout.write(json.dumps(payload) + "\n")
    sys.stdout.flush()


def main() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue
        method = req.get("method")
        msg_id = req.get("id")
        if method == "initialize":
            respond(msg_id, {
                "protocolVersion": "2024-11-05",
                "serverInfo": SERVER_INFO,
                "capabilities": {"tools": {}},
            })
        elif method == "notifications/initialized":
            continue
        elif method == "tools/list":
            respond(msg_id, {"tools": TOOLS})
        elif method == "tools/call":
            params = req.get("params") or {}
            try:
                out = handle_tool(params.get("name", ""), params.get("arguments") or {})
                respond(msg_id, {"content": [{"type": "text", "text": json.dumps(out, ensure_ascii=False, indent=2)}]})
            except Exception as exc:
                respond(msg_id, {"isError": True, "content": [{"type": "text", "text": redact_secret(str(exc))}]})
        elif msg_id is not None:
            respond(msg_id, error={"code": -32601, "message": f"Method not found: {method}"})


if __name__ == "__main__":
    main()
