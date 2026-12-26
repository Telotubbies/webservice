# Vissointan — Multi-Factory SCADA, 3D Digital Twin & Vision AI Operations Console

> **PROPRIETARY — ALL RIGHTS RESERVED (ห้ามนำไปใช้ต่อ ห้ามแก้ไข ห้ามดัดแปลง)**
> Copyright © 2026 Vissointan / Telotubbies. All Rights Reserved.
> ซอฟต์แวร์ ซอร์สโค้ด โมเดล 3 มิติ ระบบดีไซน์ แผนผัง และเอกสารทั้งหมดในคลังข้อมูลนี้สงวนลิขสิทธิ์ทุกประการ **ห้ามนำไปใช้ต่อ ห้ามแก้ไข ห้ามดัดแปลง ห้ามคัดลอก ทำซ้ำ แจกจ่าย หรือนำไปสอน AI** โดยไม่ได้รับอนุญาตเป็นลายลักษณ์อักษรล่วงหน้า ดูรายละเอียดใน [LICENSE](LICENSE)

Enterprise multi-tenant industrial operations platform combining **Modbus TCP / Siemens S7 / OPC UA** edge ingestion, **ISA-101 Soft-Glare Apple Studio Daylight** operator console, **interactive 3D Digital Twin (zero-clone draw-call batching + Modular 3D Builder + Polygon Inspector)**, **n8n-grade Purdue L0–L4 OT/IT network topology editor**, **YOLO/ONNX Vision AI CCTV**, **MFA-guarded PLC commands**, and a **Universal MCP Server** for AI clients.

---

## Visual Showcase (World 1 — ISA-101 Soft-Glare Apple Studio Daylight)

### Public SaaS Landing & Daylight Sign-In
| Public Landing | Daylight Sign-In Wall |
| --- | --- |
| ![Landing](docs/screenshots/01-landing.png) | ![Sign In](docs/screenshots/02-signin.png) |

### 3D Digital Twin (Studio / Polygons / Wireframe + 3D Builder) & ISA-101 Overview
| 3D Digital Twin + Polygon HUD & 3D Builder | Overview (Moving Analog Indicators + Charts) |
| --- | --- |
| ![3D Twin](docs/screenshots/03-digital-twin-3d.png) | ![Overview](docs/screenshots/04-overview.png) |

### n8n-Grade OT/IT Network Topology (Purdue L0–L4) & Multi-Camera Video CCTV
| Interactive OT/IT Network Topology Editor | Multi-Camera Vision AI CCTV Wall |
| --- | --- |
| ![Network Map](docs/screenshots/05-network-map.png) | ![Vision CCTV](docs/screenshots/06-vision-cctv.png) |

---

## Architecture

```
edge-bridge ──MQTT 8883/TLS──> mosquitto ──> backend-worker ──> postgres (FORCE-RLS)
 (Modbus/S7/OPC UA/Vision)    (dynsec ACL)        │    ▲              │
 <──cmd / cmd-resp───────────────┘                ▼    │              ▼
                                             rabbitmq (quorum)  backend (api) ──REST/WS──> web (nginx + React SPA)
        backend-scheduler (singleton) ───────────┴──> postgres       ├── Keycloak (OIDC + MFA)
                                                                     └── mcp-server (stdio JSON-RPC 2.0)
```

In dev (`docker-compose.yml`), `backend` defaults to `WDS_PROCESS_ROLE=all` (opt-in `--profile split` adds `backend-worker` and `backend-scheduler`). In production (`docker-compose.prod.yml`), the backend runs split across `api`, `worker`, and singleton `scheduler` with hardened container limits (`cap_drop: [ALL]`, `no-new-privileges`, Postgres memory/shared-buffer tuning, and non-root `backup`).

| Service | Build / Image | Dev host port | Prod exposure | Role |
| --- | --- | --- | --- | --- |
| `postgres` | `postgres:16-alpine` | — (`5433` in test) | Internal | System of record — FORCE-RLS tenancy (`wds_app`/`wds_system`/`wds_owner`), monthly historian partitions |
| `mosquitto` | `eclipse-mosquitto:2` | `127.0.0.1:8883` | Public `8883` (TLS) | OT MQTT broker — TLS + WSS `:9001` (Cloudflare Tunnel), dynamic-security per-identity ACLs |
| `rabbitmq` | `rabbitmq:4.0.7-management-alpine` | `127.0.0.1:15672` (UI) | Internal `5672` only | Enterprise broker — `wds.events` WS fan-out, `wds.jobs` quorum queues, `wds.dlq` |
| `keycloak` | `quay.io/keycloak/keycloak:26.4` | `127.0.0.1:8080` | Internal | OIDC IdP — realm `wds`, public PKCE `wds-web`, `wds-api` audience, optional MFA |
| `backend` | `backend/` (`api` / `all`) | `127.0.0.1:8000` | Internal | FastAPI REST + `/ws`, OIDC RS256 verify, bounded LRU rate-limit & authz caches |
| `backend-worker` | `backend/` (`worker`) | — | Internal | MQTT micro-batch ingest, dynsec reconciler, RabbitMQ job consumers |
| `backend-scheduler` | `backend/` (`scheduler`) | — | Internal (`1` replica) | Rollups, monthly partitions, retention/alarm/export sweeps, insights |
| `edge-bridge` | `edge-bridge/` | — | `--profile demo` only | OT adapters (`sim`, `modbus`, `s7`, `opcua`) + vision runner + guarded write gate |
| `web` | `web/` | `127.0.0.1:5173` | Internal `:80` (proxy) | React 19 + Three.js + uPlot SPA behind hardened nginx (keepalive, rate-limit, CSP/HSTS) |
| `backup` | `infra/backup` | — | Prod overlay | Non-root scheduled `pg_dump -Fc` to S3 with retention |
| `model-server` / `model-converter` | `model-server/`, `model-converter/` | — | Internal / no-network | ONNX Runtime inference + sandboxed `.pt` → `.onnx` conversion (`ptscan.py`) |
| `mcp-server` | `mcp-server/` | stdio | Client-side | Universal JSON-RPC 2.0 MCP server for Claude Desktop, Cursor, Antigravity, VS Code |

---

## Core Capabilities

- **Multi-Factory Ready**: Auto-adapting Overview & ISA-101 Moving Analog Indicators for any UNS tag tree + **6 one-click industry PLC templates** (Factory I/O Sorting, CNC Machining OPC UA, Packaging & Bottling, Boiler & Chiller Utilities, Water & Pump Station, Substation Energy Meter).
- **High-Performance 3D Digital Twin & Modular 3D Builder**: Zero-clone static draw-call batching (`6,379 → 753` draw calls, `65–78 FPS` on 1.55M triangles), **Studio / Polygons / Wireframe** inspection modes with live Polygon HUD, `1x / 2x / 4x` mechanics playback, and 9 modular `.glb` machines.
- **n8n-Grade OT/IT Network Topology Editor (`/connect`)**: Drag-and-drop Purdue L4→L1 canvas with 20px Snap, Auto-Layout, Output→Input Bezier port wiring, 10-template Industrial Node Library, live Property Editor, `Test flow` trace, Minimap, and JSON export.
- **Video-Backed Vision AI CCTV**: Live RTSP/MJPEG and looping WebM/MP4 camera tiles with per-truck ONNX classification, keyboard event review (`C`/`W`), and YOLO ZIP export.
- **Universal MCP Integration**: Hardened stdio JSON-RPC 2.0 MCP server ([mcp-server/README.md](mcp-server/README.md)) with `http`/`https` SSRF guard, 4 MiB cap, token redaction, and non-destructive PLC dry-run checks.

---

## Deploy Readiness Status

Latest offline quality, security, and browser gates pass (2026-12-26). Run the live container integration suite on the target staging/production host following [DEPLOY.md](DEPLOY.md) and [docs/PRE-DEPLOY-CHECKLIST.md](docs/PRE-DEPLOY-CHECKLIST.md).

| Gate | Result |
| --- | --- |
| Contract & infra (`pytest tests/contract/`) | 1,459 passed, 0 failed (prod + pc compose overlays valid) |
| Edge Bridge PLC safety (`pytest edge-bridge/tests/`) | 76 passed, 0 failed |
| Universal MCP Server (`pytest mcp-server/test_server.py`) | 4 passed, 0 failed |
| Web (`bun test`, `oxlint`, `tsc -b`, `vite build`) | 77 test files passed, 0 lint/TS errors, build OK |
| Security static gates (`secret_scan.py`, `check_pins.py`) | 0 findings, 0 errors |
| Live Browser E2E (32 routes × Desktop 1440 & Mobile 390) | 32/32 passed, 0 console/HTTP errors, 0 broken images |
| Entry JS bundle | ~85 KB gzip (600 KB budget; vendor-split chunks) |
| 3D Twin Performance (`centrale-beton.glb`, 1.55M tris) | 753 draw calls, 65–78 FPS, 13.9 ms drag release |

---

## Quickstart

### Instant Frontend Demo (Zero Docker — Mock PLC + Live WS + Video CCTV)

```bash
cd web
MOCK_API=1 npm run dev
# Open http://localhost:5199  (Sign in with demo-admin or demo-operator)
```

### Full Enterprise Stack (Docker Compose)

```bash
cp .env.example .env
make secrets certs         # first run only: infra/secrets + dev TLS certs (gitignored)
make up                    # docker compose up -d --build --wait
make seed-dev              # dev only: realm test users + demo org memberships
open http://localhost:5173
```

---

## Documentation

- [docs/USER-GUIDE.md](docs/USER-GUIDE.md) — **คู่มือการใช้งานระบบฉบับสมบูรณ์** (บทบาทผู้ใช้, คีย์ลัด, 3D Twin & Polygon Inspector, 3D Builder, n8n Network Map, Vision AI CCTV, MCP, Troubleshooting)
- [docs/DESIGN-AND-MAINTENANCE.md](docs/DESIGN-AND-MAINTENANCE.md) — **Design System, Architecture Diagrams, Legacy ADRs & Maintenance Handbook** (Mermaid diagrams, World 1 tokens, Motion contract, 3D batching, Infra/Sec guardrails, Active Risk Register)
- [DEPLOY.md](DEPLOY.md) — Production deployment, upgrade, backup/restore, and rollback guide
- [docs/PRE-DEPLOY-CHECKLIST.md](docs/PRE-DEPLOY-CHECKLIST.md) — Executive pre-deploy checklist, system map, and go/no-go gate
- [docs/architecture-enterprise.md](docs/architecture-enterprise.md) — 3-process backend split, RabbitMQ topology, Postgres FORCE-RLS
- [docs/db-operations.md](docs/db-operations.md) — Schema, migrations, RLS roles, and backup/restore runbook
- [CONTRACT.v2.md](CONTRACT.v2.md) — Multi-tenant REST, WS, MQTT topic, and OIDC contract
- [mcp-server/README.md](mcp-server/README.md) — Universal MCP client setup (Claude Desktop, Cursor, Antigravity, VS Code)

---

## Testing

| Command | Needs | Covers |
| --- | --- | --- |
| `make test-contract` | nothing | unit + contract tests, compose/nginx/migration/RLS checks |
| `pytest edge-bridge/tests/ mcp-server/test_server.py` | nothing | PLC write gate, Modbus IO lock, spool, MCP security |
| `cd web && bun test && npm run lint && npm run build` | nothing | 77 frontend test files, oxlint, TypeScript, bundle build |
| `make test-security` | nothing | `secret_scan.py` + `check_pins.py` (live sweep: `pytest tests/security`) |
| `make up-test` then `make test-db` | test stack | tenant isolation and FORCE-RLS as `wds_app` / `wds_system` |
| `make test-integration` | test stack | REST, WS, MQTT TLS, commands, alarms, enrollment |
| `make test-perf` | test stack | history p95, WS fan-out, insight eval, bundle size, LCP |

---

## License & Copyright

**Copyright © 2026 Vissointan / Telotubbies. All Rights Reserved.**

This repository and all of its contents are **Proprietary and Confidential**. No permission is granted to use, reuse, copy, edit, alter, modify, adapt, create derivative works from, redistribute, fork, reverse engineer, or train AI models on this software in whole or in part without prior written authorization from the copyright holder. See [LICENSE](LICENSE) for full legal terms (English & Thai — ห้ามนำไปใช้ต่อ ห้ามแก้ไข ห้ามดัดแปลง).
