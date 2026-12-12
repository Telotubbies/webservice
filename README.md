# webservice — industrial dashboard

Edge → MQTT (TLS + dynsec) → FastAPI (3-process split) + RabbitMQ → React pipeline for a simulated sorting line (Factory I/O-style). Edge gateways publish UNS-shaped telemetry on `v2/{org}/{site}/{edge}/…` topics; the backend persists it in Postgres (with RLS), fans out live WebSocket updates and background jobs via RabbitMQ quorum queues, serves REST/WS behind Keycloak OIDC, and runs the alarm, insight, and command-lifecycle engines behind a Datadog/Grafana-grade ops console.

```
edge-bridge ──MQTT 8883/TLS──> mosquitto ──> backend-worker ──> postgres (RLS)
    (sim/modbus,     (dynsec per-identity        │    ▲              │
     QoS1, heartbeat) ACLs)                      ▼    │              ▼
 <──cmd / cmd-resp───────────────┘           rabbitmq (quorum)  backend (api) ──REST/WS──> web (nginx)
                                                 │                   │                    (React, uPlot)
        backend-scheduler (singleton) ───────────┴──> postgres       └── Keycloak (OIDC realm `wds`)
```

In dev (`docker-compose.yml`), `backend` defaults to `WDS_PROCESS_ROLE=all` (opt-in `--profile split` adds `backend-worker` and `backend-scheduler`). In production (`docker-compose.prod.yml`), the backend runs split across `api`, `worker`, and singleton `scheduler`.

| Service | Build / Image | Dev host port | Prod exposure | Role |
| --- | --- | --- | --- | --- |
| `postgres` | `postgres:16-alpine` | — (`5433` in test) | Internal | System of record — RLS tenancy (`wds_app`/`wds_system`/`wds_owner`) |
| `mosquitto` | `eclipse-mosquitto:2` | `127.0.0.1:8883` | Public `8883` (TLS) | OT MQTT broker — TLS only, dynamic-security per-identity ACLs |
| `rabbitmq` | `rabbitmq:4.0.7-management-alpine` | `127.0.0.1:15672` (UI) | Internal `5672` only | Enterprise broker — `wds.events` WS fan-out, `wds.jobs` quorum queues, `wds.dlq` |
| `keycloak` | `quay.io/keycloak/keycloak:26.4` | `127.0.0.1:8080` | Internal | OIDC IdP — realm `wds`, public PKCE `wds-web`, `wds-api` audience |
| `backend` | `backend/` (`api` / `all`) | `127.0.0.1:8000` | Internal | FastAPI REST + `/ws`, OIDC verify, WS fan-out consumer |
| `backend-worker` | `backend/` (`worker`) | — | Internal | MQTT ingest, dynsec reconciler, RabbitMQ job consumers |
| `backend-scheduler` | `backend/` (`scheduler`) | — | Internal (1 replica) | Rollups, monthly partitions, retention/alarm/export sweeps, insights |
| `edge-bridge` | `edge-bridge/` | — | `--profile demo` only | OT adapter (sim, modbus-ready) → telemetry + command handler |
| `web` | `web/` | `127.0.0.1:5173` | Internal `:80` (proxy) | React SPA behind nginx (proxies `/api`, `/ws`, `/realms/wds/`) |
| `backup` | `infra/backup` | — | Prod overlay | Scheduled `pg_dump -Fc` to S3 with retention |
| `model-server` | `model-server/` | — | Internal | ONNX Runtime inference for vision models |
| `model-converter` | `model-converter/` | — | Internal | Converts uploaded `.pt` checkpoints to ONNX (pickle-scanned first) |

## Status

The code-side gates pass on `chore/deploy-readiness` (2026-12-13). The first production deploy has not run yet: treat it as a rehearsal and follow [DEPLOY.md](DEPLOY.md).

| Gate | Result |
| --- | --- |
| Contract / unit (`make test-contract`) | 1478 passed |
| Tenancy / RLS as runtime roles (`make test-db`) | 87 passed, fresh database built from migrations |
| Web (`bun test`, `bun run build`, i18n, raw-hex) | 378 passed, build OK, EN/TH parity OK |
| Security (`make test-security`, `pip-audit`, `bun audit`) | 0 findings |
| Migrations | single head `0009` |
| Backup / restore drill | dump restored into a throwaway DB at `0009` |
| Entry bundle | 251 KB gzip (600 KB budget) |

Still open (needs the production host): real secrets and certs, Cloudflare Tunnel and DNS, R2 backups, `make preflight` = `RESULT: PASS`, a real PLC run, Prometheus alerts, and visual QA. See [docs/PRE-DEPLOY-CHECKLIST.md](docs/PRE-DEPLOY-CHECKLIST.md).

## Documentation

- [DEPLOY.md](DEPLOY.md) — Production deployment, upgrade, backup/restore, and rollback guide
- [docs/PRE-DEPLOY-CHECKLIST.md](docs/PRE-DEPLOY-CHECKLIST.md) — Executive pre-deploy checklist, system map, and go/no-go gate
- [docs/architecture-enterprise.md](docs/architecture-enterprise.md) — 3-process backend split, RabbitMQ topology, Postgres RLS/outbox, secret handling
- [docs/db-operations.md](docs/db-operations.md) — Database schema, migrations, RLS roles, and backup/restore runbook
- [CONTRACT.v2.md](CONTRACT.v2.md) — Multi-tenant API, topic, and OIDC contract ([CONTRACT.md](CONTRACT.md) for v1)
- [docs/adr/](docs/adr/) — Architecture decision records (layout and migrations, historian partitions, live reconnect, RabbitMQ split)

## Quickstart (Local Dev)

```bash
cp .env.example .env       # optional — defaults work out of the box
make secrets certs         # first run only: infra/secrets + dev TLS certs (gitignored)
make up                    # docker compose up -d --build --wait
make seed-dev              # dev only: realm test users + demo org memberships
open http://localhost:5173
```

The UI opens on a **sign-in wall** — anonymous access is disabled. Sign in via Keycloak with `admin@demo`, `operator@demo`, or `viewer@demo` (password `KC_DEMO_PASSWORD`, dev default `kc-demo-pass`). Under `APP_ENV=dev` only, dev tokens (`demo-operator` / `demo-viewer`) are also accepted; they are disabled under any other `APP_ENV`.

**Concrete plant demo.** Set `SEED_PROFILE=concrete` on `backend` (a local `docker-compose.override.yml` is the usual place) to seed only the batching plant and a single `demo` / `demo` login. Then load the aggregate-AI demo data with `python scripts/dev/seed_material_demo.py`. The integration suites expect the default `contract` profile, which `make up-test` uses.

## Testing

| Command | Needs | Covers |
| --- | --- | --- |
| `make test-contract` | nothing | unit + contract tests, migration and RLS text checks |
| `make up-test` then `make test-db` | test stack | tenant isolation and RLS as `wds_app` / `wds_system` |
| `make test-integration` | test stack | REST, WS, MQTT TLS, commands, alarms, enrollment (~20 min) |
| `make test-security` | nothing | secret scan + pin check (the stack-backed sweep is `cd tests && pytest security`) |
| `make test-perf` | test stack | history p95, WS fan-out, insight eval, bundle size, LCP |
| `make e2e-smoke` / `make uat` | Playwright + Edge | browser smoke and UAT |
| `make coverage` | nothing | per-package coverage (`COVERAGE_CHECK=1` enforces floors) |

## Commands & Ops

Run `make` with no arguments to list all targets: `up`, `up-test`, `down`, `ps`, `logs`, `build`, `clean`, `secrets`, `secrets-check`, `certs`, `seed-dev`, `preflight`, `test-contract`, `test-db`, `test-integration`, `test-security`, `secret-scan`, `check-pins`, `uat`, `web-build`, `migrate`, `verify-audit`, `backup`, `restore`, `restore-drill`, `psql`, `migrate-sqlite`.

Operational scripts live in `scripts/ops/`:

- `scripts/ops/deploy-preflight.sh` (`make preflight`) — read-only pre-deploy PASS/FAIL check (secrets, dev-defaults, certs, `ca.key`, compose config, Alembic head, disk, backup age)
- `scripts/ops/restore-drill.sh` (`make restore-drill DUMP=...`) — restores a dump into a throwaway DB, verifies row counts, and drops it
- `scripts/ops/restore-org.sh` — single-organisation restore helper
- `scripts/ops/psql.sh` (`make psql`) — interactive Postgres shell into the compose DB
- `scripts/ops/migrate_sqlite_to_pg.py` (`make migrate-sqlite SQLITE=<app.db> [DRY=1]`) — idempotent v1 SQLite → Postgres import

## Production Posture

`APP_ENV` defaults to `dev` for local DX; any production deploy **must** set `APP_ENV=prod`. At import time, `backend/app/core/config.py` fails fast if any required OIDC, CORS/`ALLOWED_ORIGINS`, DB, MQTT, Keycloak, `DATA_SOURCE_KEY_FILE`, or RabbitMQ (`RABBITMQ_URL`/`RABBITMQ_PASSWORD_FILE`) setting is missing, unreadable, wildcarded, or still holds a dev-default password (such as `wds-dev-pass` or `app-dev-pass`).

All credentials are file-mounted at `/run/secrets/*` so `docker inspect` never exposes values. Before deploying, run `APP_ENV=prod make secrets-check` and `make preflight`, and disable `directAccessGrantsEnabled` on Keycloak client `wds-web` (see [docs/PRE-DEPLOY-CHECKLIST.md](docs/PRE-DEPLOY-CHECKLIST.md)).

## Layout

```
DEPLOY.md                production deploy, upgrade, backup/restore, rollback
docker-compose.yml       base dev stack (+ .prod.yml, .test.yml, .garage.yml)
backend/                 FastAPI service — app/ (api/worker/scheduler), migrations/, alarm_rules.yaml
edge-bridge/             OT adapter — edge_bridge/, tags.yaml (canonical tag registry)
web/                     React+Vite SPA — bun.lock is the canonical lockfile
infra/                   mosquitto conf + dynsec policy, TLS certs, keycloak realm, postgres init, backup
model-server/            ONNX Runtime inference service
model-converter/         .pt -> ONNX conversion worker
scripts/ops/             deploy-preflight, restore-drill, restore-org, edge-enroll, psql, sqlite migration
scripts/security/        secret_scan.py, check_pins.py, audit.sh
scripts/checks/          CI checks: check-i18n.mjs, check-hex.mjs (+ allowlist), coverage.sh
scripts/dev/             dev helpers: seed_material_demo.py, mock_inference.py, garage-dev-init.sh
docs/                    PRE-DEPLOY-CHECKLIST.md, architecture-enterprise.md, db-operations.md, ADRs
tests/                   contract + tenancy/DB + integration + security + e2e browser UAT
```

## Config

`edge-bridge/tags.yaml` is the single source of truth for the tag registry (mounted read-only into the backend). Alarm rules live in `backend/alarm_rules.yaml` with DB-administered overrides under `/api/v1/orgs/{org}/sites/{site}/alarm-rules`. Give hi/lo rules on noisy analog values a `deadband` (the rule clears at threshold ∓ deadband) so an alarm at the limit does not chatter.

Plan caps come from the `plans` table. `organizations.plan_limits` holds per-org overrides only and defaults to `{}`; any key set there replaces the plan's value.
