# Deploying WDS (production)

Written from the compose files and scripts in this repo. The prod overlay
parses (`docker compose ... config` exits 0); a full deploy on a real host has
not been run yet, so treat the first one as a rehearsal.

## 1. Architecture and prerequisites

Production (`docker-compose.prod.yml`) runs a 3-process backend split backed by
Postgres, Keycloak, Mosquitto (MQTT/TLS for edge gateways), and RabbitMQ
(enterprise async messaging: Quorum queues, DLX, WebSocket fan-out):

- `backend` (`WDS_PROCESS_ROLE=api`) — HTTP API and WebSockets (behind `web` nginx).
- `backend-worker` (`WDS_PROCESS_ROLE=worker`) — MQTT ingest, dynsec reconciler, async job consumers.
- `backend-scheduler` (`WDS_PROCESS_ROLE=scheduler`, `replicas: 1`) — rollups, sweeps, retention, syncs.
- `rabbitmq` — internal AMQP only (`5672`); management UI port is never published in prod.
- `web` — nginx serving the SPA and proxying `/api/`, `/ws`, and `/realms/wds/`; blocks `/metrics`, `/readyz`, `/healthz`, `/docs`, `/redoc`, `/openapi.json`.
- `backup` — periodic `pg_dump -Fc` to S3.
- One-shots on deploy: `migrate` (Alembic as `wds_owner`) and `kc-sync` (Keycloak client + IdP sync).
- The demo `edge-bridge` only starts with `--profile demo`.

Prerequisites:

- A Linux host with Docker Compose v2 and `make`.
- DNS: `console.<domain>` -> the host's HTTPS proxy (Traefik/Dokploy, TLS ends
  there, target service `web` port 80); `mqtt.<domain>` -> the host, TCP 8883.
- An S3-compatible bucket for backups (`deploy/garage/` has a Garage setup).

## 2. Configure and preflight

```bash
cp .env.prod.example .env      # fill every <...>; PUBLIC_URL=https://console.<domain>
PROD=1 SECRETS_DIR=../files/secrets ./infra/gen-secrets.sh
MQTT_PUBLIC_HOST=mqtt.<domain> CERTS_DIR=../files/certs ./infra/gen-certs.sh
# Populate S3 backup credentials in $SECRETS_DIR/backup_s3_key_id and backup_s3_secret
APP_ENV=prod SECRETS_DIR=../files/secrets make secrets-check
SECRETS_DIR=../files/secrets CERTS_DIR=../files/certs ./scripts/ops/deploy-preflight.sh
```

Secrets are files mounted at `/run/secrets/*`, never environment variables
(including `rabbitmq_pw` at `/run/secrets/rabbitmq_pw` for RabbitMQ and all
three backend processes). Keep `SECRETS_DIR` and `CERTS_DIR` outside the git
checkout. The CA private key is written to `CA_KEY_DIR` (default
`<CERTS_DIR>/../ca-private`, mode 0600), never into the mounted certs
directory; backend and gateway containers mount `ca.crt` only. Keep `ca.key`
offline.

`scripts/ops/deploy-preflight.sh` (also runnable via `make preflight`) is
read-only and fails if any required secret (including `rabbitmq_pw`) is missing
or holds a dev default, certs are missing or contain `ca.key`, compose config
fails, Alembic head drifts, disk space is below 1 GiB, or the latest backup is
missing/stale (>26 h; on a brand-new host take an initial `make backup` after
first boot).

## 3. Deploy

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait
```

Order is enforced by healthchecks: `postgres` -> `migrate` (Alembic as
`wds_owner`) + `keycloak` + `mosquitto` + `rabbitmq` -> `backend`,
`backend-worker`, `backend-scheduler` -> `kc-sync` -> `web`.

## 4. Verify

```bash
curl -fsS https://console.<domain>/api/health
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
# postgres, keycloak, mosquitto, rabbitmq, backend, web healthy;
# backend-worker, backend-scheduler, backup running; migrate & kc-sync exited 0
make verify-audit            # recomputes every org's audit hash chain
```

Then sign in, create an organisation, enroll a gateway and confirm live values.

## 5. Backup and restore drill

The `backup` service dumps to S3 every `BACKUP_INTERVAL_S` (default 24 h) and
keeps `BACKUP_KEEP_DAYS` (default 30). A failed dump never triggers the
retention sweep, so old backups are kept until a run succeeds.

```bash
make backup                                              # manual pg_dump -Fc into backups/
DUMP=backups/wds-<ts>.dump ./scripts/ops/restore-drill.sh        # dry-run plan
DUMP=backups/wds-<ts>.dump ./scripts/ops/restore-drill.sh --yes  # throwaway Postgres restore + alembic current + row counts + cleanup
```

`scripts/ops/restore-drill.sh` (also wired as `make restore-drill` for dry-run)
never touches the live `wds` database or compose volumes. Practise a full
restore drill before onboarding the first customer.

To restore into the live database (destructive — stop all backend writers first
in production):

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml stop backend backend-worker backend-scheduler
RESTORE_CONFIRM=1 make restore DUMP=backups/wds-<ts>.dump
docker compose -f docker-compose.yml -f docker-compose.prod.yml start backend-worker backend-scheduler
make verify-audit                                        # always run after a restore
```

## 6. Upgrade and rollback

```bash
git pull
SECRETS_DIR=../files/secrets CERTS_DIR=../files/certs ./scripts/ops/deploy-preflight.sh
make migrate                 # pg_dump into backups/pre-migrate-<ts>.dump first, then alembic upgrade head
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait
make verify-audit
```

**Rollback** (migration downgrades are not a data-recovery path; never edit an
applied migration — add a new revision, ADR-0001):

```bash
# 1. Stop writers and switch back to the previous known-good revision
docker compose -f docker-compose.yml -f docker-compose.prod.yml stop backend backend-worker backend-scheduler
git checkout <previous-tag-or-sha>
# 2. If the failed upgrade ran a schema migration, restore the pre-migrate dump
RESTORE_CONFIRM=1 make restore DUMP=backups/pre-migrate-<ts>.dump
# 3. Redeploy and verify
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait
curl -fsS https://console.<domain>/api/health
make verify-audit
```

**Migration 0052 (historian)** rewrites `tag_history` into monthly partitions and
copies every row, so it takes about a minute per few million samples and needs
the free disk space of the table once more while it runs. It has no downgrade:
the dump `make migrate` takes first is the way back. Postgres image and volume
are unchanged (ADR-0002). Afterwards `backend-scheduler` refreshes the 1-minute
and 1-hour rollups every `ROLLUP_REFRESH_S` seconds (default 60) and creates
the next three months of partitions at start-up and daily.

## 7. Local PC + Cloudflare Tunnel (`docker-compose.pc.yml`)

To host on a local PC without opening router ports:

1. Create a Cloudflare Tunnel pointing `PUBLIC_URL` (e.g. `https://console.example.com`) to `http://web:80`.
2. Write the tunnel token to `${SECRETS_DIR:-./infra/secrets}/cloudflare_tunnel_token` (`chmod 600`, gitignored).
3. Boot the 3-process stack + `cloudflared` with PC memory caps:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.pc.yml up -d --build
   ```
4. Remote `edge-bridge` devices connect through the same tunnel over **MQTT-over-WSS** (`MQTT_TRANSPORT=websockets MQTT_HOST=console.example.com MQTT_PORT=443 MQTT_WS_PATH=/mqtt`); LAN devices can continue using direct TLS `:8883` (`docs/plc-sim-setup.md`).

## 8. Not covered here

Billing, legal pages, and remaining go-live milestones are tracked in
`docs/PRE-DEPLOY-CHECKLIST.md` and `docs/MASTER-PLAN.md`.
