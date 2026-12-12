# Vissointan (LINE CONSOLE) — Master Engineering Plan (`ui-v4`)

> **For agentic workers:** Execute task-by-task using `ponytail` (`full` mode, `GEMINI.md`) and `writing-plans`. Verify every checkbox with real command output before marking done.

**Goal:** Ship a verified, zero-glitch industrial SCADA console ready for **Track A (Production Go-Live on Local Plant PC + Cloudflare Tunnel)** and **Track B (Offline-Safe Thesis Defense & Live Demo)** on a single-source-of-truth repository.

**Architecture:** Edge OT adapters (`Modbus TCP` / `OPC-UA` / `Siemens S7` / `Sim`) → `Mosquitto 2` (TLS `:8883` LAN or `WSS :443 /mqtt` via Cloudflare Tunnel + dynsec per-edge ACLs) → `RabbitMQ 4.0.7` Quorum Backbone (`wds.events`, `wds.jobs`, `wds.dlx`/`wds.dlq`) → 3-process FastAPI backend (`WDS_PROCESS_ROLE=api|worker|scheduler`) + `PostgreSQL 16` (92 FORCE-RLS tenant tables, native monthly historian partitions) → `React 19` + `uPlot` + `Three.js` SPA behind `nginx` + `Keycloak 26.4` OIDC PKCE.

**Tech Stack:** Python 3.12 (FastAPI, `asyncpg`, `aio-pika`, `paho-mqtt`, Pydantic v2, Alembic `0001–0073`), PostgreSQL 16, RabbitMQ 4.0.7, Mosquitto 2, Keycloak 26.4, Cloudflare Tunnel (`cloudflared`), Cloudflare R2 (S3 backup), React 19, TypeScript 6, Vite 8, Tailwind v4, Bun, `oxlint`, uPlot, Three.js.

**Specs & Runbooks:** `PRODUCT.md`, `CONTRACT.v2.md`, `DEPLOY.md`, `docs/architecture-enterprise.md`, `docs/db-operations.md`, `docs/PRE-DEPLOY-CHECKLIST.md`, `docs/plc-sim-setup.md`, `docs/security/iec62443-mapping.md`, `docs/security-design.md`, `docs/ENTERPRISE-DECISIONS-200.md`, `docs/adr/0001–0004`, `.devin/comment-style.md`.

---

## Global Constraints

- **Multi-Tenant RLS:** All 92 tenant (`org_id`) tables MUST keep `ENABLE/FORCE ROW LEVEL SECURITY`, `tenant_isolation` policy (`org_id = wds_ctx_org()`), and explicit `wds_app`/`wds_system` grants (`tests/contract/test_db_readiness.py`).
- **CSP & Self-Hosted Assets:** Zero external CDN font/script URLs (`Roboto`, `Noto Sans Thai`, `Roboto Mono` bundled via `@fontsource/*`); strict `web/nginx.conf` CSP (`default-src 'self'; script-src 'self'; font-src 'self'`).
- **Thai-First & WCAG 2.1 AA:** No `uppercase`/`letter-spacing` on Thai-localizable copy; `Noto Sans Thai` with `line-height: 1.55`; status never by colour alone (colour + shape + word); mobile touch targets `>= 44px`; `prefers-reduced-motion` honoured; 100% EN/TH parity (`node scripts/check-i18n.mjs`).
- **Truthful State:** Disconnected, stale (`EDGE_STALE_AFTER_S=15s`), unmapped, or simulated (`data_origin != production`) tags NEVER render as live or `0`.
- **Prod Fail-Fast:** `APP_ENV=prod` refuses dev passwords (`wds-dev-pass`, `app-dev-pass`, etc.), wildcard/localhost CORS, or missing `/run/secrets/*` files at import (`backend/app/core/config.py`, `tests/contract/test_config_prod.py`).

## Review Focus (Top 5 Failure Modes to Pin)

1. **Split-process WS fan-out lag or self-echo:** Running `api` + `worker` separately must deliver live telemetry/alarms to browsers once without self-echo (`wds.events`, `origin_id` drop; `tests/contract/test_ws_fanout.py`, `tests/perf/test_perf_ws.py`).
2. **Postgres connection exhaustion under 3-process split:** `api` + `worker` + `scheduler` (`6 pools × max 8 = 48` conns) + Keycloak/ops (`~25`) must stay `< 80%` of `max_connections=100` (`~73 / 97` non-superuser budget; `docs/db-operations.md`).
3. **Keycloak prod grant/redirect misconfig:** `directAccessGrantsEnabled` must remain `false` on `wds-web` (`infra/keycloak-prod/realm-wds.json`), and `PUBLIC_URL` must match `OIDC_ISSUER` via `kc-sync` (`tests/contract/test_realm_prod.py`).
4. **Silent sensor disconnect / stale mimic:** Edge disconnect must halt mimic/3D animation and mark `BulletBar` / equipment cards `STALE` within `EDGE_STALE_AFTER_S` (`15s`), never plotting `0`.
5. **Unreproducible or internet-dependent thesis demo:** Cold-start `make up` → `make seed-dev` → `python scripts/seed_material_demo.py` must boot 100% offline on `127.0.0.1:5173` with `centrale-beton.glb`, Factory I/O, and Aggregate AI ready.

---

## Pillar 1 — Delivery Tracks & Architecture

### Runtime Topology Summary
- **Backend 3-Process Split (`backend/app/runtime/roles.py`, `tasks.py`, `lifecycle.py`):**
  - `api` (N replicas): 4 tasks + `ws_fanout_consumer` (`ws.fanout.<instance_id>`); REST/WS serving, OIDC verify, command publish.
  - `worker` (N replicas): 11 tasks + 4 RabbitMQ consumers (`jobs.notify`, `jobs.webhook`, `jobs.integration`, `jobs.model_convert`); MQTT micro-batch ingest (`TELEMETRY_BATCH_MAX=100`), dynsec reconciler, `sweep_interrupted()`.
  - `scheduler` (singleton, `replicas: 1`): 15 periodic tasks (monthly `tag_history` partitions, 1m/1h rollups, retention/jobs prune, insights, escalations, downtime/report sweeps).
  - Local dev defaults to `WDS_PROCESS_ROLE=all` (`docker-compose.yml`); staging/prod uses dedicated services (`docker-compose.prod.yml` + `docker-compose.pc.yml`).
- **OT vs IT Messaging Boundary (`docs/adr/0004-rabbitmq-and-process-split.md`):**
  - Edge gateways talk exclusively to `Mosquitto 2` (MQTT TLS `:8883` on factory LAN or `WSS :443 /mqtt` → `nginx` → `mosquitto:9001` via Cloudflare Tunnel).
  - Backend services use `RabbitMQ 4.0.7` Quorum queues (`x-queue-type=quorum`, `x-delivery-limit=5`, DLX `wds.dlx` → `wds.dlq`) backed by Postgres transactional outbox (`jobs` table, `FOR UPDATE SKIP LOCKED`).

### Track A — Production Go-Live & Real Plant Operations *(Primary Critical Path)*

#### A1. Local Plant PC + Cloudflare Tunnel & Live 3-Process Staging
- [ ] Save Cloudflare Tunnel token to `${SECRETS_DIR:-./infra/secrets}/cloudflare_tunnel_token` (`chmod 600`, never in `.env`), run `make secrets certs`, and validate compose config: `docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.pc.yml config -q`
- [ ] Boot the 3-process PC stack (`~3.8 GB` memory ceiling, zero inbound router ports, `127.0.0.1:5173` loopback retained): `docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.pc.yml up -d --build --wait`
- [ ] Verify RabbitMQ quorum queues (`jobs.notify`, `jobs.webhook`, `jobs.integration`, `jobs.model_convert`, `telemetry.ingest`), cross-process `wds.events` WS fan-out, and `wds.dlq` depth = `0`
- [ ] Verify `nginx -t` inside `web`, confirm `/metrics`, `/readyz`, `/docs`, `/redoc`, `/openapi.json` return `404` externally, and confirm a remote `edge-bridge` connects via `MQTT_TRANSPORT=websockets` (`WSS :443 /mqtt`)

#### A2. Real PLC Protocol Validation (`docs/plc-sim-setup.md`)
- [ ] Connect **OpenPLC Runtime** (IEC 61131-3 SoftPLC, `Modbus TCP :502`, unit `1`) via `edge-bridge`: verify inline **Test PLC (`test_source`)**, live register read (`30001`/`40001`), MFA step-up coil write (`00001`), and unbroken audit chain (`make verify-audit`)
- [ ] Connect **Prosys OPC UA Simulation Server** (`opc.tcp://<host>:53530/OPCUA/SimulationServer`) or **CODESYS Control Win** (`opc.tcp://<host>:4840`): verify built-in **OPC-UA Node Browser** and live tag ingestion
- [ ] Verify role-gated Modern SCADA UX (`navForRole`): `operator`/`viewer` see pure SCADA (9 IT-APM tools hidden); `admin`/`owner` see full IT-APM depth (`traces`, `processes`, `sessions`, `synthetics`, `catalog`, `errors`, `incidents`, `teams`, `assistant`)

#### A3. Security Cutover, Cloudflare R2 DR & Observability
- [ ] Generate production secrets outside git (`PROD=1 SECRETS_DIR=../files/secrets ./infra/gen-secrets.sh`), populate `.env` from `.env.prod.example`, move `ca.key` offline, and confirm `directAccessGrantsEnabled: false` on Keycloak `wds-web` (`infra/keycloak-prod/realm-wds.json`)
- [ ] Point `BACKUP_S3_ENDPOINT` / `BACKUP_S3_BUCKET` to **Cloudflare R2** (off-PC S3 backup, 10 GB/mo free tier), run `make backup`, execute a throwaway restore drill (`DUMP=backups/wds-<ts>.dump ./scripts/ops/restore-drill.sh --yes`), and run `make verify-audit`
- [ ] Verify OT Fail-Safe invariant ("Cloud Never Owns Safety"): confirm AI actuation auto-disarms to `dry_run` when `edge-bridge` loses connection `> 30s` (`offline_write_window_s`) and verify 1-command Zero-Touch Edge WSS enrollment (`/api/v1/edge/enroll`)
- [ ] Run `APP_ENV=prod SECRETS_DIR=../files/secrets make secrets-check` and `SECRETS_DIR=../files/secrets CERTS_DIR=../files/certs make preflight` (must exit `0`, `RESULT: PASS`)
- [ ] Configure internal Prometheus scraping on `/metrics` with alerts on `wds_mqtt_ingest_dropped_total`, `wds_db_pool_connections` (`> 80%`), RabbitMQ `wds.dlq > 0`, `/readyz != 200`, and active edge stale `> 60s`

### Track B — Thesis Defense & Offline-Safe Live Demo

#### B1. End-to-End Visual, Mobile & i18n QA
- [ ] Visually verify Desktop (`1440px`), Mobile (`390px`), Dark Mode, Light Mode, and Thai (`th`) on: `Landing`, `Overview`, `Plant Twin 3D`, `Line Control`, `Alarms`, `Dashboards` (synced crosshair), `Vision`, `Security`
- [ ] Run `make e2e-smoke` and `make uat` (`node tests/e2e/uat.mjs`) and confirm `0` console errors and `0` unexpected `4xx`/`5xx` responses

#### B2. Offline-Safe Demo Rehearsal & Thesis Evidence Pack
- [ ] Rehearse cold-start offline demo on `127.0.0.1:5173` (Wi-Fi disabled): `make up` → `make seed-dev` → `python scripts/seed_material_demo.py` → live 3D `web/public/models/centrale-beton.glb` + Factory I/O Modbus TCP + Aggregate AI truck decision + alarm ack + guarded PLC command + `make verify-audit`
- [ ] Package thesis chapter evidence from living docs (never invent benchmarks or customer data):
  - Architecture & 3-Process/RabbitMQ: `docs/architecture-enterprise.md`, `docs/adr/0001–0004`
  - Database & 92/92 FORCE-RLS proof: `docs/db-operations.md`, `tests/contract/test_db_readiness.py`, `tests/tenancy/test_rls.py`
  - Security & IEC 62443 SL 2 mapping: `docs/security/iec62443-mapping.md`, `docs/security-design.md`, `tests/security/`
  - UX/UI & Impeccable polish log: `PRODUCT.md`, `docs/ux-improvements-v4.md`
  - Static academic literature (read-only): `docs/research/MIROFISH-50-SCADA-FULL-REPORT.md`, `docs/scada-platform-research.md`

---

## Pillar 2 — Coding Standards & Governance

| Area | Standard / Tool | Exact Repo Enforcement Path |
| --- | --- | --- |
| **Python Backend & Edge** | Python 3.12, FastAPI, `asyncpg`, Pydantic v2 strict models at trust boundaries (`NaN`/`Inf` rejected, bounds validated). Optional local `ruff check` (no `pyproject.toml` yet; follow stdlib → third-party → local imports and `.devin/comment-style.md`). | `backend/Dockerfile`, `edge-bridge/Dockerfile`, `tests/contract/test_input_hardening.py` |
| **Frontend (TS / React 19)** | TypeScript 6, React 19, Vite 8, Tailwind v4 (`@theme` tokens in `web/src/dd-theme.css` + `web/src/theme/tokens.css`). Zero raw hex in TSX; 100% EN/TH i18n parity; hooks lint clean. | `cd web && bun run lint` (`web/.oxlintrc.json`), `cd web && bun run build`, `node scripts/check-i18n.mjs`, `node scripts/check-hex.mjs` (`scripts/check-hex.allow.txt`) |
| **Ponytail (`full`) Rules** | Smallest complete change; zero speculative abstractions, wrappers, or dependencies; fix root cause once; leave a small test/assert for non-trivial logic. Never cut trust-boundary validation, data-loss prevention, security, accessibility, or hardware calibration. | `GEMINI.md` |
| **Alembic & RLS Rule** | Forward-only linear migrations (`0001 → 0073`), single head, `transaction_per_migration=True`, never edit applied migrations (ADR-0001). Every new tenant (`org_id`) table MUST have `ENABLE/FORCE ROW LEVEL SECURITY`, `tenant_isolation` policy, and explicit `wds_app`/`wds_system` grants (never `USING (true)` on `wds_app`). Only `backend/app/db/context.py` may call transaction-local `set_config('app.*', ..., true)`. | `backend/migrations/env.py`, `tests/contract/test_migrations_layout.py`, `tests/contract/test_db_readiness.py`, `tests/tenancy/test_rls.py` |
| **Comments & File Order** | Explain *why* in this project's own voice (never claim imitation of external products); complete sentences; `// ── Name ──` / `# ── Name ──` banners on files `> ~200` lines; never comment/reorder `.json`, lockfiles, or binary assets. | `.devin/comment-style.md` |
| **Commits, ADRs & Shell** | Conventional commits (`feat:`, `fix:`, `sec:`, `docs:`, `chore:`). Architectural changes require an ADR in `docs/adr/`. All ops shell scripts must pass syntax validation. | `docs/adr/0001–0004`, `bash -n scripts/ops/*.sh infra/gen-secrets.sh` |

---

## Pillar 3 — Testing & Quality Pyramid

All CI jobs are defined in `.github/workflows/ci.yml` and mirrored in `Makefile`.

| Layer | Blocking Scope | Exact Command(s) | Pass Criterion |
| --- | --- | --- | --- |
| **1. Static Security & Hygiene** | Every PR / Push | `python scripts/security/secret_scan.py`<br>`python scripts/security/check_pins.py --strict`<br>`bash -n scripts/ops/*.sh infra/gen-secrets.sh` | `0` secret findings; all Python/Bun/Docker/GitHub Action pins valid; `0` shell syntax errors |
| **2. Contract & Unit (Backend)** | Every PR / Push | `make test-contract`<br>*(runs `cd tests && python -m pytest -m "not integration"`)* | 100% pass (config prod fail-fast, 92/92 RLS static audit, migrations layout, RabbitMQ/WS fan-out, PC tunnel/WSS compose config, observability, formula AST, pickle/video sniff) |
| **3. Edge-Bridge Safety Unit** | Every PR / Push | `cd edge-bridge && python -m pytest tests` | 100% pass (`test_plc_write_gate.py`, `test_material_plc_safety.py`, `test_telemetry_spool.py`) |
| **4. Frontend Static, Unit & Build** | Every PR / Push | `node scripts/check-i18n.mjs && node scripts/check-hex.mjs`<br>`cd web && bun run lint && bun test && bun run build` | `0` i18n mismatches; `0` new raw hexes; `0` `oxlint` errors; 100% `bun test` pass; clean `tsc -b && vite build` |
| **5. Coverage Floors** | Release / Milestone | `COVERAGE_CHECK=1 make coverage`<br>*(runs `scripts/coverage.sh --check`)* | Backend `>= 48%`, Edge-Bridge `>= 72%`, Web lines `>= 89%` |
| **6. Tenancy / RLS (Live DB)** | Every PR / Push (`up-test`) | `make up-test && make test-db`<br>*(runs `pytest tenancy -m db` as `wds_app`/`wds_system`)* | 100% pass: zero cross-tenant leaks, audit hash chain valid, hierarchy/historian RLS intact |
| **7. Live Integration** | Every PR / Push (`up-test`) | `make test-integration`<br>*(TLS `:8883`, v2 topics against running stack)* | 100% pass: MQTT ingest, RabbitMQ fan-out, REST/WS round-trips |
| **8. Live Security Sweep** | Every PR / Push (`up-test`) | `make test-security`<br>*(runs `cd tests && ... pytest security -s`)* | 100% pass: auth bypass, BOLA (`404`), RBAC, rate-limit `429`, CSP/headers, WS admission, storage/export isolation |
| **9. Browser E2E & Visual QA** | Track B & Release | `make e2e-smoke`<br>`make uat` (`node tests/e2e/uat.mjs`) | `0` console errors; `0` unexpected `4xx`/`5xx`; Desktop (`1440px`) + Mobile (`390px`) + Thai (`th`) + Dark Mode clean |
| **10. SoftPLC Real-Protocol E2E** | Track A Go-Live | OpenPLC (`Modbus TCP :502`) + Prosys/CODESYS (`OPC-UA`) per `docs/plc-sim-setup.md` + `make verify-audit` | Live read + OPC-UA node browse + MFA step-up command write + `verify-audit` exit `0` |

---

## Pillar 4 — Usage, Performance & Operational Measurement (KPIs / SLOs)

| Category | Metric / Probe | Tool / Source | Target / SLO |
| --- | --- | --- | --- |
| **REST API Latency** | `GET .../tags/{id}/history` (15m, 200 reqs, 8 concurrent) & `GET .../tags/latest` (100 reqs) | `make test-perf` (`tests/perf/test_perf_rest.py`) | **p95 ≤ 300 ms** (`0` non-200) |
| **WS Fan-Out Latency** | 100 concurrent `/ws` clients, MQTT publish → WS receive | `make test-perf` (`tests/perf/test_perf_ws.py`) | **p95 ≤ 2.0 s**, `0` missed sockets |
| **Ingest Throughput & Lag** | Multi-org MQTT ingest (`--orgs 3 --rate 20 --seconds 25`) + `wds_ingest_lag_seconds` | `python -I tests/load/ingest_load.py` | Error rate **≤ 1%**, e2e lag **p95 ≤ 5.0 s** |
| **Frontend Bundle & LCP** | Entry JS chunk gzip size; Ops-wall Largest Contentful Paint | `make test-perf` (`tests/perf/test_perf_web.py`, `tests/perf/lcp.mjs`) | Entry chunk **≤ 600 KB gz**; LCP **≤ 10 s** local sanity (**< 2.5 s** prod target) |
| **Insight Engine Cadence** | Full numeric-tag evaluation pass (`wds_insight_eval_last_seconds`) | `make test-perf` (`tests/perf/test_perf_insight.py`) | **< 15.0 s** (`INSIGHT_PERIOD_S`) |
| **DB Pool & Query Safety** | `wds_db_pool_connections`, `pg_stat_activity` | Internal `/metrics`, `docs/db-operations.md` | Pool saturation **< 80%** (`~73 / 97` max); `statement_timeout=15000ms`, `idle_in_transaction=30000ms` |
| **Broker & Ingest Drops** | RabbitMQ `wds.dlq` depth; `wds_mqtt_ingest_dropped_total`; `wds_ws_messages_dropped_total` | Internal `/metrics`, RabbitMQ diagnostics | `wds.dlq = 0`; sustained ingest drops `= 0` |
| **Edge Spool & Freshness** | Heartbeat `buffer_depth` / `buffer_dropped`; `EDGE_STALE_AFTER_S` | `edge-bridge/edge_bridge/spool.py`, `backend/app/core/config.py` | `buffer_dropped = 0` normally; stale UI within **15 s**; alert if active edge stale **> 60 s** |
| **ISA-18.2 Alarm Health** | Alarm flood rate & standing/chattering alarms | `backend/app/alarming/alarms.py`, `web/src/features/alarmquality/` | **< 10 alarms / 10 min** per operator console; `0` unresolved stale alarms on disabled rules |
| **Production OEE** | Availability × Performance × Quality & unclassified stops | `backend/app/production/oee.py`, `downtime_sweep` | Continuous per-site/line OEE rollups; `100%` stops classified before shift handover |

**Internal Prometheus Series (`/metrics`, blocked externally with `404`):** `wds_http_requests_total`, `wds_http_request_duration_seconds`, `wds_ingest_lag_seconds`, `wds_ingest_throttled_total`, `wds_mqtt_ingest_dropped_total`, `wds_db_pool_connections`, `wds_ws_connections`, `wds_ws_messages_dropped_total`, `wds_insight_eval_last_seconds`, `wds_revoked_sessions_cached`.

---

## Pillar 5 — Security & OT Safety (`sec` — IEC 62443 SL 2 Target / OWASP)

Grounded in `docs/security/iec62443-mapping.md`, `docs/security-design.md`, and `docs/ENTERPRISE-DECISIONS-200.md`:

- **Cloud-Never-Owns-Safety (OT Fail-Safe):** E-Stop and physical interlocks live exclusively in hardware safety relays / PLC logic (OpenPLC/industrial PLC). Cloud only issues supervisory commands through the guarded path (`backend/app/edge/commands.py`, `edge-bridge/tests/test_plc_write_gate.py`).
- **AI Actuation Auto-Disarm (`30s`):** New vision rules and material decider default to `dry_run=true` (`backend/app/vision/rules.py`, `material.py`). If `edge-bridge` loses connection `> 30s` (enforced via `offline_write_window_s`), AI actuation auto-disarms to `dry_run` and requires explicit human re-arming + MFA step-up. AI PLC writes are gated by `plan_limits.ai_plc_write` and `gate_min_accuracy`.
- **Command Path Integrity:** Strict TTL (`ttl_s <= 60s`), `idempotency_key`, NTP `clock_ok` (`<= 500ms`), per-tag `cmd_limiter`, DB `FOR UPDATE` serialization, ISA-95 `area_grants` (`Org > Site > Area > Line`), explicit confirm + operator reason, and `sweep_interrupted()` on worker boot.
- **92/92 FORCE-RLS Tenancy:** Three least-privilege Postgres roles (`wds_owner` migrations only; `wds_app` strict FORCE-RLS; `wds_system` scoped workers). Single-site transaction-local `set_config('app.*', ..., true)` in `backend/app/db/context.py`. Non-member org requests return flat `404` (BOLA defense).
- **Keycloak 26.4 OIDC PKCE & Session Revocation:** Authorization Code + PKCE (`wds-web`), `directAccessGrantsEnabled: false` (`infra/keycloak-prod/realm-wds.json`), TOTP MFA step-up (`browser-loa`, `deps.step_up`), back-channel logout + `NOTIFY wds_authz` + `authz_sweep` (`<= 5s` active REST/WS kill). `/admin/` and `/realms/master/` are never proxied. `OriginGuardMiddleware` enforces allowlisted Origins; WS tokens ride in the first frame (never `?token=`).
- **OT Conduit (Mosquitto dynsec + WSS `/mqtt`):** Per-edge credentials (`edge-{id}-v{n}`) with strict topic ACLs (`v2/{org}/{site}/{edge}/#`), zero-downtime dual-cred rotation, LAN TLS 1.2+ `:8883` (`ca.key` offline) or Cloudflare Tunnel `WSS :443 /mqtt` → nginx → `mosquitto:9001`. Plaintext `:1883` is test-overlay only.
- **Secrets, Supply Chain & Perimeter:** All secrets file-mounted under `/run/secrets/*` (zero inline secrets in `.env`/`docker inspect`), `APP_ENV=prod` fail-fast (`config.py`), `APP_ENV=prod make secrets-check`, `scripts/security/secret_scan.py`, `scripts/security/check_pins.py --strict`. Nginx blocks `/docs`, `/redoc`, `/openapi.json`, `/metrics`, `/readyz` with `404` externally and strips `$args` via `uri_only` logging.
- **ONNX Sandbox, Uploads & Egress:** Uploaded `.pt` models are statically scanned (`vision/ptscan.py`) and converted to `.onnx` inside `model-converter` (`network_mode: none`, read-only rootfs, 3 GiB `RLIMIT_AS`, wall-clock timeout); only `.onnx` is served. Videos undergo magic-byte sniffing (`test_video_sniff.py`); object keys are `{org_id}/`-prefixed (`test_storage_isolation.py`); outbound webhooks pass `backend/app/core/egress.py` SSRF guard and HMAC-SHA256 signing.
- **Tamper-Evident Audit & Cloudflare R2 DR:** Per-org SHA-256 hash chain on `audit_log` (`make verify-audit`). Automated daily `pg_dump -Fc` (`wds` + `keycloak`) to **Cloudflare R2** (`infra/backup/backup.sh`, 30d retention), verified by `DUMP=backups/wds-<ts>.dump ./scripts/ops/restore-drill.sh --yes` and guarded by `RESTORE_CONFIRM=1 make restore`.

---

## Pillar 6 — Binary Go/No-Go Release Gate & Verification Matrix

**Rule:** **GO** only when EVERY gate for the target track is **PASS**. Any single failure is **NO-GO**.

| Gate | Track | Exact Verification Command / Check | Binary Pass Criterion | Evidence / Ref |
| --- | --- | --- | --- | --- |
| **G1. Secrets & Supply Chain** | A, B | `python scripts/security/secret_scan.py && python scripts/security/check_pins.py --strict` | Exit `0`, `0` findings | `.github/workflows/ci.yml` |
| **G2. Prod Fail-Fast & Preflight** | A | `APP_ENV=prod SECRETS_DIR=../files/secrets make secrets-check && SECRETS_DIR=../files/secrets CERTS_DIR=../files/certs make preflight` | Exit `0`, prints `RESULT: PASS`, `ca.key` absent from `CERTS_DIR` | `docs/PRE-DEPLOY-CHECKLIST.md` |
| **G3. Contract, Edge & Web CI** | A, B | `make test-contract && (cd edge-bridge && python -m pytest tests) && node scripts/check-i18n.mjs && node scripts/check-hex.mjs && (cd web && bun run lint && bun test && bun run build)` | Exit `0`, `0` failures, `0` lint/i18n/hex errors | `Makefile`, `web/package.json` |
| **G4. Coverage Floors** | A, B | `COVERAGE_CHECK=1 make coverage` | Backend `>= 48%`, Edge `>= 72%`, Web `>= 89%` | `scripts/coverage.sh` |
| **G5. Live RLS, Integration & Sec** | A, B | `make up-test && make test-db && make test-integration && make test-security` | Exit `0`, 92/92 FORCE-RLS verified, `0` BOLA/auth/storage findings | `tests/tenancy/`, `tests/security/` |
| **G6. Performance & Load SLOs** | A | `make test-perf` + `python -I tests/load/ingest_load.py --orgs 3 --rate 20 --seconds 25` | REST p95 `<= 300ms`, WS p95 `<= 2.0s` (`0` miss), chunk `<= 600KB gz`, insight `< 15s`, load err `<= 1%` / p95 `<= 5s` | `tests/perf/`, `tests/load/ingest_load.py` |
| **G7. Runtime, RabbitMQ & Perimeter** | A | `docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.pc.yml ps` + `curl -fsS https://console.<domain>/api/health` | All services healthy, `kc-sync`/`migrate` exit `0`, `wds.dlq = 0`, `/metrics`/`/readyz`/`/docs` return `404` publicly | `docker-compose.pc.yml`, `web/nginx.conf` |
| **G8. Real PLC & OT Fail-Safe** | A | OpenPLC (`:502`) + Prosys/CODESYS (`OPC-UA`) + 30s edge disconnect test | Live read, OPC-UA browse, MFA command write, AI auto-disarm to `dry_run` `> 30s`, `make verify-audit` exit `0` | `docs/plc-sim-setup.md` |
| **G9. Off-PC Backup & Restore** | A | `make backup && DUMP=backups/wds-<ts>.dump ./scripts/ops/restore-drill.sh --yes && make verify-audit` | R2 upload succeeds, throwaway restore + `alembic current` + `verify-audit` exit `0` | `docs/db-operations.md` |
| **G10. E2E Visual & Offline Demo** | B | `make e2e-smoke && make uat` + offline rehearsal on `127.0.0.1:5173` (`make up && make seed-dev && python scripts/seed_material_demo.py`) | `0` console errors, `0` `4xx`/`5xx`, 1440/390/TH/Dark clean, 3D Twin + Aggregate AI + command + audit run 100% offline | `tests/e2e/uat.mjs`, `PRODUCT.md` |
