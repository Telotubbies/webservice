# Pre-Deploy Checklist & System Map

Single authoritative go/no-go checklist before deploying WDS (`ui-v4`) to users.
See [DEPLOY.md](../DEPLOY.md), [architecture-enterprise.md](architecture-enterprise.md), and [db-operations.md](db-operations.md) for procedures.

## 1. System Map (Production Overlay)

| Service | Process / Image | Prod Exposure | Role |
| --- | --- | --- | --- |
| `web` | `web/` (nginx + React SPA) | Internal `:80` (behind HTTPS proxy) | Serves UI; proxies `/api`, `/ws`, `/realms/wds/` |
| `backend` | `WDS_PROCESS_ROLE=api` (N replicas) | Internal `:8000` | REST/WS API, OIDC verify, WS fan-out |
| `backend-worker` | `WDS_PROCESS_ROLE=worker` (N replicas) | Internal | MQTT ingest, dynsec reconciler, RabbitMQ job consumers |
| `backend-scheduler` | `WDS_PROCESS_ROLE=scheduler` (1 replica) | Internal | Rollups, partitions, retention, sweeps, insights |
| `postgres` | `postgres:16-alpine` | Internal `:5432` | System of record, RLS (`wds_app`/`wds_system`/`wds_owner`) |
| `mosquitto` | `eclipse-mosquitto:2` | Public TCP `:8883` (TLS) | OT gateway MQTT broker with dynsec per-device ACLs |
| `rabbitmq` | `rabbitmq:4.0.7-management-alpine` | Internal `:5672` (`:15672` closed) | Quorum queues (`jobs.*`, `telemetry.ingest`, `wds.dlq`), WS fan-out |
| `keycloak` | `quay.io/keycloak/keycloak:26.4` | Internal `:8080` | OIDC IdP (`start` on Postgres, realm `wds`, PKCE `wds-web`) |
| `migrate` / `kc-sync` | One-shot jobs (`backend/`) | None | Alembic `upgrade head`; `wds-web` redirect & IdP sync |
| `backup` | `infra/backup` | None | Periodic `pg_dump -Fc` to S3 (`BACKUP_INTERVAL_S`, 30d retention) |

> `edge-bridge` is gated behind `--profile demo` in `docker-compose.prod.yml` and must stay off for customer deployments.

## 2. Secrets & Prod Fail-Fast Gate

- [ ] Copy `.env.prod.example` to `.env` and fill `PUBLIC_URL`, `SECRETS_DIR`, `CERTS_DIR`, and `BACKUP_S3_*` (zero inline secrets).
- [ ] Generate non-dev secrets outside the git checkout: `PROD=1 SECRETS_DIR=../files/secrets ./infra/gen-secrets.sh`.
- [ ] Verify all required `/run/secrets/*` files exist and contain no dev defaults (`wds-dev-pass`, `app-dev-pass`, `system-dev-pass`, `admin-dev-pass`, `kc-demo-pass`, etc.):
  ```bash
  APP_ENV=prod SECRETS_DIR=../files/secrets make secrets-check
  ```
- [ ] Confirm `APP_ENV=prod` is active: `backend/app/core/config.py` fails fast at import if OIDC, `ALLOWED_ORIGINS`/`CORS_ORIGIN`, DB/MQTT/Keycloak secrets, `DATA_SOURCE_KEY_FILE`, or `RABBITMQ_URL`/`RABBITMQ_PASSWORD_FILE` are missing, unreadable, or dev-default.
- [ ] Run static hygiene checks: `python scripts/security/secret_scan.py` and `python scripts/security/check_pins.py`.

## 3. TLS, DNS & OIDC Hardening

- [ ] DNS configured: `console.<domain>` -> HTTPS proxy (`web:80`); `mqtt.<domain>` -> host TCP `8883`.
- [ ] Generate broker TLS certs with SAN matching public MQTT host:
  `MQTT_PUBLIC_HOST=mqtt.<domain> CERTS_DIR=../files/certs ./infra/gen-certs.sh`
- [ ] Verify `ca.key` is stored offline outside `CERTS_DIR` (`scripts/ops/deploy-preflight.sh` checks this).
- [ ] Confirm `PUBLIC_URL` uses `https://` (`KC_HOSTNAME`, `OIDC_ISSUER`, `CORS_ORIGIN`, `ALLOWED_ORIGINS` derive from it).
- [ ] Disable `directAccessGrantsEnabled` on Keycloak client `wds-web` in the production realm.

## 4. Database Migrations & RabbitMQ

- [ ] Verify single Alembic head matches repo expectation (`make preflight`).
- [ ] Take a pre-migration dump and apply migrations: `make migrate` (runs `pg_dump -Fc` then `alembic upgrade head`).
- [ ] Confirm RabbitMQ uses `RABBITMQ_URL=amqp://<user>@rabbitmq:5672/` with `RABBITMQ_PASSWORD_FILE=/run/secrets/rabbitmq_pw` and management port `15672` is not published.
- [ ] Confirm `backend-scheduler` runs with `replicas: 1` (singleton).

## 5. Backup & Restore Verification

- [ ] Configure S3 bucket for `backup` service (`BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `backup_s3_key_id`, `backup_s3_secret`).
- [ ] Take a baseline dump and prove it restores cleanly into a scratch DB:
  ```bash
  make backup
  make restore-drill DUMP=backups/wds-<ts>.dump
  ```
- [ ] Confirm rollback procedure is understood: redeploy previous revision + `RESTORE_CONFIRM=1 make restore DUMP=<pre-migrate.dump>` + `make verify-audit`.

## 6. Preflight & Post-Deploy Smoke Tests

- [ ] Run read-only preflight (must print `RESULT: PASS`):
  ```bash
  SECRETS_DIR=../files/secrets CERTS_DIR=../files/certs make preflight
  ```
- [ ] Deploy production stack:
  ```bash
  docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait
  ```
- [ ] Verify health, container status, and audit hash chain:
  ```bash
  curl -fsS https://console.<domain>/api/health
  docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
  make verify-audit
  ```
- [ ] Manual E2E smoke: open `https://console.<domain>` -> sign in via OIDC -> create org/site -> enroll a gateway over MQTT `8883/TLS` -> verify live telemetry, WebSocket updates, and alarm/command round-trip -> verify `/docs` and `/metrics` are not publicly exposed.

## 7. Go / No-Go Gate

**GO** only when every item below is true; **any single failure is NO-GO**:

| Gate | Pass Criterion |
| --- | --- |
| Preflight & Secrets | `make preflight`, `APP_ENV=prod make secrets-check`, and `secret_scan.py` exit `0` |
| TLS & Auth | HTTPS active, `ca.key` absent from `CERTS_DIR`, OIDC login works, dev tokens rejected |
| Data & Recovery | `migrate` exited `0`, `make verify-audit` exits `0`, `make restore-drill` succeeded |
| Runtime Health | `web`, `backend`, `backend-worker`, `backend-scheduler`, `postgres`, `mosquitto`, `rabbitmq`, `keycloak`, `backup` healthy; `kc-sync` exited `0` |
| Smoke Test | Live gateway telemetry + WS updates verified on `https://console.<domain>` |
