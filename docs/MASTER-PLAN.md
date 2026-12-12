# Vissointan (LINE CONSOLE) — Master Plan (`ui-v4`)

> **For agentic workers:** Execute task-by-task using `ponytail` (`full` mode, `GEMINI.md`) and verify every checkbox with command output before marking done.

**Goal:** Ship a verified, zero-glitch industrial SCADA console ready for **Track A (Production Go-Live)** and **Track B (Thesis Defense & Live Demo)** on a clean, single-source-of-truth repository.

**Architecture:** Edge OT adapters (`Modbus` / `OPC-UA` / `S7` / `Sim`) → `Mosquitto` (TLS 8883 + dynsec) → `RabbitMQ` Quorum Backbone (`wds.events`, `wds.jobs`, `wds.dlx`/`wds.dlq`) → 3-process FastAPI backend (`api` / `worker` / `scheduler`) + `PostgreSQL 16` (92 FORCE-RLS tenant tables, native monthly historian partitions) → `React 19` + `uPlot` + `Three.js` SPA behind `nginx` + `Keycloak 26.4` OIDC PKCE.

**Tech Stack:** Python 3.11 (FastAPI, asyncpg, aio-pika, paho-mqtt, Alembic `0073`), PostgreSQL 16, RabbitMQ 4.0.7, Mosquitto 2, Keycloak 26.4, React 19, TypeScript, Vite 8, Tailwind v4, Bun, uPlot, Three.js.

**Specs & Runbooks:** `PRODUCT.md`, `CONTRACT.v2.md`, `DEPLOY.md`, `docs/architecture-enterprise.md`, `docs/PRE-DEPLOY-CHECKLIST.md`, `docs/db-operations.md`, `docs/adr/0001–0004`.

---

## Global Constraints

- **Multi-tenant RLS:** All 92 tenant tables MUST keep `ENABLE/FORCE ROW LEVEL SECURITY` and `wds_app`/`wds_system` grants (`tests/contract/test_db_readiness.py`).
- **CSP & Self-Hosted Fonts:** Zero external CDN font/script URLs (`Roboto`, `Noto Sans Thai`, `Roboto Mono` bundled via `@fontsource/*`).
- **Thai-First & WCAG 2.1 AA:** No `uppercase`/`letter-spacing` on Thai-localizable text; status never by colour alone (colour + shape + word); mobile touch targets `>= 44px`; EN/TH i18n parity (`node scripts/check-i18n.mjs`).
- **Truthful State:** Disconnected/stale/simulated tags NEVER render as live or `0`.
- **Prod Fail-Fast:** `APP_ENV=prod` refuses dev passwords (`wds-dev-pass`), wildcard CORS, or missing `/run/secrets/*` files (`tests/contract/test_config_prod.py`).

## Review Focus (Top 5 Failure Modes to Pin)

1. **Split-process WS fan-out lag/echo:** Running `api` + `worker` separately must deliver live telemetry/alarms to browsers once without self-echo (`wds.events`).
2. **Postgres connection exhaustion under 3-process split:** `api` + `worker` + `scheduler` (6 pools × max 8 = 48 conns) must stay well under `max_connections=100` under load.
3. **Keycloak prod redirect/grant misconfig:** `directAccessGrantsEnabled` must be OFF in prod realm and `PUBLIC_URL` must match `OIDC_ISSUER` exactly.
4. **Silent sensor disconnect / stale mimic:** Edge disconnect must halt mimic animation and mark `BulletBar` / mobile equipment cards stale within `EDGE_STALE_AFTER_S`.
5. **Unreproducible thesis demo:** Fresh `make up` + `make seed-dev` + `scripts/seed_material_demo.py` must bring up Factory I/O, Batching Plant 3D Twin, and Aggregate AI cleanly on one command.

---

## Track A — Production Go-Live & Real Plant Operations *(Primary Critical Path)*

### A1. Local PC + Cloudflare Tunnel & Live 3-Process Staging
- [ ] Save Cloudflare Tunnel token to `infra/secrets/cloudflare_tunnel_token`, run `make secrets certs`, and boot: `docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.pc.yml up -d --build --wait`
- [ ] Run live integration & tenancy suites against running containers: `make test-db test-integration test-security`
- [ ] Verify RabbitMQ quorum queues (`jobs.notify`, `jobs.webhook`, `jobs.integration`, `jobs.model_convert`, `telemetry.ingest`), `wds.events` WS fan-out, and `wds.dlq` depth = 0
- [ ] Verify `nginx -t` inside `web`, confirm `/metrics`/`/readyz`/`/docs` return `404`, and verify remote `edge-bridge` connects over `WSS :443 /mqtt` (`MQTT_TRANSPORT=websockets`)

### A2. Real PLC Protocol Validation (`docs/plc-sim-setup.md`)
- [ ] Connect **OpenPLC Runtime** (IEC 61131-3 SoftPLC, `Modbus TCP :502`) via `edge-bridge` and verify live read + MFA step-up command write + audit hash chain
- [ ] Connect **Prosys OPC UA Simulation Server** or **CODESYS Control Win** (`OPC-UA`) and verify built-in node browsing + tag ingestion
- [ ] Verify role-gated Modern SCADA UX: `operator`/`viewer` see pure SCADA (9 IT-APM tools hidden); `admin`/`owner` see full IT-APM depth (`traces`, `processes`, `sessions`, `synthetics`, `catalog`, `errors`, `incidents`, `teams`, `assistant`)

### A3. Security Cutover, Off-PC Backup (Cloudflare R2) & Observability
- [ ] Generate real prod secrets (`PROD=1 SECRETS_DIR=../files/secrets ./infra/gen-secrets.sh`), populate `.env` from `.env.prod.example`, and disable `directAccessGrantsEnabled` on Keycloak `wds-web` (`infra/keycloak-prod/realm-wds.json`)
- [ ] Point `BACKUP_S3_ENDPOINT` to **Cloudflare R2** (off-PC S3 backup, free 10 GB/mo) and verify `make backup`, `scripts/ops/restore-drill.sh --yes`, and `make verify-audit`
- [ ] Enforce OT Fail-Safe invariant ("Cloud Never Owns Safety"): verify AI actuation auto-disarms to `dry_run` if `edge-bridge` loses connection >30s and document 1-command Zero-Touch Edge WSS onboarding
- [ ] Run `APP_ENV=prod make secrets-check` and `scripts/ops/deploy-preflight.sh` (must exit 0)
- [ ] Scrape `/metrics` internally and alert on `wds_mqtt_ingest_dropped_total`, DB pool saturation, and RabbitMQ DLQ > 0

*Full 200-case engineering & deployment decision reference:* `docs/ENTERPRISE-DECISIONS-200.md`.

---

## Track B — Thesis Defense & Zero-Glitch Live Demo

### B1. End-to-End Visual & Mobile QA (Live Browser)
- [ ] Start `web` + mock/live backend and visually verify Desktop (`1440px`), Mobile (`390px`), Dark Mode, and Thai (`th`) on: `Landing`, `Overview`, `Plant Twin 3D`, `Line Control`, `Alarms`, `Dashboards` (synced crosshair), `Vision`, `Security`
- [ ] Run Playwright E2E suite (`make uat`) and confirm 0 console errors and 0 failed assertions
- [ ] Sync `design/figcraft/console-asbuilt.figcraft` (optional) if updated screenshots are needed for thesis slides

### B2. One-Command Demo Rehearsal & Thesis Evidence Pack
- [ ] Verify clean cold-start rehearsal script: `make up` → `make seed-dev` → `python scripts/seed_material_demo.py` → live 3D `centrale-beton.glb` + Aggregate AI truck decision + alarm ack + guarded PLC command
- [ ] Export thesis chapter evidence from living docs:
  - Architecture & 3-Process/RabbitMQ rationale: `docs/architecture-enterprise.md`, `docs/adr/0001–0004`
  - Database & RLS proof: `docs/db-operations.md`, `tests/tenancy/test_rls.py`
  - Security & IEC 62443 mapping: `docs/security/iec62443-mapping.md`, `docs/security-design.md`, `tests/security/`
  - UX/UI & Impeccable polish log: `PRODUCT.md`, `docs/ux-improvements-v4.md`
- [ ] Keep `docs/research/MIROFISH-50-SCADA-FULL-REPORT.md` and `docs/scada-platform-research.md` as static academic literature references (no edits)
