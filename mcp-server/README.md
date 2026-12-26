# Vissointan Universal MCP Server

Standard **Model Context Protocol (JSON-RPC 2.0 over stdio)** server exposing Vissointan live factory telemetry, ISA-18.2 alarms, AI insights, and non-destructive PLC command dry-runs to **any MCP-compatible application** (Claude Desktop, Cursor, Antigravity, VS Code Copilot, Windsurf, Cline, Zed).

## Available Tools

| Tool | Description |
| --- | --- |
| `factory_health` | Platform, DB, MQTT, and edge gateway health |
| `list_tags` | List UNS PLC tags with writable flags and units |
| `read_live_values` | Live tag values, quality, and timestamps |
| `list_alarms` | Active/open or historical ISA-18.2 alarms |
| `list_insights` | Open AI anomaly/drift insights |
| `dry_run_plc_command` | Non-destructive RBAC/interlock/range safety check (`dry_run: true`) |

## Quick Configuration (Claude Desktop / Cursor / Antigravity / Windsurf)

```json
{
  "mcpServers": {
    "vissointan-factory": {
      "command": "python",
      "args": ["E:/03_Thesis/webservice/mcp-server/server.py"],
      "env": {
        "VISSOINTAN_URL": "http://localhost:5199",
        "VISSOINTAN_TOKEN": "demo-admin"
      }
    }
  }
}
```

## Security Notice

- Uses scoped Vissointan Bearer API tokens (respecting RBAC + PostgreSQL FORCE-RLS per organization).
- `dry_run_plc_command` always enforces `dry_run: true`; live hardware writes remain strictly gated behind operator confirmation & MFA inside the Vissointan console.
