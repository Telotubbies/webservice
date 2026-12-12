# Vissointan — 200 Enterprise SCADA & Deployment Decision Cases (Best-Practice Playbook)

> **Purpose:** Complete 200-case engineering, OT safety, security, infrastructure, UX, and thesis-defense Q&A bank for **Vissointan (LINE CONSOLE)**. Every decision follows **IEC 62443**, **ISA-101**, **ISA-18.2**, **ISA-95**, **Ponytail (YAGNI)**, and our confirmed **Local PC + Cloudflare Tunnel + RabbitMQ + Postgres RLS** architecture.
>
> **Status legend:** `[Done]` implemented & verified · `[Track A]` real-plant go-live task · `[Track B]` thesis/demo task · `[Scale]` when growing > 5 plants.

---

## Domain 1: OT Safety, Fail-Safe & PLC Control (`Q001–Q020`)

- **Q001 — Should emergency stop (E-Stop) or safety interlocks ever live in the cloud backend?**
  **Best Practice:** Never. "Cloud Never Owns Safety" — hardware/PLC safety relays & OpenPLC ladder logic own all interlocks; cloud only sends supervisory commands. `[Done]`
- **Q002 — What happens if a PLC command is delayed in transit for 2 minutes due to network lag?**
  **Best Practice:** Enforce strict command TTL (`ttl_s <= 60s`); `edge-bridge` drops any expired command before touching the PLC and returns `expired`. `[Done]`
- **Q003 — What if an operator double-clicks "Start Conveyor" or retries over a flaky connection?**
  **Best Practice:** Require `idempotency_key` per command so duplicate submissions return the existing command record instead of firing twice. `[Done]`
- **Q004 — What if `edge-bridge` loses connection to the server while AI Vision Actuation is armed?**
  **Best Practice:** Auto-disarm AI actuation to safe `dry_run` mode after 30s offline; require explicit human re-arming after reconnection. `[Track A]`
- **Q005 — Should an automated API key be allowed to create critical alarm rules or arm AI PLC writes?**
  **Best Practice:** No. Enforce human-user signature (`_require_human`) and OIDC MFA step-up for critical control/safety mutations. `[Done]`
- **Q006 — What if an operator types `NaN`, `Infinity`, or an out-of-range setpoint (e.g. `-50` or `9999`)?**
  **Best Practice:** Reject non-finite floats at Pydantic validation and clamp/validate against tag `min`/`max` bounds on both backend and edge. `[Done]`
- **Q007 — Can viewing a 3D Plant Twin or 2D Mimic accidentally trigger a PLC write?**
  **Best Practice:** Never. All writes must traverse the explicit guarded command path (role + edge online + clock sync + confirm modal + rate limit + audit). `[Done]`
- **Q008 — What if the backend restarts while a PLC command is in `dispatched` state?**
  **Best Practice:** Run `sweep_interrupted()` on boot before accepting traffic to reconcile stale in-flight commands deterministically. `[Done]`
- **Q009 — How do we prevent a compromised or buggy UI from flooding a PLC with 100 writes/second?**
  **Best Practice:** Enforce per-tag command rate limits (`cmd_limiter`) on backend and hardware write-gate checks on `edge-bridge`. `[Done]`
- **Q010 — What if two operators send conflicting commands to the same motor simultaneously?**
  **Best Practice:** Serialize commands per tag/equipment with DB row locking (`FOR UPDATE`) and log both actors in the audit trail. `[Done]`
- **Q011 — Should the console allow PLC writes when the edge gateway's NTP clock is skewed > 500ms?**
  **Best Practice:** Block writes (`clock_ok=false`) because TTL verification and audit ordering cannot be trusted under clock drift. `[Done]`
- **Q012 — How should destructive PLC commands (Stop Line / Override) be confirmed in UI?**
  **Best Practice:** Require explicit confirmation dialog + mandatory operator reason text (clearing validation error immediately once typed). `[Done]`
- **Q013 — Should simulated/demo tags ever look identical to live PLC tags?**
  **Best Practice:** Never. Label `data_origin != production` visually with dashed/blue `sim` badges and block demo sites from ERP outbox dispatch. `[Done]`
- **Q014 — What if a PLC write succeeds at the coil but the `cmd-resp` MQTT packet drops?**
  **Best Practice:** Publish `cmd-resp` with MQTT QoS 1; backend marks timeout honestly as `unknown/timed_out` and operator verifies live readback tag. `[Done]`
- **Q015 — Should per-area command permissions exist for multi-line factories?**
  **Best Practice:** Yes. Enforce ISA-95 `Org > Site > Area > Line` command scopes so Line 1 operators cannot stop Line 2. `[Done]`
- **Q016 — What if an operator enters a decimal with a comma (`12,5`) on a localized keypad?**
  **Best Practice:** Normalize comma-decimals safely in setpoint inputs before numeric validation (Postel's Law) while still rejecting malformed text. `[Done]`
- **Q017 — How should AI PLC writes be monetized/bounded in multi-tenant SaaS?**
  **Best Practice:** Gate behind `plan_limits.ai_plc_write` + per-site accuracy gate (`gate_min_accuracy >= 95%`) + explicit site arming. `[Done]`
- **Q018 — Should `dry_run=true` commands still write to the audit log?**
  **Best Practice:** Yes — record dry-run decisions with `dry_run=true` for operator training and AI shadow-mode evaluation without touching PLC coils. `[Done]`
- **Q019 — What if a Modbus/OPC-UA read fails temporarily on one register?**
  **Best Practice:** Emit tag quality `q="bad"` rather than repeating the last good number; never fake healthy telemetry. `[Done]`
- **Q020 — How should we verify PLC safety invariants before any release?**
  **Best Practice:** Run `edge-bridge/tests/test_material_plc_safety.py` and `test_plc_write_gate.py` in CI on every PR. `[Done]`

---

## Domain 2: Edge Gateway, Spooling & Connectivity (`Q021–Q040`)

- **Q021 — Should remote `edge-bridge` nodes use AMQP (RabbitMQ) directly instead of MQTT?**
  **Best Practice:** No. Keep OT edge devices on MQTT (lightweight, LWT, UNS topic hierarchy, QoS1, dynsec ACLs); bridge/process in backend via RabbitMQ. `[Done]`
- **Q022 — How does a remote factory `edge-bridge` reach a PC server behind Cloudflare Tunnel without port forwarding?**
  **Best Practice:** Use MQTT over WebSockets (`MQTT_TRANSPORT=websockets`, `WSS :443 /mqtt` → nginx → `mosquitto:9001` internal WS listener) protected by dynsec auth. `[Done]`
- **Q023 — How should a local-LAN `edge-bridge` in the same building connect?**
  **Best Practice:** Direct TLS 1.2+ on `:8883` (`MQTT_TRANSPORT=tcp`) with pinned CA (`ca.crt`) for lowest latency and zero internet dependency. `[Done]`
- **Q024 — What happens to telemetry if the PC server or internet goes offline for 4 hours?**
  **Best Practice:** `edge-bridge` buffers `tele/*` in local SQLite (`spool.py`) and replays oldest-first on reconnect with bounded in-flight window (`_DRAIN_WINDOW=10`). `[Done]`
- **Q025 — What if the edge SQLite spool reaches disk/row capacity during a multi-day outage?**
  **Best Practice:** Evict oldest rows (ring-buffer policy), increment `buffer_dropped`, and report `buffer_depth`/`buffer_dropped` in every 5s heartbeat. `[Done]`
- **Q026 — How do we prevent duplicate rows in `tag_history` when QoS 1 or spool replays samples?**
  **Best Practice:** Deduplicate idempotently via `ON CONFLICT (tag_id, ts) DO NOTHING` and keep `tag_latest` monotonic (`WHERE tag_latest.ts < excluded.ts`). `[Done]`
- **Q027 — How do we detect an ungracefully powered-off edge gateway within seconds?**
  **Best Practice:** Configure MQTT Last Will and Testament (LWT) on `hb` topic (`{"status":"down"}`) plus backend `EDGE_STALE_AFTER_S` watchdog. `[Done]`
- **Q028 — Should edge devices share a single static MQTT username/password?**
  **Best Practice:** Never. Mint per-edge credentials (`edge-{edge_id}-v{n}`) via Mosquitto dynamic-security reconciler with topic ACLs scoped strictly to `v2/{org}/{site}/{edge}/#`. `[Done]`
- **Q029 — How do we rotate an edge gateway's MQTT password without downtime?**
  **Best Practice:** Dual-credential grace window (`v{n}` + `v{n+1}`): push new cred over `cred` topic, edge reconnects with `v{n+1}`, reconciler disables `v{n}`. `[Done]`
- **Q030 — Should backend trust `org_id`/`site_id`/`edge_id` inside the JSON payload?**
  **Best Practice:** Never. Extract `org/site/edge` strictly from the MQTT topic path and verify against active `Registry` (defense-in-depth behind broker ACLs). `[Done]`
- **Q031 — What if an edge device sends telemetry with a timestamp 2 days in the future or 2 weeks old?**
  **Best Practice:** Drop samples outside `[-FUTURE_SKEW_S, +HISTORY_MAX_AGE_S]` and increment Prometheus drop counters. `[Done]`
- **Q032 — How should a new factory site onboard an edge gateway without hand-editing `.env`?**
  **Best Practice:** Zero-touch enrollment: Admin generates one-time enroll code in UI → single `edge-bridge` enroll command fetches identity/certs/creds → config pushed over MQTT `cfg`. `[Track A]`
- **Q033 — What if an attacker brute-forces the unauthenticated `/api/v1/enroll` endpoint?**
  **Best Practice:** Enforce tight per-IP rate limiting (`enroll_limiter`), short-lived single-use codes, and constant-time comparison. `[Done]`
- **Q034 — Should plaintext MQTT `:1883` ever be enabled in production?**
  **Best Practice:** Never. `:1883` exists exclusively in `infra/mosquitto-extras-test/test.conf` under the test overlay. `[Done]`
- **Q035 — How do we handle one noisy tenant publishing 50,000 msgs/min?**
  **Best Practice:** Enforce per-org `TieredRateLimiter` (`plans.ingest_msgs_per_min`) in `ingest.py` so one noisy tenant cannot starve others. `[Done]`
- **Q036 — What if an edge gateway reconnects repeatedly in a tight loop during a broker restart?**
  **Best Practice:** Use supervised exponential backoff (`1s → 60s`) with `±50%` jitter in `mqtt_bridge.py` to prevent thundering herds. `[Done]`
- **Q037 — How should edge logs reach the central console without SSHing into factory Pis?**
  **Best Practice:** Ship structured JSON logs over `v2/{org}/{site}/{edge}/logs` (QoS 1) with bounded rate and size limits. `[Done]`
- **Q038 — Should `edge-bridge` store PLC passwords in plaintext on disk?**
  **Best Practice:** Seal `cfg.json` at rest using `state_key` issued during enrollment (`secretbox`). `[Done]`
- **Q039 — What if Mosquitto's container volume is wiped and recreated?**
  **Best Practice:** `Reconciler` automatically re-initializes `dynamic-security.json` from `svc_dynsec_admin_pw` and re-provisions `svc-backend` + all active edges on boot. `[Done]`
- **Q040 — When should single-node Mosquitto be upgraded to a clustered broker (EMQX/HiveMQ)?**
  **Best Practice:** Only when exceeding ~500 concurrent edges or requiring multi-region active-active broker HA (`> 5–10` plants). `[Scale]`

---

## Domain 3: RabbitMQ Quorum, Async Workers & 3-Process Split (`Q041–Q060`)

- **Q041 — Why split the FastAPI monolith into 3 processes (`api`, `worker`, `scheduler`)?**
  **Best Practice:** Decouples HTTP/WS latency from heavy ingest/cron jobs, enables horizontal `api` scaling (`N` replicas), and prevents duplicate cron sweeps. `[Done]`
- **Q042 — Should local dev require running 3 separate backend containers?**
  **Best Practice:** No. Default `WDS_PROCESS_ROLE=all` keeps single-container `make up` DX; use `--profile split` in dev and 3-process split in `docker-compose.prod.yml`. `[Done]`
- **Q043 — Classic mirrored queues vs Quorum queues in RabbitMQ 4.x?**
  **Best Practice:** Always use **Quorum queues** (`x-queue-type: quorum`) with `x-delivery-limit=5` — classic mirrored queues are removed in RabbitMQ 4.x. `[Done]`
- **Q044 — How do we prevent data loss between Postgres commit and RabbitMQ publish (dual-write bug)?**
  **Best Practice:** Keep Postgres `jobs` table as the **transactional outbox**; publish lightweight wake hints (`dispatch_job_hint`) strictly *after* `tenant_tx` commits, with DB polling as fallback. `[Done]`
- **Q045 — What happens when a consumer receives malformed JSON or an unrecoverable payload?**
  **Best Practice:** Raise `PermanentError` → `nack(requeue=False)` so RabbitMQ routes it immediately to `wds.dlx` / `wds.dlq` instead of infinite poison-pill loops. `[Done]`
- **Q046 — What happens on a transient network/DB error inside a RabbitMQ consumer?**
  **Best Practice:** `nack(requeue=True)` up to `x-delivery-limit=5`, then automatically dead-letter to `wds.dlq` for operator inspection. `[Done]`
- **Q047 — How do multiple `backend` API replicas push live telemetry/alarms to their own WebSocket clients?**
  **Best Practice:** Worker publishes to durable topic exchange `wds.events` (`org.{org_id}.{type}`); each `api` replica binds an exclusive auto-delete queue `ws.fanout.<instance_id>`. `[Done]`
- **Q048 — How do we avoid double-delivering a WebSocket event to the same API replica that published it?**
  **Best Practice:** Stamp every fan-out envelope with `origin_id = st.instance_id` and drop self-originated echoes in `handle_fanout_message`. `[Done]`
- **Q049 — Should `role=all` publish WS events through RabbitMQ?**
  **Best Practice:** No. In single-process `all` mode, local `ws.broadcast` already reaches every socket — skip broker fan-out to avoid wasted hops and echoes. `[Done]`
- **Q050 — How do we keep `ingest_worker` from opening 1 Postgres transaction per telemetry sample?**
  **Best Practice:** Drain queued telemetry in micro-batches (`TELEMETRY_BATCH_MAX=100` via `get_nowait`) and write via `record_batch` (1 tx per org), flushing before non-telemetry messages to preserve order. `[Done]`
- **Q051 — Should raw camera video frames (`vision/frame/+`) be routed through RabbitMQ?**
  **Best Practice:** Never. Binary video frames bloat broker RAM/disk; keep frames transient on QoS 0 / direct MJPEG or MediaMTX WebRTC. `[Done]`
- **Q052 — What if `RABBITMQ_URL` is unset during standalone unit/contract tests?**
  **Best Practice:** `Broker.from_env()` enters safe no-op disabled mode without even importing `aio_pika`, so all unit tests run fast without containers. `[Done]`
- **Q053 — What if `RABBITMQ_URL` IS set in production, but RabbitMQ is down at boot?**
  **Best Practice:** Fail fast on `boot_runtime` (let Docker restart policy retry after `depends_on: service_healthy`) rather than silently running with broken cross-replica fan-out. `[Done]`
- **Q054 — How should RabbitMQ credentials be passed in `docker-compose.prod.yml`?**
  **Best Practice:** Password-less `RABBITMQ_URL` + file-mounted `/run/secrets/rabbitmq_pw` (`RABBITMQ_PASSWORD_FILE`), verified by `secret_scan` and `test_infra_rabbit.py`. `[Done]`
- **Q055 — Should RabbitMQ's management UI port `15672` be exposed publicly in production?**
  **Best Practice:** Never. `docker-compose.prod.yml` strips it (`ports: !reset []`); keep loopback `127.0.0.1:15672` in dev only. `[Done]`
- **Q056 — How do we prevent `backend-scheduler` from running duplicate cron sweeps?**
  **Best Practice:** Pin `backend-scheduler` to `deploy.replicas: 1` (singleton); for future multi-node K8s, add a Postgres advisory lock (`pg_try_advisory_lock`). `[Done / Scale]`
- **Q057 — What prefetch count (QoS) should RabbitMQ job consumers use?**
  **Best Practice:** Bounded prefetch (`DEFAULT_PREFETCH_COUNT=10`) so one slow webhook/report worker never hoards hundreds of unacked messages. `[Done]`
- **Q058 — How do we ensure in-flight WS fan-out publishes and consumers drain cleanly on `SIGTERM`?**
  **Best Practice:** `shutdown_runtime` stops tasks → flushes `history_buf` → drains `ws.drain_fanout()` → closes job consumer handles → closes broker → closes DB pools. `[Done]`
- **Q059 — Should we use RabbitMQ as a distributed Rate Limiter store?**
  **Best Practice:** No. Rate limiters need atomic counters/TTLs; keep in-process for 1 API replica, add Redis when scaling `api` to `> 1` replica. `[Scale]`
- **Q060 — How should we monitor RabbitMQ health in production?**
  **Best Practice:** Healthcheck via `rabbitmq-diagnostics -q ping` + alert whenever `wds.dlq` message count `> 0` or consumer count drops to `0`. `[Track A]`

---

## Domain 4: PostgreSQL 16, Multi-Tenant RLS & Historian (`Q061–Q080`)

- **Q061 — Why use Postgres Row-Level Security (RLS) instead of `WHERE org_id = $1` in application code?**
  **Best Practice:** Defense-in-depth at the DB engine level: even a buggy SQL query cannot leak another tenant's rows when `wds_app` runs under `FORCE ROW LEVEL SECURITY`. `[Done]`
- **Q062 — How should DB roles be separated?**
  **Best Practice:** 3 strict roles: `wds_owner` (migrations only), `wds_app` (request handlers — strict RLS, no bypass), `wds_system` (ingest/workers — scoped via `tenant_tx` / `global_tx`). `[Done]`
- **Q063 — How do we guarantee every new tenant table gets RLS + policies + grants?**
  **Best Practice:** Enforce statically in CI via `tests/contract/test_db_readiness.py` (verifies all 92 tenant tables across migrations `0001–0073`) and live via `tests/tenancy/test_rls.py`. `[Done]`
- **Q064 — Should `set_config('app.org_id', ...)` ever be session-scoped instead of transaction-local?**
  **Best Practice:** Never. Always use `is_local = true` inside `tenant_tx` so pooled connections can never bleed tenant context to the next request. `[Done]`
- **Q065 — How should connection pools be sized across 3 backend processes on a single Postgres (`max_connections=100`)?**
  **Best Practice:** Cap `DEFAULT_MAX_SIZE=8` per pool (3 processes × 2 pools × 8 = 48 max conns), leaving headroom for Keycloak, migrations, backups, and admin psql. `[Done]`
- **Q066 — How do we stop a runaway analytics query from locking up the whole database?**
  **Best Practice:** Set server-side `statement_timeout=15000ms` and `idle_in_transaction_session_timeout=30000ms` on every asyncpg pool connection (`pool.py`). `[Done]`
- **Q067 — How do we identify which backend role (`api`/`worker`/`scheduler`) owns a slow query in `pg_stat_activity`?**
  **Best Practice:** Tag every pool connection with `application_name = f"wds-{role}"`. `[Done]`
- **Q068 — Native Postgres monthly partitions vs TimescaleDB for `tag_history`?**
  **Best Practice:** Native Postgres 16 declarative monthly partitions + BRIN indexes + 1m/1h rollup tables (ADR-0002): zero extension/upgrade lock-in, instant `DROP TABLE` retention. `[Done]`
- **Q069 — What if `backend-scheduler` fails to create next month's partition before midnight?**
  **Best Practice:** Create 3 months ahead on boot + daily sweep, and maintain a default partition fallback so ingest never crashes. `[Done]`
- **Q070 — Should we squash the 73 Alembic migrations before production launch?**
  **Best Practice:** No — keep the verified linear `0001 → 0073` chain intact so existing staging/dev DBs upgrade seamlessly; verify single head in `test_db_readiness.py`. `[Done]`
- **Q071 — Should the API server run Alembic migrations automatically on startup?**
  **Best Practice:** Never. Run migrations in a dedicated one-shot `migrate` container (`wds_owner` role) before `backend` starts; `/readyz` returns `503` if DB is not at head. `[Done]`
- **Q072 — How do we prevent the `jobs` table from growing unbounded (previously 86k rows)?**
  **Best Practice:** Run daily `_prune_jobs` retention sweep (30-day retention on `done`/`dead` rows) in `backend-scheduler`. `[Done]`
- **Q073 — How should per-tenant data retention be enforced across plans?**
  **Best Practice:** `plans.retention_prune` + `lifecycle_policy.retention_sweep` drop expired tenant rows according to each org's plan tier. `[Done]`
- **Q074 — What if a migration modifies a table with `FORCE ROW LEVEL SECURITY` during a backfill?**
  **Best Practice:** Only toggle `NO FORCE` inside the same migration transaction and always restore `FORCE ROW LEVEL SECURITY` before commit (verified by `test_db_readiness.py`). `[Done]`
- **Q075 — Should `wds_app` ever have a `USING (true)` policy on a tenant table?**
  **Best Practice:** Never — blocked statically by `test_db_readiness.py`. `[Done]`
- **Q076 — What if `Pools.close()` hangs during shutdown because a query is stuck?**
  **Best Practice:** Bound `pool.close()` with a 5s timeout and fall back to `pool.terminate()` inside `try/finally` so both pools always close. `[Done]`
- **Q077 — How do we verify database backups are actually restorable (not corrupt)?**
  **Best Practice:** Run `scripts/ops/restore-drill.sh --yes` into a scratch DB and run `make verify-audit` to confirm the SHA-256 audit chain passes. `[Track A]`
- **Q078 — Should `make restore` ever run without an explicit safety guard?**
  **Best Practice:** Never — `Makefile` requires `RESTORE_CONFIRM=1` to prevent accidental production database wipes. `[Done]`
- **Q079 — When should we add PgBouncer in front of PostgreSQL?**
  **Best Practice:** When scaling `api` + `worker` past ~6 total containers or > 80 concurrent DB connections. `[Scale]`
- **Q080 — How do we prevent `plan_limit` race conditions under concurrent invites/edge enrollments?**
  **Best Practice:** Enforce hard caps in Postgres triggers (`RAISE EXCEPTION 'plan_limit:<key>'`), mapped cleanly to HTTP `402` by `plan_limit_handler`. `[Done]`

---

## Domain 5: Security, IAM, Keycloak OIDC & Audit (`Q081–Q100`)

- **Q081 — Should anonymous read access to the console ever be allowed?**
  **Best Practice:** No. Sign-in wall is mandatory (except public `/`, `/signin`, `/status`). `[Done]`
- **Q082 — How should the browser authenticate without storing long-lived secrets in JS?**
  **Best Practice:** Keycloak 26.4 OIDC Authorization Code Flow with **PKCE** (`wds-web` public client) proxied same-origin via nginx (`/realms/wds/`). `[Done]`
- **Q083 — Must `directAccessGrantsEnabled` be disabled in production Keycloak?**
  **Best Practice:** Yes — password grant is only for dev/test harnesses; disable it in `infra/keycloak-prod/realm-wds.json` before going live. `[Track A]`
- **Q084 — What if an admin revokes a user's access or disables an account mid-shift?**
  **Best Practice:** Keycloak back-channel logout + Postgres `NOTIFY wds_authz` + periodic `authz_sweep` terminate active REST/WS sessions within ≤ 5 seconds. `[Done]`
- **Q085 — Should `/admin/` or `/realms/master/` of Keycloak be proxied through nginx?**
  **Best Practice:** Never. Expose only `/realms/wds/` and `/resources/` publicly; keep Keycloak admin console strictly on loopback `:8080`. `[Done]`
- **Q086 — Should dev demo tokens (`demo-operator` / `demo-viewer`) exist in production?**
  **Best Practice:** Never. Compiled/gated out whenever `APP_ENV != dev` and verified by `test_config_prod.py`. `[Done]`
- **Q087 — How should non-member requests to `/api/v1/orgs/{other_org}/...` respond?**
  **Best Practice:** Return flat `404` (never `403`) to prevent org-existence enumeration (ADR-13, BOLA defense). `[Done]`
- **Q088 — How do we protect WebSockets from Cross-Site WebSocket Hijacking (CSWSH)?**
  **Best Practice:** Enforce strict `OriginGuardMiddleware` allowlist on both WS upgrades and mutating REST calls, and send auth token in the first WS frame (never in query string `/ws?token=`). `[Done]`
- **Q089 — How do we prevent credentials from leaking into nginx access logs?**
  **Best Practice:** Use custom `uri_only` log format (`$uri` without `$args`/`$request_uri`). `[Done]`
- **Q090 — Should FastAPI `/docs`, `/redoc`, `/openapi.json`, `/metrics`, or `/readyz` be reachable from the internet?**
  **Best Practice:** Never. Disabled when `APP_ENV != dev` AND explicitly blocked with `404` + security headers in `web/nginx.conf`. `[Done]`
- **Q091 — How do we prevent secrets from appearing in `docker inspect`?**
  **Best Practice:** Mount all secrets as files under `/run/secrets/*` (Docker secrets) and fail fast if `APP_ENV=prod` sees dev-default strings (`wds-dev-pass`, etc.). `[Done]`
- **Q092 — How do we prove audit logs were not tampered with after an incident?**
  **Best Practice:** Maintain a per-org SHA-256 hash chain on `audit_log` verified by `make verify-audit`. `[Done]`
- **Q093 — How do we prevent SSRF when admins configure outbound webhooks or external model endpoints?**
  **Best Practice:** Validate egress URLs through `backend/app/core/egress.py` and sign outbound webhooks with HMAC-SHA256 (`X-WDS-Signature`). `[Done]`
- **Q094 — Should `CORS_ORIGIN=*` or `http://localhost:5173` ever be accepted in `APP_ENV=prod`?**
  **Best Practice:** Never — `config.py` fails fast at import time (`test_config_prod.py`). `[Done]`
- **Q095 — How should OPC-UA node browse/read inputs be bounded against memory DoS?**
  **Best Practice:** Cap `ReadNodesIn.node_ids` length (`1..512`) and `sample_max` (`1..50`) at trust boundaries (`test_input_hardening.py`). `[Done]`
- **Q096 — How do we protect the unauthenticated back-channel logout endpoint from JWKS CPU exhaustion?**
  **Best Practice:** Apply tight per-IP rate limiting (`logout_limiter`) before JWKS signature verification. `[Done]`
- **Q097 — Should browser CSP allow `fonts.googleapis.com` or `unsafe-eval`?**
  **Best Practice:** Never. Self-host all fonts (`@fontsource/*`) so CSP stays locked at `default-src 'self'; script-src 'self'; font-src 'self'`. `[Done]`
- **Q098 — How do we prevent supply-chain drift in Python and Docker dependencies?**
  **Best Practice:** Pin exact versions in `requirements.txt`, `bun.lock`, and `docker-compose*.yml`, gated by `scripts/security/check_pins.py --strict` in CI. `[Done]`
- **Q099 — How do we verify no secrets were accidentally committed to git?**
  **Best Practice:** Run `scripts/security/secret_scan.py` in CI and pre-push checks (`0 findings`). `[Done]`
- **Q100 — How do we demonstrate IEC 62443 readiness to enterprise buyers and thesis examiners?**
  **Best Practice:** Maintain `docs/security/iec62443-mapping.md`, `docs/security-design.md`, and run `tests/security/` (auth bypass, BOLA, WS admission, storage isolation). `[Done]`

---

## Domain 6: Edge Vision AI, ONNX Sandbox & Model Lifecycle (`Q101–Q120`)

- **Q101 — Why is loading a customer-uploaded `.pt` PyTorch weight file dangerous?**
  **Best Practice:** PyTorch `.pt` files use Python `pickle` (arbitrary code execution on load). Always scan statically (`ptscan.py`) and convert inside `model-converter` with `network_mode: none`, read-only rootfs, `RLIMIT_AS` 3 GiB cap, and wall-clock timeout. `[Done]`
- **Q102 — Should inference run directly on `.pt` files in production?**
  **Best Practice:** Never. Convert to `.onnx` inside the sandbox, inspect protobuf metadata in a bounded subprocess, and serve only `.onnx` via `model-server`. `[Done]`
- **Q103 — How do we stop `model-server` ONNX Runtime / OpenCV from starving CPU cores on a PC host?**
  **Best Practice:** Pin `ORT_THREADS` / `CV_THREADS` and cap container CPU quota (`cpus: 4` or PC limit) so inference never stalls MQTT ingest or Postgres. `[Done]`
- **Q104 — What stops a low-accuracy or unverified AI model from driving a real PLC sorter?**
  **Best Practice:** Enforce `gate_min_accuracy` (`double precision`, migration `0073`) + explicit per-site AI Arming requiring human signature + MFA step-up. `[Done]`
- **Q105 — How should Aggregate AI make a truck-level gravel vs sand decision without flickering?**
  **Best Practice:** Aggregate per-frame detections over the truck window (`aggregate-ai.md`), lock one decision per truck with confidence margin, and log the signed decision event. `[Done]`
- **Q106 — What if the camera feed drops or returns black/corrupt frames?**
  **Best Practice:** Detect stream loss in `vision/runner.py`, emit camera unhealthy status, show `ErrorState + Retry` in UI (never infinite `<Skeleton>`), and never actuate PLC on stale frames. `[Done]`
- **Q107 — Should raw MJPEG camera streams be buffered in nginx?**
  **Best Practice:** Never. Set `proxy_buffering off` and `proxy_read_timeout 1h` on the `/stream` location in `web/nginx.conf`. `[Done]`
- **Q108 — How should large video uploads (up to 200 MB) be proxied without OOMing nginx?**
  **Best Practice:** Set `client_max_body_size 210m` and `proxy_request_buffering off` specifically on the `/videos` upload route while keeping global default `10m`. `[Done]`
- **Q109 — How do we prevent YAML injection when exporting reviewed vision datasets (`data.yaml`)?**
  **Best Practice:** Serialize class labels/paths safely via JSON-compatible YAML escaping (`46740e2`, `test_input_hardening.py`). `[Done]`
- **Q110 — Should vision event reviews (`review_event` / `bulk_review`) accept API-key tokens?**
  **Best Practice:** No. Require human-user signature and strict integer `corrected_class_id` validation (`strict=True`). `[Done]`
- **Q111 — What if `model_version_id` is `None` on a vision event?**
  **Best Practice:** Serialize as JSON `null` (never string `"None"` — fixed in `46740e2`). `[Done]`
- **Q112 — How do we deploy an updated `.onnx` model to remote edge gateways?**
  **Best Practice:** Store model artifact in object storage (Garage / R2), push version metadata over MQTT `cfg`, edge downloads & verifies SHA-256 checksum before hot-swapping. `[Done]`
- **Q113 — What if a newly deployed AI model shows rising false positives in production?**
  **Best Practice:** One-click disarm to `Dry-Run` in Security/AI Arming + instant rollback to the previous registered `model_version`. `[Done]`
- **Q114 — How should transient live camera preview frames behave under heavy telemetry bursts?**
  **Best Practice:** Publish preview frames at QoS 0 and shed frames first when ingest queue > 50% full, while keeping signed `vision/event`, `vision/audit`, and `vision/count` at QoS 1 (never shed). `[Done]`
- **Q115 — How should `model-converter` decouple from local shared disk (`/data/convert`) when scaling multi-node?**
  **Best Practice:** Upload `.pt` to S3/R2, dispatch conversion job via RabbitMQ `jobs.model_convert` quorum queue, converter uploads `.onnx` back to S3/R2. `[Scale]`
- **Q116 — How do we ensure tenant A cannot download tenant B's trained YOLO weights or videos?**
  **Best Practice:** Prefix every object key with `{org_id}/...`, enforce tenant checks before signed URL/stream access, and verify via `tests/security/test_storage_isolation.py`. `[Done]`
- **Q117 — Should raw camera images be stored permanently in Postgres?**
  **Best Practice:** Never. Keep Postgres for structured metadata/audit; store bounded thumbnails/clips in object storage with per-org retention lifecycle. `[Done]`
- **Q118 — What if a customer uploads a spoofed `.mp4` (actually HTML/script)?**
  **Best Practice:** Sniff magic bytes (`tests/contract/test_video_sniff.py`) and serve uploads with `X-Content-Type-Options: nosniff`. `[Done]`
- **Q119 — How do we verify AI inference performance under load?**
  **Best Practice:** Track p50/p95 inference latency and detections/min in Dashboards (`aiWidgets.tsx`) with synchronized crosshairs alongside PLC throughput. `[Done]`
- **Q120 — How should we demo Aggregate AI reliably during Thesis Defense without a live truck?**
  **Best Practice:** Seed the deterministic clip + camera + sim tags via `scripts/dev/seed_material_demo.py` and rehearse the full 60-second detection → decision → audit loop. `[Track B]`

---

## Domain 7: Local PC Hosting, Cloudflare Tunnel & Off-Site DR (`Q121–Q140`)

- **Q121 — Is hosting on a local PC + Cloudflare Tunnel viable for a first real factory deployment?**
  **Best Practice:** Yes — with `docker-compose.pc.yml` (memory limits, `restart: unless-stopped`, `cloudflared` tunnel, MQTT WSS `/mqtt`, and off-PC R2 backups), a 16 GB PC handles 1–3 plants reliably. `[Done]`
- **Q122 — Should you ever open router ports (`80`, `443`, `5432`, `5672`) on a local PC host?**
  **Best Practice:** Never. Expose zero inbound router ports; route all public HTTPS/WSS traffic outbound-only through `cloudflared`. `[Done]`
- **Q123 — How should the Cloudflare Tunnel token be stored on the PC?**
  **Best Practice:** File-mounted secret at `infra/secrets/cloudflare_tunnel_token` (`chmod 600`, gitignored) read inside `cloudflared` entrypoint — never in `.env` or `docker inspect`. `[Done]`
- **Q124 — What protects the PC stack if Windows Update forces a reboot at 03:00 AM?**
  **Best Practice:** Enable Docker Desktop auto-start on login, set `restart: unless-stopped` on all prod services, and pause auto-reboots during shift hours (or run Ubuntu Server/WSL2). `[Track A]`
- **Q125 — What happens if the PC's SSD dies tomorrow?**
  **Best Practice:** Point `backup` service's `BACKUP_S3_ENDPOINT` to **Cloudflare R2** (free 10 GB/mo, S3-compatible, zero egress) for automatic daily off-PC `pg_dump -Fc` backups. `[Track A]`
- **Q126 — How do we prevent Docker container logs from filling the PC's C:/E: drive?**
  **Best Practice:** Enforce `json-file` log driver with `max-size: "10m"`, `max-file: "3"` on every service in `docker-compose.yml` / `prod.yml` / `pc.yml`. `[Done]`
- **Q127 — How do we prevent one runaway container from OOM-freezing the Windows PC?**
  **Best Practice:** Set explicit `deploy.resources.limits.memory` per container in `docker-compose.pc.yml` (~3.8 GB total ceiling across core services). `[Done]`
- **Q128 — Should the PC still keep loopback `127.0.0.1:5173` accessible when Cloudflare Tunnel is running?**
  **Best Practice:** Yes (`docker-compose.pc.yml` binds `127.0.0.1:5173:80`) so an operator physically at the PC can still access the console even if internet drops. `[Done]`
- **Q129 — Should a UPS (Uninterruptible Power Supply) be used on the host PC at a plant?**
  **Best Practice:** Yes — a basic 1000VA UPS prevents unclean Postgres shutdowns during factory power dips; Postgres WAL handles recovery if power still drops. `[Track A]`
- **Q130 — Where should `infra/ca-private/ca.key` be kept in production?**
  **Best Practice:** Offline (encrypted USB/vault), never mounted into any running container. `[Done]`
- **Q131 — How do we verify Cloudflare Tunnel forwards real client IPs to `backend` rate limiters?**
  **Best Practice:** `web/nginx.conf` trusts private Docker subnet `X-Forwarded-For` (`set_real_ip_from 172.16.0.0/12`, `real_ip_recursive on`); verify `CF-Connecting-IP` if tightening further. `[Done]`
- **Q132 — What if `PUBLIC_URL` changes (e.g. moving from `demo.example.com` to `plant.example.com`)?**
  **Best Practice:** Update `PUBLIC_URL` in `.env` and re-run `up` — the one-shot `kc-sync` service automatically updates Keycloak `wds-web` redirect URIs idempotently. `[Done]`
- **Q133 — How do we deploy updates to the PC stack with minimal downtime?**
  **Best Practice:** `git pull` → `make backup` → `make preflight` → `docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.pc.yml up -d --build --wait`. `[Done]`
- **Q134 — How do we roll back if a release breaks production?**
  **Best Practice:** Follow `DEPLOY.md` §6: stop writers, `git checkout <prev-tag>`, restore pre-migration `pg_dump` if schema changed, verify with `make verify-audit`. `[Done]`
- **Q135 — Should `edge-bridge` demo simulator run in production?**
  **Best Practice:** No — `docker-compose.prod.yml` gates `edge-bridge` behind `profiles: ["demo"]` so production never injects fake demo telemetry. `[Done]`
- **Q136 — Should Keycloak run in `start-dev` (H2 embedded DB) on the PC production stack?**
  **Best Practice:** Never. `docker-compose.prod.yml` runs Keycloak in `start` production mode backed by Postgres (`keycloak` DB) so users survive container recreates. `[Done]`
- **Q137 — How do we check overall stack readiness in 1 command before opening to users?**
  **Best Practice:** Run `APP_ENV=prod make secrets-check` + `scripts/ops/deploy-preflight.sh` + check `/api/health` (`200 ok`) and `/readyz` (`200 ready`). `[Done]`
- **Q138 — What is the exact trigger to migrate from Local PC to a Dedicated VPS / Cloud?**
  **Best Practice:** Migrate to a Linux VPS (or AWS ECS + RDS + Managed RabbitMQ) once hosting `> 3–5` customer plants, requiring `99.9%` SLA, or needing multi-region HA. `[Scale]`
- **Q139 — How do we keep `.env` and `infra/secrets/` from ever leaking into git?**
  **Best Practice:** Both are in `.gitignore`, checked by `secret_scan.py`, and preflight verifies permissions and non-default values. `[Done]`
- **Q140 — Can `docker-compose.pc.yml` be validated offline without starting containers?**
  **Best Practice:** Yes — `test_pc_tunnel_mqtt_wss.py` runs `docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.pc.yml config -q` in CI. `[Done]`

---

## Domain 8: Modern SCADA UX/UI, ISA-101, ISA-18.2 & Thai-First (`Q141–Q160`)

- **Q141 — Why should normal plant operation look calm and grey instead of bright green?**
  **Best Practice:** ISA-101 High-Performance HMI: colour means *abnormal*. When everything normal is calm neutral grey, an operator spots a red/amber alarm across the room in < 1 second. `[Done]`
- **Q142 — Should status ever be communicated by colour alone?**
  **Best Practice:** Never (WCAG 2.1 AA + colour-blind operators). Always pair **colour + shape/icon + text**. `[Done]`
- **Q143 — What if a sensor disconnects on a `BulletBar` or `Mimic` widget?**
  **Best Practice:** Show `— STALE` / `QualityMark stale` and halt belt/bin animations (`staleOf()`) — never plot `0` or keep animating stale data. `[Done]`
- **Q144 — Should clicking `15m / 1h / 4h / 24h` on a shared Dashboard overwrite the org's saved board?**
  **Best Practice:** Never. Keep view-mode range switching ephemeral in local `viewRange` state; persist `update({ range })` only when explicitly in `Edit` mode. `[Done]`
- **Q145 — Should a `viewer` role be able to click "Use template" and spawn unsyncable boards?**
  **Best Practice:** No — gate `applyTemplate` and `?new=1` behind `canWrite` (`DashboardsPage.tsx`). `[Done]`
- **Q146 — How do we give dashboards a true Grafana/Datadog investigation feel?**
  **Best Practice:** Enable synchronized crosshairs (`syncKey="dashboard-charts"`) across all `TimeChart` and AI latency/throughput widgets so hovering one chart aligns the timestamp hairline across every panel. `[Done]`
- **Q147 — What should happen to the 9 non-SCADA Datadog IT-APM pages (`traces`, `synthetics`, `sessions`, etc.)?**
  **Best Practice:** Gate them by role via `navForRole`: hidden from `operator`/`viewer` (pure Modern SCADA), visible to `admin`/`owner` (full IT-APM depth). `[Done]`
- **Q148 — Which font stack works best for Thai + English + industrial numbers without breaking CSP?**
  **Best Practice:** Self-hosted Google fonts via `@fontsource/*`: `Roboto` (Latin) + `Noto Sans Thai` (Thai, `line-height: 1.55`) + `Roboto Mono` (tabular numerals). `[Done]`
- **Q149 — Why must `uppercase` and wide `letter-spacing` never be applied to Thai-localizable labels?**
  **Best Practice:** Thai has no uppercase and wide letter-spacing breaks tone marks/vowels; enforced across Dashboards and Line Control. `[Done]`
- **Q150 — How do we ensure every UI string has 100% English & Thai parity?**
  **Best Practice:** Gate CI on `node scripts/checks/check-i18n.mjs` (`3,458 keys across 80 bundles`, 0 missing/orphan keys). `[Done]`
- **Q151 — How do we prevent dark-mode contrast regressions from hardcoded hex colors?**
  **Best Practice:** Use semantic CSS tokens (`dd-theme.css` + `theme/tokens.css`) and enforce `node scripts/checks/check-hex.mjs` (dashboards & line now have 0 raw hexes). `[Done]`
- **Q152 — How big should touch targets be for operators using tablets/phones on the plant floor?**
  **Best Practice:** Minimum `44×44 px` (`max-md:h-11` / `min-h-11`) on mobile drawer close, alarm banners, checkboxes, tabs, and inspector links. `[Done]`
- **Q153 — How should WebSocket disconnects appear to the operator?**
  **Best Practice:** Immediate `LinkStrip` banner with a one-click `Retry` (`reconnectWS()`) button and automatic snapshot resync on reconnect (ADR-0003). `[Done]`
- **Q154 — How should an operator acknowledge 15 alarms during an alarm flood?**
  **Best Practice:** Sticky bulk bar with one-click `Select unacked (N)` + prominent primary `Acknowledge N` button (`AlarmsPage.tsx`), plus ISA-18.2 alarm-flood KPIs. `[Done]`
- **Q155 — How should keyboard-only power users navigate tabs and jump to pages?**
  **Best Practice:** `Ctrl+K` Command Palette + roving `tabIndex` (`tabNext` arrow keys) + `role="tabpanel"`/`aria-controls` + visible `:focus-visible` outlines. `[Done]`
- **Q156 — What should happen when a user visits an unknown URL?**
  **Best Practice:** Render an honest `404 Not Found` screen with the wrapped path and recovery buttons (Overview / Plant Twin / `Ctrl+K`) instead of a silent redirect. `[Done]`
- **Q157 — How should engineers find one tag out of 42+ tags inside `WidgetEditor`?**
  **Best Practice:** Compact instant search input filtering by tag name, unit, and Thai signal label. `[Done]`
- **Q158 — Should `web/src/features/` (60 dirs) be reorganized into 7 domain folders right before launch?**
  **Best Practice:** No — keep existing import paths stable before Go-Live and follow the 7-domain target map in `docs/architecture-enterprise.md` only during a dedicated refactor sprint. `[Done]`
- **Q159 — How should the 3D Plant Twin stay smooth on modest control-room laptops?**
  **Best Practice:** Drive 3D material/transform updates imperatively from live tag store without triggering full React re-renders per 1s tick, and honour `prefers-reduced-motion`. `[Done]`
- **Q160 — What is our single flagship UX story for the first 60 seconds after login?**
  **Best Practice:** Live 3D Plant Twin (`.glb` mapped to real PLC tags) → live Edge Vision AI detection → guarded PLC command with MFA/reason → tamper-evident SHA-256 audit entry. `[Track B]`

---

## Domain 9: Real PLC Integration, Simulators & ERP Pipelines (`Q161–Q180`)

- **Q161 — How do we test real Modbus TCP without buying a physical PLC?**
  **Best Practice:** Run **OpenPLC Runtime** (free IEC 61131-3 SoftPLC, port `502`) with Ladder/ST logic and connect `edge-bridge` Modbus TCP adapter (`docs/plc-sim-setup.md`). `[Track A]`
- **Q162 — How do we test real OPC-UA node browsing and subscriptions?**
  **Best Practice:** Run **Prosys OPC UA Simulation Server** (`opc.tcp://<host>:53530`) or **CODESYS Control Win** and browse live nodes from Console `Data Sources`. `[Track A]`
- **Q163 — How do we visually demonstrate a moving 3D conveyor/sorting line with real Modbus I/O?**
  **Best Practice:** Run **Factory I/O** in Modbus TCP Server mode connected to `edge-bridge` alongside our WebGL 3D twin. `[Track B]`
- **Q164 — How should Siemens S7-1200/1500 PLCs be connected?**
  **Best Practice:** Use `edge-bridge`'s S7 adapter (`test_s7_adapter.py`) with PUT/GET enabled on non-optimized DBs and read-only polling by default until command tags are explicitly allowlisted. `[Done]`
- **Q165 — How should raw PLC integers (e.g. `894` = `89.4 °C`) be converted to engineering units?**
  **Best Practice:** Apply scale/offset and derived-tag formulas (`production/derived.py`) so every calculated tag inherits alarms, history, trends, and live WS updates identically to device tags. `[Done]`
- **Q166 — Should derived-tag formulas allow arbitrary Python `eval()`?**
  **Best Practice:** Never. Parse and evaluate strictly with our safe AST-bounded formula engine (`tests/contract/test_formula.py`). `[Done]`
- **Q167 — How should OEE (Availability × Performance × Quality) handle unclassified machine stops?**
  **Best Practice:** Automatically detect stops in `downtime_sweep`, surface unclassified stops in `My Work` and `Production → Stops`, and require operator reason classification before shift handover. `[Done]`
- **Q168 — How do we prevent ERP/Odoo integration from sending duplicate shift production totals?**
  **Best Practice:** Use deterministic `uuid5(org_id, event_type:natural_key:version)` idempotency keys with `UNIQUE (org_id, connection_id, idempotency_key)` in the integration outbox. `[Done]`
- **Q169 — Should demo/simulated sites ever push data into a customer's real Odoo/ERP?**
  **Best Practice:** Never. Check `data_origin == 'production'` before enqueueing any ERP outbox event. `[Done]`
- **Q170 — How should outbound ERP/webhook calls authenticate to customer servers?**
  **Best Practice:** Sign every payload with per-connection HMAC-SHA256 (`X-WDS-Signature`), retry with backoff, and dead-letter after `max_attempts` (`test_f18_webhook_hmac.py`). `[Done]`
- **Q171 — What if a customer only wants daily CSV export for Odoo instead of live webhooks?**
  **Best Practice:** Support scheduled/on-demand Odoo-compatible CSV export (`test_f19_odoo_csv.py`) with org-isolated export storage (`test_f13_export_isolation.py`). `[Done]`
- **Q172 — How should PLC tag registries stay in sync between `edge-bridge` and `backend`?**
  **Best Practice:** `edge-bridge/tags.yaml` seeds defaults; in production, DB `tags` is the source of truth and `CfgPublisher` pushes versioned `cfg` updates over MQTT on `NOTIFY wds_cfg`. `[Done]`
- **Q173 — What if an engineer misconfigures a PLC IP address in Data Sources?**
  **Best Practice:** Provide an inline **Test PLC (`test_source`)** button that dispatches an edge op over MQTT and returns exact connection/register diagnostics without saving broken config. `[Done]`
- **Q174 — Should `edge-bridge` block its main telemetry loop while running a slow OPC-UA browse?**
  **Best Practice:** No — bound `sample_max` (`1..50`) and timeouts on `ops.py` so browse/test ops never stall the 1s poll loop. `[Done]`
- **Q175 — How should shift handovers preserve accountability between outgoing and incoming supervisors?**
  **Best Practice:** Capture open alarms, unclassified stops, AI arming state, and signed handover notes linked to the shift record (`production/handovers.py`). `[Done]`
- **Q176 — How should multi-site enterprises compare OEE across Plant 1 and Plant 2?**
  **Best Practice:** Scope queries by `org_id` + `site_id` under ISA-95 hierarchy with per-site rollups (`1m` / `1h`) so cross-site dashboards stay fast. `[Done]`
- **Q177 — What if a factory wants BACnet or Sparkplug B in the future?**
  **Best Practice:** Add new adapters under `edge-bridge/edge_bridge/adapters/` implementing the same adapter interface — zero backend/UI rewrite required. `[Scale]`
- **Q178 — How should API keys be scoped for third-party BI tools (PowerBI / Grafana)?**
  **Best Practice:** Default API keys to read-only (`allow_control=false`), org-scoped, revocable, and hashed at rest (`test_f18_apikey_scope.py`). `[Done]`
- **Q179 — What if an operator needs offline notification when a critical alarm fires at night?**
  **Best Practice:** Dispatch via RabbitMQ `jobs.notify` quorum queue to configured channels (`email`, `LINE`, `Teams`, `Slack`, `Web Push RFC 8291/8292`) with escalation sweeps if unacked. `[Done]`
- **Q180 — How do we prevent alert fatigue on notification channels?**
  **Best Practice:** Support alarm shelving with automatic expiry (`shelve_sweep`), deadbands on numeric rules, and ISA-18.2 alarm-quality analytics (`alarms/quality`). `[Done]`

---

## Domain 10: Testing, CI/CD, Observability & Thesis Defense (`Q181–Q200`)

- **Q181 — What test pyramid guarantees enterprise reliability without slow feedback loops?**
  **Best Practice:** Fast `tests/contract/` (~1,400 unit/contract tests in seconds) + `web` `bun test` (374 tests in <1s) on every edit; live `tests/tenancy/`, `tests/integration/`, `tests/security/`, and Playwright `tests/e2e/` in CI/staging. `[Done]`
- **Q182 — How do we prevent bash script syntax errors from breaking production deploys?**
  **Best Practice:** Run `bash -n scripts/ops/*.sh infra/gen-secrets.sh` in `.github/workflows/ci.yml` on every push. `[Done]`
- **Q183 — How do we catch accidental `docker-compose*.yml` syntax or secret-mount mistakes before deploy?**
  **Best Practice:** Validate all 4 compose combinations (`base`, `prod`, `split`, `pc`) via `docker compose config -q` in `test_infra_rabbit.py`, `test_deploy_readiness.py`, and `test_pc_tunnel_mqtt_wss.py`. `[Done]`
- **Q184 — How do we detect silent regressions in Prometheus `/metrics` or `/readyz`?**
  **Best Practice:** Keep `tests/contract/test_observability.py` pinned in CI verifying metric names, request-ID headers, and DB/migration head checks. `[Done]`
- **Q185 — What 5 metrics should trigger immediate operator/ops alerts in production?**
  **Best Practice:** (1) `wds_mqtt_ingest_dropped_total > 0`, (2) RabbitMQ `wds.dlq > 0`, (3) Postgres pool saturation `> 80%`, (4) `/readyz != 200`, (5) any active edge `stale > 60s`. `[Track A]`
- **Q186 — Why did we delete 40+ old `.md` / `SDLC/` files instead of keeping every historical draft?**
  **Best Practice:** Single Source of Truth prevents engineers and AI agents from following contradictory October plans; git history preserves every deleted file permanently. `[Done]`
- **Q187 — Which documents remain authoritative for onboarding a new engineer or thesis examiner?**
  **Best Practice:** `README.md`, `PRODUCT.md`, `DEPLOY.md`, `CONTRACT.v2.md`, `docs/MASTER-PLAN.md`, `docs/architecture-enterprise.md`, `docs/db-operations.md`, `docs/PRE-DEPLOY-CHECKLIST.md`, `docs/plc-sim-setup.md`, and `docs/adr/0001–0004`. `[Done]`
- **Q188 — How do we defend "Why Postgres native partitions instead of TimescaleDB" to thesis examiners?**
  **Best Practice:** Cite `docs/adr/0002-historian-partitioning.md`: zero extension lock-in, full RLS compatibility, instant monthly partition drops, and verified `tests/tenancy/test_historian_perf.py`. `[Done]`
- **Q189 — How do we defend "Why RabbitMQ + Mosquitto instead of replacing MQTT with RabbitMQ" to examiners?**
  **Best Practice:** Cite `docs/adr/0004-rabbitmq-and-process-split.md`: Mosquitto handles OT-native MQTT TLS + dynamic-security per-edge ACLs + LWT, while RabbitMQ handles backend Quorum queues, DLX, and cross-replica WS fan-out. `[Done]`
- **Q190 — How do we defend "Why Local PC + Cloudflare Tunnel instead of expensive cloud VMs" for SME factories?**
  **Best Practice:** Zero monthly cloud VM bill for an SME plant, zero exposed inbound router ports (Zero Trust outbound tunnel), MQTT-over-WSS traversal, and free-tier Cloudflare R2 off-site backups. `[Done]`
- **Q191 — How do we prove multi-tenant isolation during a live thesis defense?**
  **Best Practice:** Run `tests/tenancy/test_rls.py` + `tests/security/test_bola.py` live and show `test_db_readiness.py` confirming 92/92 FORCE-RLS tables. `[Track B]`
- **Q192 — How do we prove zero-regression UI quality before presenting?**
  **Best Practice:** Run `bun run build`, `bun run lint` (`0` errors), `bun test`, `check-i18n.mjs`, `check-hex.mjs`, and `impeccable detect --json` (`[]`). `[Done]`
- **Q193 — What if Wi-Fi fails in the thesis defense room?**
  **Best Practice:** Because all fonts, icons, 3D `.glb` models, Keycloak, Postgres, Mosquitto, and RabbitMQ run locally on `127.0.0.1:5173`, the entire demo works **100% offline** with zero internet dependency! `[Done]`
- **Q194 — Should `tests/e2e/uat.mjs` and Playwright visual checks be run before the defense?**
  **Best Practice:** Yes — run full Playwright E2E at `1440px` and `390px` (EN + TH + Dark Mode) after booting the live stack (`Track B1`). `[Track B]`
- **Q195 — How do we keep `web/src/` clean of dead code and unused dependencies over time?**
  **Best Practice:** Enforce Ponytail discipline (`GEMINI.md`) and periodic `oxlint` + bundle check (`bun run build`) before each milestone merge. `[Done]`
- **Q196 — Should FigCraft design files (`design/`) be committed into the production git repo?**
  **Best Practice:** No — `design/` is 170+ MB of binary/export assets and is cleanly gitignored (`.gitignore`) so repo clones and CI stay fast. `[Done]`
- **Q197 — How do we handle urgent hotfixes in production without breaking `ui-v4`?**
  **Best Practice:** Branch off the deployed tag, write a failing regression test first, apply the smallest root-cause fix (`ponytail`), run `secret_scan` + `pytest`, and deploy via `DEPLOY.md`. `[Done]`
- **Q198 — How do we verify the audit hash chain is unbroken before handing over a plant?**
  **Best Practice:** Run `make verify-audit` after every restore drill and before production sign-off. `[Track A]`
- **Q199 — What is the minimum viable go-live checklist before giving a real factory URL to users?**
  **Best Practice:** Every `[ ]` item in `docs/PRE-DEPLOY-CHECKLIST.md` and `docs/MASTER-PLAN.md` Track A1–A3 passes with zero `NO-GO` blockers. `[Track A]`
- **Q200 — What makes Vissointan genuinely future-proof beyond a thesis project?**
  **Best Practice:** Open OT protocols (`Modbus`/`OPC-UA`/`S7`), real enterprise tenancy (`Postgres 16 RLS`), horizontally scalable 3-process + `RabbitMQ` backbone, `IEC 62443` command safety, `3D GLB Twin` + `Audited Edge Vision AI`, and zero-port `Cloudflare` deployment accessible to SME factories. `[Done]`
