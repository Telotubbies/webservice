# Vissointan — Multi-Factory SCADA, 3D Digital Twin & Vision AI Operations Console

> **PROPRIETARY — ALL RIGHTS RESERVED (ห้ามนำไปใช้ต่อ)**
> Copyright © 2026 Vissointan / Telotubbies. All Rights Reserved.
> ซอฟต์แวร์ ซอร์สโค้ด โมเดล 3 มิติ และเอกสารทั้งหมดในคลังข้อมูลนี้สงวนลิขสิทธิ์ทุกประการ **ห้ามคัดลอก ดัดแปลง แจกจ่าย หรือนำไปใช้ต่อ** โดยไม่ได้รับอนุญาตเป็นลายลักษณ์อักษร ดูรายละเอียดใน [LICENSE](LICENSE)

Enterprise multi-tenant industrial operations platform combining **Modbus TCP / Siemens S7 / OPC UA** edge ingestion, **ISA-101 Soft-Glare Daylight** operator console, **interactive 3D Digital Twin with modular machine builder**, **Purdue L0–L4 OT/IT network topology**, **YOLO/ONNX Vision AI CCTV**, **MFA-guarded PLC commands**, and a **Universal MCP Server** for AI-tool integration.

---

## Visual Showcase (World 1 — ISA-101 Soft-Glare Apple Studio Daylight)

### Public SaaS Landing & Sign-In
| Public Landing | Daylight Sign-In Wall |
| --- | --- |
| ![Landing](docs/screenshots/01-landing.png) | ![Sign In](docs/screenshots/02-signin.png) |

### 3D Digital Twin + Modular 3D Builder & Live Overview
| 3D Digital Twin & Modular Machine Builder | Overview (ISA-101 Moving Analog Indicators + Charts) |
| --- | --- |
| ![3D Twin](docs/screenshots/03-digital-twin-3d.png) | ![Overview](docs/screenshots/04-overview.png) |

### Enterprise OT/IT Network Topology (Purdue L0–L4) & Live Video Vision CCTV
| OT/IT Purdue Network Topology Map | Multi-Camera Vision AI CCTV Wall |
| --- | --- |
| ![Network Map](docs/screenshots/05-network-map.png) | ![Vision CCTV](docs/screenshots/06-vision-cctv.png) |

---

## Core Capabilities

- **Multi-Factory Ready**: Auto-adapting Overview & Moving Analog Indicators for any UNS tag tree + **6 one-click industry PLC templates** (Factory I/O Sorting, CNC Machining OPC UA, Packaging & Bottling, Boiler & Chiller Utilities, Water & Pump Station, Substation Energy Meter).
- **Interactive 3D Digital Twin & Modular Machine Builder**: Upload any factory `.glb` model or extend the yard live with 9 modular animated machines (6-Axis Robot Arm, Conveyor, Silo/Hopper, Vision Gantry, Hydraulic Piston, Valve, CNC Cell, Crane, Andon Beacon) with adjustable `1x / 2x / 4x` mechanics playback.
- **Enterprise OT/IT Network Topology Map**: 4-tier Purdue Model (`L4 Cloud SaaS → L3 Site Broker → L2 Edge Gateways → L1/L0 Field Equipment`) with live packet-flow animation, search/status filters, zoom, and click-to-inspect diagnostics.
- **Video-Backed Vision AI CCTV**: Live RTSP/MJPEG and looping MP4/WebM video tiles with ONNX inference telemetry and per-truck material classification decisions.
- **8-Hour Daily Ergonomics (ISA-101 / ISA-18.2)**: Low-glare Daylight surfaces (`#eceef2` / `#f8f9fb`), Moving Analog Indicators, Abnormal-Only 1-click filter, and single-key shift shortcuts (`1–6`, `/`, `Ctrl+K`, `?`).
- **Universal MCP Integration**: Standard JSON-RPC 2.0 stdio MCP server in [mcp-server/server.py](mcp-server/server.py) ([setup guide](mcp-server/README.md)) connecting Claude Desktop, Cursor, Antigravity, Windsurf, or VS Code to live factory telemetry, alarms, and non-destructive PLC command dry-runs.

---

## Architecture

```
edge-bridge ──MQTT 8883/TLS──> mosquitto ──> backend-worker ──> postgres (FORCE-RLS)
 (Modbus/S7/OPC UA/Vision)    (dynsec ACL)        │    ▲              │
 <──cmd / cmd-resp───────────────┘                ▼    │              ▼
                                             rabbitmq (quorum)  backend (api) ──REST/WS──> web (React + Three.js + uPlot)
        backend-scheduler (singleton) ───────────┴──> postgres       ├── Keycloak (OIDC + MFA)
                                                                     └── mcp-server (stdio JSON-RPC 2.0)
```

| Service | Build / Image | Role |
| --- | --- | --- |
| `postgres` | `postgres:16-alpine` | System of record — FORCE-RLS multi-tenancy, monthly historian partitions |
| `mosquitto` | `eclipse-mosquitto:2` | OT MQTT broker — TLS + dynamic-security per-device ACLs |
| `rabbitmq` | `rabbitmq:4.0.7-management-alpine` | WS fan-out (`wds.events`), quorum job queues (`wds.jobs`), DLQ |
| `keycloak` | `quay.io/keycloak/keycloak:26.4` | OIDC IdP (`wds` realm, PKCE, optional MFA step-up) |
| `backend` | `backend/` (`api` / `worker` / `scheduler`) | FastAPI REST + `/ws`, alarm/insight/command lifecycle engines |
| `edge-bridge` | `edge-bridge/` | Modbus TCP, Siemens S7, OPC UA & Vision runner |
| `web` | `web/` | React 19 + Tailwind v4 + Three.js + uPlot SPA (vendor-split bundle) |
| `mcp-server` | `mcp-server/` | Universal Model Context Protocol bridge for AI clients |
| `model-server` / `model-converter` | `model-server/`, `model-converter/` | ONNX Runtime inference + safe `.pt` → ONNX conversion |

---

## Quickstart

### Instant Frontend Demo (Zero Docker — Built-In Mock PLC + Live WS + Video CCTV)

```bash
cd web
MOCK_API=1 npm run dev
# Open http://localhost:5199  (Sign in with demo-admin or demo-operator)
```

### Full Enterprise Stack (Docker Compose)

```bash
cp .env.example .env
make secrets certs         # first run only: infra/secrets + dev TLS certs
make up                    # docker compose up -d --build --wait
make seed-dev              # seed realm test users + demo org memberships
```

### Universal MCP Client Setup

See [mcp-server/README.md](mcp-server/README.md) for drop-in JSON configs for Claude Desktop, Cursor, Antigravity, Windsurf, and VS Code.

---

## Documentation

- [docs/USER-GUIDE.md](docs/USER-GUIDE.md) — **คู่มือการใช้งานระบบฉบับสมบูรณ์** (บทบาทผู้ใช้, คีย์ลัด, 3D Twin & Polygon Inspector, 3D Builder, n8n Network Map, Vision AI CCTV, MCP, Troubleshooting)
- [docs/DESIGN-AND-MAINTENANCE.md](docs/DESIGN-AND-MAINTENANCE.md) — **Design System, Architecture Diagrams & Maintenance Handbook** (รวมงานเก่า–ใหม่, Mermaid diagrams, World 1 tokens, Motion contract, 3D batching, Infra/Sec guardrails และดัชนีเอกสารทั้งหมด)
- [DEPLOY.md](DEPLOY.md) — Production deployment, upgrade, backup/restore, and rollback guide
- [docs/PRE-DEPLOY-CHECKLIST.md](docs/PRE-DEPLOY-CHECKLIST.md) — Executive pre-deploy checklist and go/no-go gate
- [docs/architecture-enterprise.md](docs/architecture-enterprise.md) — 3-process backend split, RabbitMQ topology, Postgres FORCE-RLS
- [docs/db-operations.md](docs/db-operations.md) — Schema, migrations, RLS roles, and backup/restore runbook
- [CONTRACT.v2.md](CONTRACT.v2.md) — Multi-tenant REST, WS, MQTT topic, and OIDC contract

---

## License & Copyright

**Copyright © 2026 Vissointan / Telotubbies. All Rights Reserved.**

This repository and all of its contents are **Proprietary and Confidential**. No permission is granted to copy, modify, redistribute, fork for reuse, train AI models on, or use this software in whole or in part without prior written authorization from the copyright owner. See [LICENSE](LICENSE) for full legal terms (English & Thai).
