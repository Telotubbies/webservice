# Vissointan — Design System, Architecture & Maintenance Guide

> เอกสารหลักฉบับรวม (Single Source of Truth) สำหรับทีมวิศวกรและผู้ดูแลระบบ ครอบคลุมทั้งสถาปัตยกรรมเดิม (v1–v4) และการปรับโฉมล่าสุด (World 1 ISA-101 Daylight, 3D Modular Digital Twin + Batching, n8n Network Topology Editor, Universal MCP Server, Performance/Infra/Security Hardening และ Web Motion System)

---

## 1. ประวัติการพัฒนา (Old → New Consolidation)

ระบบผ่านการพัฒนา 3 ช่วงหลัก โดยโครงสร้างข้อมูลและสัญญาความปลอดภัยรุ่นเดิมยังคงทำงานร่วมกับ UI รุ่นใหม่อย่างสมบูรณ์:

| ช่วง | สถาปัตยกรรม / ดีไซน์เดิม (Legacy) | สถานะปัจจุบัน (Current) | เอกสารอ้างอิงเดิม |
| --- | --- | --- | --- |
| **v1–v3 Core** | FastAPI process เดียว + SQLite + static Mosquitto passwd/ACL + 2D mimic | Postgres 16 `FORCE-RLS` + 3-process split (`api`/`worker`/`scheduler`) + Mosquitto `dynsec` + RabbitMQ Quorum | [CONTRACT.v2.md](../CONTRACT.v2.md), [architecture-enterprise.md](architecture-enterprise.md), [adr/0004-rabbitmq-and-process-split.md](adr/0004-rabbitmq-and-process-split.md) |
| **UI Theme** | Landing แบบ Hex dark-noir (`#14141c`, `#f5c0c0`, Space Grotesk, marquee ticker) + Console dark sidebar | **World 1 — ISA-101 Soft-Glare Apple Studio Daylight** (`#eceef2` / `#f8f9fb` / `#0071e3`) ใช้สีเดียวกันทั้ง Landing, Sign-In และ Console | [web/DESIGN.md](../web/DESIGN.md) (archive), [redesign/corporate-critique-and-sci-eng-spec.md](redesign/corporate-critique-and-sci-eng-spec.md) |
| **3D Twin** | โหลด `.glb` เดี่ยวแบบ 6,379 draw calls (~23 FPS), raycast ทั้งฉากทุก click/drag | Zero-clone draw-call batching (**6,379 → 753 calls, 65–78 FPS**), Box3 raycast + drag guard, **3D Builder** 9 โมเดล, โหมด **Studio / Polygons / Wireframe** + Polygon HUD | [plant-twin.md](plant-twin.md) |
| **Network Map** | ผัง SVG แบบอ่านอย่างเดียว | **n8n-grade Interactive Topology Editor** (ลากโหนด, Snap 20px, ต่อสาย Output→Input, คลังโหนด 10 ชนิด, Property Editor, `Test flow`, Minimap, JSON export) | `web/src/features/devices/NetworkMapPage.tsx` |
| **Vision & AI** | ภาพนิ่ง SVG mock | วิดีโอ CCTV `.webm` วนลูป + ONNX sidecar + **Universal MCP Server** (JSON-RPC 2.0 stdio สำหรับ Claude/Cursor/Antigravity/VS Code) | [mcp-server/README.md](../mcp-server/README.md), [aggregate-ai.md](aggregate-ai.md) |
| **Infra & Sec** | Nginx proxy พื้นฐาน, container ไม่มี limits/cap_drop, cache ไม่จำกัดขนาด | Nginx keepalive + rate-limit + HSTS + CSP, Docker `cap_drop: [ALL]` + `no-new-privileges` + Postgres tuning, Bounded LRU caches (`50k`/`10k`) | [DEPLOY.md](../DEPLOY.md), [PRE-DEPLOY-CHECKLIST.md](PRE-DEPLOY-CHECKLIST.md), [security/iec62443-mapping.md](security/iec62443-mapping.md) |

---

## 2. แผนผังสถาปัตยกรรมระบบ (System Diagrams)

### 2.1 Purdue L0–L4 OT/IT & Cloud Architecture

```mermaid
flowchart LR
  subgraph L01["L0/L1 · Plant Floor Assets"]
    PLC["PLC Controllers (Modbus TCP / Siemens S7 / OPC UA)"]
    CAM["IP CCTV Cameras (RTSP / H.264 / WebM)"]
  end

  subgraph L2["L2 · Edge Zone"]
    EB["edge-bridge (Python · Spool · Write Gate)"]
    MS["model-server (ONNX Runtime :9000)"]
  end

  subgraph L3["L3 · Site Broker & Edge Proxy"]
    MQ["mosquitto (TLS :8883 / WSS :9001 · dynsec ACL)"]
    NGX["web nginx (:80 · Keepalive · Rate Limit · CSP/HSTS)"]
  end

  subgraph L4["L4 · Cloud Core & Multi-Tenant Plane"]
    API["backend api (FastAPI REST + /ws)"]
    WRK["backend-worker (Ingest · Dynsec · Jobs)"]
    SCH["backend-scheduler (Singleton Rollups · Sweeps)"]
    RMQ["rabbitmq (Quorum Queues · wds.events Fan-out)"]
    PG["postgres 16 (FORCE-RLS · Monthly Historian)"]
    KC["keycloak 26.4 (OIDC RS256 · PKCE · MFA)"]
    BKP["backup (Non-root pg_dump -> S3 Garage)"]
  end

  subgraph CLIENTS["Operators & AI Tools"]
    SPA["React 19 SPA (Three.js · uPlot · ISA-101 Daylight)"]
    MCP["mcp-server (Universal JSON-RPC 2.0 stdio)"]
  end

  PLC <--> EB
  CAM --> EB
  EB <--> MS
  EB <-->|"MQTT TLS / WSS :443"| MQ
  MQ <--> WRK
  WRK <--> RMQ
  RMQ <--> API
  WRK --> PG
  SCH --> PG
  API <--> PG
  API -.->|"JWKS / Backchannel"| KC
  PG --> BKP
  NGX <-->|"/api, /ws"| API
  NGX <-->|"/realms/wds"| KC
  NGX <-->|"/mqtt"| MQ
  SPA <-->|"HTTPS / WSS"| NGX
  MCP <-->|"Scoped Bearer REST"| NGX
```

### 2.2 Guarded PLC Write Command Sequence (IEC 62443 Safety Path)

```mermaid
sequenceDiagram
  autonumber
  actor Op as Operator (Browser)
  participant Ngx as Nginx Edge
  participant Api as Backend API
  participant DB as Postgres (FORCE-RLS)
  participant Mq as Mosquitto (TLS)
  participant Edge as edge-bridge
  participant Plc as Field PLC

  Op->>Ngx: POST /api/commands (tag, value, reason, dry_run?)
  Ngx->>Api: Forward + X-Real-IP (limit_req 60r/s)
  Api->>Api: OriginGuard + OIDC RS256 + MFA Step-Up check
  Api->>Api: RateLimiter (5 cmd/10s per user+tag, LRU 50k cap)
  Api->>DB: Check RBAC role, area scope, writable flag & range
  alt dry_run = true (or MCP dry_run_plc_command)
    Api-->>Op: 200 OK (validation outcome, zero hardware write)
  else Live write approved
    Api->>DB: Insert command row + SHA-256 hash-chained audit log
    Api->>Mq: Publish cmd/{org}/{site}/{edge}
    Mq->>Edge: Deliver command payload
    Edge->>Edge: Verify TTL, NTP clock skew, Modbus IO lock & write gate
    Edge->>Plc: Write coil / holding register
    Plc-->>Edge: Ack / actual value
    Edge->>Mq: Publish cmd-resp
    Mq->>Api: Fan-out status via RabbitMQ -> /ws (operators only)
    Api-->>Op: Live command outcome update
  end
```

### 2.3 Frontend Data, Lazy Chunks & 3D Rendering Pipeline

```mermaid
flowchart TD
  BOOT["main.tsx -> App.tsx (OIDC PKCE / Dev Token)"] --> SPLIT["Vite Vendor Chunks"]
  SPLIT --> CH1["index.js (289 kB / 82 kB gz)"]
  SPLIT --> CH2["vendor-react / vendor-query / vendor-i18n / vendor-oidc"]
  SPLIT --> CH3["Lazy: vendor-three (579 kB) + addons (91 kB)"]
  SPLIT --> CH4["Lazy: vendor-uplot (51 kB) / vendor-markdown (117 kB)"]

  BOOT --> LIVE["LiveStore (web/src/lib/live.ts)"]
  LIVE -->|"REST seed + 10s health (paused when hidden)"| API2["/api/*"]
  LIVE -->|"Real-time stream"| WS["/ws (first-frame auth)"]

  LIVE --> TWIN["Line3DPage + scene.ts"]
  TWIN --> BATCH["Zero-Clone Static Batcher (6,379 -> 753 draw calls)"]
  TWIN --> PICK["5px Drag Guard + Box3 Coarse Raycast"]
  TWIN --> POLY["Shading Modes (Studio / Polygons / Wireframe)"]
  LIVE --> MAP["NetworkMapPage + networkCanvasModel.ts (n8n Canvas)"]
  LIVE --> OVW["OverviewPage + MovingAnalogBar (ISA-101)"]
```

---

## 3. Design System — World 1 (ISA-101 Soft-Glare Apple Studio Daylight)

ห้ามใช้สีพื้นหลังมืดจัดปนกับหน้าสว่าง หรือกรอบ neon ใน Console เพราะขัดหลัก ISA-101 สำหรับการใช้งานกะละ 8 ชั่วโมง ทุกค่าสีถูกกำหนดไว้ที่เดียวใน `web/src/theme/tokens.css`

### 3.1 Color Tokens

| Token | Hex | การใช้งาน | หมายเหตุ Contrast / ISA-101 |
| --- | --- | --- | --- |
| `--color-ground` | `#eceef2` | พื้นหลังหลัก (canvas / workspace) | ลดแสงจ้าแทนสีขาวล้วน `#ffffff` |
| `--color-panel` / `--color-paper` | `#f8f9fb` | การ์ด, แถบข้าง (rail), topbar, drawer | พื้นผิวด้าน (matte) อ่านได้นานไม่ล้าตา |
| `--color-panel-2` / `--color-subtle` | `#e2e5ec` | แทร็กปุ่ม, ช่องสลับสถานะ, แถบหัวตาราง | แยกชั้นโดยไม่ต้องพึ่งเงาหนัก |
| `--color-line` / `--color-line-strong` | `#d4d8e0` / `#bfc5d0` | เส้นขอบ 1px | คุมโครงสร้างตารางและ node card |
| `--color-ink` | `#1c1e22` | ข้อความหลัก, ตัวเลขค่า Process | Contrast บน `#f8f9fb` > 14:1 |
| `--color-ink-2` / `--color-ink-3` | `#3b4048` / `#525761` | ข้อความรอง, label, หน่วยวัด | Contrast ≥ 6.8:1 (ผ่าน WCAG AA) |
| `--color-blue` / `--color-accent` | `#0071e3` | Action หลัก, active tab, โหนดที่เลือก | ใช้เพียง 1 สีเน้น (Apple Studio Blue) |
| `--color-blue-soft` | `#e8f2ff` | พื้นหลัง active state / info chip | ใช้คู่กับ `--color-blue` |
| `--color-danger` / `--color-danger-soft` | `#b91c1c` / `#fef2f2` | Critical alarm, offline, ลบ/หยุดฉุกเฉิน | ต้องมีรูปทรง/ข้อความกำกับร่วมเสมอ |
| `--color-caution` / `--color-caution-soft` | `#925400` / `#fff6e5` | Warning, stale data, reconnecting | ผ่าน WCAG AA บนพื้นอ่อน |
| `--color-ok-ink` / `--color-ok-soft` | `#15803d` / `#ecfdf3` | สถานะเชื่อมต่อปกติ, `OK` trace | ในแผนผัง Process ปกติให้ใช้สีเทา ไม่ใช่เขียว |

### 3.2 Typography & Layout Rules

- **ฟอนต์หลัก (`web/src/main.tsx`, `web/src/theme/tokens.css`):**
  - `--font-sans`: `"Roboto", "Noto Sans Thai", system-ui, -apple-system, sans-serif`
  - `--font-mono`: `"Roboto Mono", "Noto Sans Thai", ui-monospace, monospace`
  - ตัวเลขทุกตำแหน่งใช้ `font-variant-numeric: tabular-nums` เพื่อไม่ให้คอลัมน์หรือค่าเซนเซอร์กระตุกเวลาตัวเลขเปลี่ยน
  - ภาษาไทย (`:lang(th)`) ปิด `text-transform: uppercase` และ `letter-spacing` บน `.overline` / `.field-label` เพื่อไม่ให้สระและวรรณยุกต์แยกตัว
  - **ห้าม** นำเข้าฟอนต์ซ้ำซ้อน (ลบ `@fontsource/ibm-plex-mono` ออกแล้วเพื่อลดขนาด initial load)
- **มิติและรัศมีมาตรฐาน:** Topbar `40px`, PageBar `44px`, Sidebar `200px` (พับได้เหลือ `56px`), Border radius `4px / 6px / 8px / 10px` ตามลำดับชั้น (ปุ่ม → ชิป/อินพุต → การ์ด → modal/panel)
- **Sticky Layout Trap (ข้อควรระวังในการ maintain):** `PageBar` ใช้ `sticky top-[var(--h-topbar)]` จึง **ห้ามใส่ `overflow-hidden`** บน wrapper แม่ของ `PageBar` (จะทำให้ `PageBar` เลื่อนลงมาทับ toolbar ด้านล่าง ให้คุมความสูงเฉพาะโซนเนื้อหาด้านล่าง toolbar แทน เหมือนใน `NetworkMapPage.tsx`)

### 3.3 Motion System Contract

ทุก animation ต้องผ่านเกณฑ์ใน `web/src/theme/motion.ts`, `web/src/theme/MotionRoot.tsx`, `web/src/index.css` และ `web/src/features/landing/landing.css`:

| ประเภทการโต้ตอบ | กติกา Motion | ค่าที่ใช้จริง |
| --- | --- | --- |
| คีย์ลัดที่ใช้ 100+/วัน (`1–6`, `Ctrl+K`, `/`, Command Palette) | **0ms (ห้าม animate)** | Instant |
| เปลี่ยนหน้าใน Console (`.route-enter`) | เบาและไว ป้องกันจอกระพริบ | `150ms cubic-bezier(0.23, 1, 0.32, 1)`, `translateY(4px)` + `opacity` |
| สลับแท็บใน `PageBar` (`Page.tsx`) | Shared-element sliding pill | `motion.span layoutId="pagebar-active-tab"`, `SPRING.snappy` |
| Flyout, Panel, Modal (`.flyout-in`, `.panel-reveal`, `.modal-enter`) | Compositor-only, ห้ามใช้ `scale(0)` | `170–180ms cubic-bezier(0.23, 1, 0.32, 1)`, `scale(0.96–0.97)` |
| Hover Lift (`.guide-card-item`, การ์ดใน Landing) | เปิดเฉพาะอุปกรณ์ที่มีเมาส์จริง | หุ้มด้วย `@media (hover: hover) and (pointer: fine)` |
| `prefers-reduced-motion` / โหมด `Calm motion` | ลดการเคลื่อนตำแหน่ง เหลือ fade เบา | `.hx-fade` / `.fade-only` และคง loop ที่มีข้อมูล (`[data-motion-data]`) |

---

## 4. Maintenance Map — แก้ตรงไหนเมื่อต้องดูแลต่อ

### 4.1 Frontend File Map (`web/src/`)

| ระบบย่อย | ไฟล์หลัก | หน้าที่และจุดสำคัญเวลาแก้ไข |
| --- | --- | --- |
| Theme & Motion Tokens | `theme/tokens.css`, `theme/motion.ts`, `theme/MotionRoot.tsx`, `index.css` | สี World 1, font stack, CSS animations, reduced/calm motion |
| App Chrome & Routing | `App.tsx`, `app/Shell.tsx`, `app/nav.ts`, `shared/ui/Page.tsx` | Lazy routes, health poll (พักเมื่อ hidden), shift shortcuts `1–6`, `PageBar` sliding tabs |
| 3D Digital Twin | `features/line3d/scene.ts`, `Line3DPage.tsx`, `MapEditor.tsx`, `customProps.ts` | Three.js scene, zero-clone batching, Box3 raycast, `Studio/Polygons/Wireframe` modes, 9 `.glb` kit catalog (`web/public/models/kit/`) |
| n8n Network Map | `features/devices/NetworkMapPage.tsx`, `networkCanvasModel.ts`, `networkCanvasModel.test.ts` | Graph model, snap 20px, auto-layout L4→L1, port wiring, 10 node templates, `localStorage` overlay (`wds.topo.v2:<siteId>`) |
| Multi-Factory Overview | `features/overview/OverviewPage.tsx`, `model.ts`, `Attention.tsx`, `shared/ui/MovingAnalogBar.tsx` | Auto-adapt UNS tag tree, ISA-101 Moving Analog Indicators, Abnormal-only filter |
| PLC Starter Templates | `features/datasources/templates.ts`, `GatewayPage.tsx` | 6 industry templates (Sorting, CNC, Packaging, HVAC, Water, Energy) |
| Vision AI & CCTV | `features/cameras/CameraTile.tsx`, `CamerasPage.tsx`, `features/vision/EventsPage.tsx` | Video `.webm` (`web/public/videos/`), `useAuthedThumb` (AbortController + deferred revoke 250ms) |
| Public Landing & Auth | `features/landing/Landing.tsx`, `LandingShowcase.tsx`, `landing.css`, `features/auth/SignInWall.tsx` | 6-section Daylight landing, staggered hero, 3D HeroLine3D, Daylight Sign-In |
| Build & Edge Proxy | `web/vite.config.ts`, `web/nginx.conf`, `web/Dockerfile` | Vendor chunk splitting, Nginx keepalive + rate-limit + CSP/HSTS + static cache |

### 4.2 การเพิ่มโมเดลเครื่องจักร 3D ใหม่เข้า 3D Builder

1. วางไฟล์ `.glb` ที่บีบอัดแล้วลงใน `web/public/models/kit/` (ถ้ามี texture แยก เช่น `Textures/colormap.png` ต้องวางใน `web/public/models/kit/Textures/`)
2. เพิ่มรายการใหม่ใน `KIT_CATALOG` ที่ `web/src/features/line3d/customProps.ts` (กำหนด `id`, `label`, `labelTh`, `file`, `defaultAnim`, `defaultScale`, `category`)
3. ข้อควรระวังเวลาแก้แอนิเมชันใน `scene.ts`:
   - อย่าใช้ `m.geometry.clone()` กับ Meshopt `.glb` ใน loop เพราะจะคัดลอก `InterleavedBuffer` ขนาดใหญ่ซ้ำหลายพันครั้ง ให้ใช้ `mergeMeshGroup()` ที่ copy เฉพาะ vertex slice
   - สำหรับ `e.mix.spin` ตัว parent (`oriented`) ถูกวางที่ world `ctr` และหมุนแกนแล้ว ให้ขยับรอบ local `0` เท่านั้น

### 4.3 การเพิ่ม Node Template ใหม่ใน Network Topology Editor

1. เพิ่มรายการใน `NODE_TEMPLATES` ใน `web/src/features/devices/networkCanvasModel.ts` (ระบุ `kind`, `tier` `L4|L3|L2|L1`, `label`, `labelTh`, `protocol`, `endpoint`, `pollMs`, `secure`)
2. รัน `bun test src/features/devices/networkCanvasModel.test.ts` เพื่อยืนยัน auto-layout, snap และ storage round-trip

### 4.4 Backend, Infra & Security Guardrails

| ชั้น | ไฟล์ | ข้อจำกัดและการป้องกันที่ห้ามลบออก |
| --- | --- | --- |
| **Nginx Edge** | `web/nginx.conf` | `upstream` keepalive (`32`/`16`), `limit_req` (`api_limit` 60r/s, `auth_limit` 15r/s), `limit_conn 120`, บล็อก `/metrics`, `/readyz`, `/healthz`, `/docs`, `/redoc`, `/openapi.json`, `/admin/master`, `/realms/master`, ส่ง `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Permissions-Policy`, conditional HSTS, CSP (ไม่ทับ header ของ Keycloak `/realms/wds/`) |
| **Prod Compose** | `docker-compose.prod.yml` | Postgres `shm_size: 256m` + tuned memory/checkpoint, ทุก service ใช้ `no-new-privileges:true`, `cap_drop: [ALL]` (คง `NET_BIND_SERVICE/CHOWN/SETUID/SETGID` เฉพาะ `web`), ใช้ `deploy.resources.limits` (`memory` + `pids`) ให้ merge กับ `docker-compose.pc.yml` ได้ |
| **Dockerfiles** | `backend/Dockerfile`, `infra/backup/Dockerfile` | `backend` ใช้ non-root `app` (10001) + uvicorn `--no-server-header --proxy-headers --limit-concurrency 512`; `backup` ใช้ non-root `backup` (10001) |
| **Backend Bounds** | `backend/app/core/ratelimit.py`, `backend/app/iam/security.py`, `backend/app/edge/ws.py`, `backend/app/core/bg.py` | `RateLimiter` LRU cap `50_000`, `Security._authz` & `_revoked_sids` cap `10_000`, `WSManager._pending_publishes` cap `1024`, `bg.spawn` ป้องกัน weak-ref task หายและ log exception |
| **MCP Server** | `mcp-server/server.py`, `mcp-server/test_server.py` | บังคับ `http://`/`https://` (กัน SSRF), path ใต้ `/api/`, จำกัด response `4 MiB`, redact `VISSOINTAN_TOKEN`, validate `tag`/`value`/`reason` ของ `dry_run_plc_command` |

---

## 5. คำสั่งตรวจสอบและบำรุงรักษา (Verification & Operations Commands)

```powershell
# 1. Frontend unit tests, lint, typecheck และ production build
Set-Location web
bun test
npm run lint
npm run build

# 2. Backend contract, edge-bridge PLC safety, MCP และ E2E harness tests (offline)
Set-Location ..
.\.venv\Scripts\pytest.exe -q tests/contract/ edge-bridge/tests/ mcp-server/test_server.py tests/e2e/test_harness.py

# 3. ตรวจสอบ Docker Compose prod + Cloudflare PC overlay
$env:PUBLIC_URL="https://console.example.com"
$env:BACKUP_S3_ENDPOINT="http://garage:3900"
docker compose -f docker-compose.yml -f docker-compose.prod.yml config -q
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.pc.yml config -q
```

```bash
# 4. Production preflight, deploy, backup และ restore drill (Linux host — ดู DEPLOY.md)
APP_ENV=prod SECRETS_DIR=../files/secrets make secrets-check
SECRETS_DIR=../files/secrets CERTS_DIR=../files/certs ./scripts/ops/deploy-preflight.sh
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait
make verify-audit
make backup
DUMP=backups/wds-<ts>.dump ./scripts/ops/restore-drill.sh --yes
```

---

## 6. สรุปรวมเอกสารเดิมทั้งหมด (Legacy ADRs, Data, AI & UX Research)

ส่วนนี้รวบรวมข้อตัดสินใจทางวิศวกรรมที่ยังมีผลบังคับใช้จากเอกสารเดิมทั้งหมดใน `docs/` เพื่อให้ทีมไม่ต้องเปิดไล่อ่านทีละไฟล์

### 6.1 Architecture Decision Records (`docs/adr/0001–0004`)

| ADR | การตัดสินใจหลัก | เหตุผลและผลกระทบสำคัญ |
| --- | --- | --- |
| **ADR-0001** | แยกโครงสร้าง Backend เป็นโมดูลตามโดเมน + Alembic baseline migrations | ป้องกันไฟล์ monolith และคุม schema drift ด้วย single head check บน `/readyz` |
| **ADR-0002** | ใช้ **Native Postgres Monthly Partitions (`PARTITION BY RANGE (ts)`)** แทน TimescaleDB | จากการทดสอบจริง TimescaleDB 2.17 ปฏิเสธทั้ง `compress` และ `continuous aggregates` บนตารางที่เปิด `FORCE-RLS` จึงใช้ตาราง partition รายเดือน + `vn` numeric column + ตาราง rollup `tag_rollup_1m` / `tag_rollup_1h` ที่อยู่ใต้ RLS ปกติ + ฟังก์ชัน `SECURITY DEFINER` (`wds_history_ensure_partitions`, `wds_history_drop_before`) |
| **ADR-0003** | **Live Reconnect = Subscribe-First → Buffer → REST Snapshot → Drain** (ไม่มี server replay log) | Client ส่ง `ping` ทุก 20s (watchdog 30s), ปิด socket เมื่อพับแท็บ >60s, เก็บ event ระหว่าง resync สูงสุด 2,000 รายการ, ดึง REST snapshot 4 ชุดมาแทนที่สถานะเดิม, ทำ trend backfill ผ่าน `/history` และรองรับ `{"type":"resync","reason":"overflow"}` จาก server (ไม่เกิน 1 ครั้ง/5s) ส่วน close code `4403` หยุด retry อัตโนมัติ |
| **ADR-0004** | **3-Process Split (`api`/`worker`/`scheduler`) + RabbitMQ Quorum Queues** | แยก HTTP/WS (`api`), MQTT ingest + dynsec + job consumers (`worker`, micro-batch สูงสุด 100 samples/tx), และ cron singleton (`scheduler`, `replicas: 1`) ใช้ RabbitMQ (`wds.events`, `wds.jobs`, `wds.dlx`/`wds.dlq`) โดยยังคง Postgres `jobs` เป็น transactional outbox และคง Edge OT บน MQTT (ไม่เปลี่ยนเป็น AMQP) |

### 6.2 Database Roles & Connection Budget (`docs/db-operations.md`)

- **3 DB Roles ตามหลัก Least Privilege (`infra/postgres/init/01-roles.sh`):**
  - `wds_owner` — ใช้เฉพาะ one-shot container `migrate` (`alembic upgrade head`) backend ไม่มีสิทธิ์นี้
  - `wds_app` — API request path อยู่ใต้ `FORCE-RLS` 100% ทุกตารางของ tenant
  - `wds_system` — ingest, sweeper, relay, dynsec reconciler
- **งบ Connection Pool (`backend/app/db/pool.py`):** 3 processes × 2 pools (`app` + `system`) × `max_size=8` = สูงสุด **48 connections** อยู่ในกรอบ Postgres prod `max_connections=120` เหลือพื้นที่ให้ Keycloak, `backup` และ ops tools (`statement_timeout=15s`, `idle_in_transaction_session_timeout=30s`)

### 6.3 Aggregate Vision AI & Real PLC Simulators (`docs/aggregate-ai.md`, `docs/plc-sim-setup.md`)

- **Per-Truck Material Decision (ไม่ตัดสินใจรายเฟรม):** ใช้ presence gate + คะแนนโหวต `confidence × area` ตลอดช่วงรถเทวัสดุ, รถที่อยู่สั้นกว่า `min_frames` จะไม่สั่งเขียนค่า, กรณี margin ต่ำจะติดสถานะ `uncertain` ส่งให้คนตรวจ, ค่าตั้งต้นการเขียนลง PLC เป็น **dry-run** เสมอ และหากเปิดเขียนจริงจะเขียน data tag ก่อนส่ง delayed trigger pulse
- **PLC / Simulator ที่รองรับการทดสอบจริง:** OpenPLC Runtime (Modbus TCP), CODESYS Control Win / Prosys OPC UA Simulation Server (OPC UA), และ Factory I/O (3D Sorting Line)

### 6.4 ผลวิจัย UX/UI และ Ergonomics ที่หล่อหลอมหน้าจอปัจจุบัน (`docs/redesign/`, `docs/research/`)

- **MiroFish × 50 Personas & 8-Hour Shift HCI Research:** ลดแสงจ้าด้วยพื้นผิว `#eceef2`/`#f8f9fb`, ยึดหลัก ISA-101 "เงียบเมื่อปกติ เด่นเฉพาะเมื่อผิดปกติ" (Moving Analog Indicators + ปุ่ม `Abnormal only`), เพิ่มคีย์ลัดกะงาน `1–6` แบบ 0ms และแยกหน้าจอ Operator ออกจาก IT-APM
- **Accessibility Audit:** คุม Contrast ≥ 4.5:1 (WCAG AA), ปุ่มบนมือถือ ≥ 44px (`min-h-11`), ไม่ใช้สีอย่างเดียวบอกสถานะ (ใช้รูปทรง ● / ◌ / ▲ + ข้อความกำกับคู่กัน) และรองรับ `prefers-reduced-motion` + โหมด `Calm motion`

---

## 7. Security Self-Assessment & Active Risk Register (IEC 62443 + Threat Model)

### 7.1 IEC 62443-3-3 Self-Assessment Summary (Target SL 2 — ไม่ใช่ใบรับรอง)

- **Zones & Conduits:** Control Zone (PLC/CCTV) สื่อสารกับ Edge Zone (`edge-bridge`) เท่านั้น ห้ามต่อตรงไป Cloud Zone; Edge ส่งข้อมูลออกทางเดียวผ่าน MQTT TLS `:8883` หรือ Cloudflare WSS `:443` ด้วย dynsec ACL รายเครื่อง
- **FR1–FR7 Controls ที่ยืนยันแล้ว:** OIDC RS256-only JWKS fail-closed (`JwtVerifier`), MFA step-up สำหรับคำสั่ง PLC, `FORCE-RLS` แยกองค์กร, SHA-256 hash-chained `audit_log`, AST-safe formula parser (ไม่ใช้ `eval`), `ptscan.py` opcode scan + sandbox `model-converter` (no network, read-only root, non-root, `cap_drop: [ALL]`), AES-GCM sealed data-source secrets, Nginx edge rate-limit/HSTS/CSP และ `secret_scan.py` + `check_pins.py` ผ่าน 0 findings

### 7.2 Active Risk Register & Pre-Deploy Residual Items

รายการความเสี่ยงที่ตรวจพบจริงและยังไม่ควรปิดตาข้ามก่อนขึ้น Production:

| # | ความเสี่ยง / ช่องว่างที่เปิดอยู่ | ระดับ | ผลกระทบ | แนวทางลดความเสี่ยง / แผนปิดงาน |
| --- | --- | :---: | --- | --- |
| **R1** | Live Docker Integration / Security Suite (`tests/security/`, `tests/tenancy/`, `tests/integration/`) ยังไม่ได้รันในรอบล่าสุดเพราะ Docker Desktop ปิด | **High** | ยังไม่ได้ยืนยัน header จริงจาก live Nginx container และ live RLS/OIDC flow หลังปรับ `nginx.conf` และ `docker-compose.prod.yml` | เปิด Docker Desktop (หรือรันบน staging Linux host) แล้วรัน `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait` ตามด้วย `pytest tests/security/ tests/tenancy/ tests/integration/` |
| **R2** | ค่าที่แก้ไขใน **n8n Network Map** (`wds.topo.v2:<siteId>`) และ **3D Builder** (`wds.twin.props.v1:<siteId>`) เก็บใน `localStorage` | **Medium** | ผู้ใช้คนละเครื่องหรือล้างแคชเบราว์เซอร์จะไม่เห็นผัง/เครื่องจักรที่แต่งเพิ่มร่วมกัน | เพิ่ม REST endpoint จัดเก็บ JSON overlay ผูกกับ `sites` table ใต้ RLS เมื่อเริ่มใช้งานหลายเครื่องพร้อมกัน |
| **R3** | Garage S3 ใช้ app key ร่วมต่อ bucket (ยังไม่ได้แยก 1 bucket + 1 key ต่อ 1 org) และยังไม่มี per-org byte quota / periodic re-hash job | **Medium** | หาก app credential รั่วจะเข้าถึง object ข้ามองค์กรได้ (แม้ key prefix จะแยกด้วย UUID) | สร้าง bucket+key แยกต่อ org ผ่าน Garage admin API และเพิ่ม quota + sha256 verification job |
| **R4** | ยังไม่มีระบบแจ้งเตือน Model Drift อัตโนมัติจากอัตรา `review = wrong` และยังไม่มีเอกสาร RTO/RPO ที่ลงนามแล้ว | **Medium** | ความแม่นยำ AI ตกเมื่อหน้างานเปลี่ยนแสง/กล้อง และยังไม่มี SLA กู้คืนระบบเป็นลายลักษณ์อักษร | เพิ่ม rule แจ้งเตือนเมื่อ `%wrong` เกินเกณฑ์ และบันทึกเวลาจริงจาก `restore-drill.sh --yes` เป็น baseline RTO/RPO |
| **R5** | การรีเซ็ต MFA ของผู้ใช้ยังต้องทำผ่าน Keycloak Admin Console (loopback `:8080`) | **Low** | Backend ไม่มีสิทธิ์ realm-admin โดยตั้งใจเพื่อลด blast radius | คงการออกแบบนี้ไว้และบันทึกขั้นตอนรีเซ็ตใน runbook ของ Platform Admin |
| **R6** | โมเดล `.pt` ที่ผู้ใช้ภายนอกอัปโหลดยังมีความเสี่ยง residual 0-day ใน PyTorch deserialization แม้มี `ptscan.py` + sandbox | **Low** | Sandbox ปิด network/read-only/3GB คุมความเสียหายไว้แล้ว แต่ควรลดผิวโจมตี | แนะนำลูกค้าอัปโหลดเป็น `.onnx` โดยตรงสำหรับองค์กรที่ไม่ใช่ผู้ดูแลระบบ |

---

## 8. ดัชนีเอกสารทั้งหมดในคลัง (Documentation Index)

| หมวด | เอกสาร | สถานะ |
| --- | --- | --- |
| **หลัก (Current)** | [README.md](../README.md), [docs/DESIGN-AND-MAINTENANCE.md](DESIGN-AND-MAINTENANCE.md), [docs/USER-GUIDE.md](USER-GUIDE.md) | เอกสารหลักฉบับรวม (อัปเดตล่าสุด) |
| **Deploy & Ops** | [DEPLOY.md](../DEPLOY.md), [docs/PRE-DEPLOY-CHECKLIST.md](PRE-DEPLOY-CHECKLIST.md), [docs/db-operations.md](db-operations.md) | คู่มือขึ้นระบบ, preflight และฐานข้อมูล |
| **Architecture & API** | [CONTRACT.v2.md](../CONTRACT.v2.md), [docs/architecture-enterprise.md](architecture-enterprise.md), [docs/data-architecture.md](data-architecture.md), [mcp-server/README.md](../mcp-server/README.md) | สัญญา API, MQTT, MCP |
| **Security & ADRs** | [docs/security/iec62443-mapping.md](security/iec62443-mapping.md), [docs/security/storage-and-ai-threat-model.md](security/storage-and-ai-threat-model.md), `docs/adr/0001–0004` | มาตรฐานความปลอดภัยและ ADR (สรุปรวมไว้ใน §6–§7 แล้ว) |
| **Historical Archive** | `docs/redesign/*.md`, `docs/research/*.md`, [web/DESIGN.md](../web/DESIGN.md), `PRODUCT.md`, `CONTRACT.md` | บันทึกงานวิจัยและสเปกรุ่นก่อน (เก็บไว้เป็นหลักฐานอ้างอิง) |
