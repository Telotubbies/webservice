# Database Operations Runbook (PostgreSQL 16)

Production runbook for schema migrations, RLS tenancy safety, connection budgets, and backup/restore of `wds` (and `keycloak`) on PostgreSQL 16 (`postgres:16-alpine`).

## 1. Roles & Least Privilege (`infra/postgres/init/01-roles.sh`)

| Role | Purpose | Privileges |
|---|---|---|
| `wds_owner` | Alembic migrations (`migrate` one-shot) | Owns `wds` DB & `public` schema; `NOSUPERUSER NOBYPASSRLS`. Never mounted into runtime containers. |
| `wds_app` | API request path (`pools.app`) | DML on tenant tables under `FORCE ROW LEVEL SECURITY`; owns nothing. |
| `wds_system` | Background workers/sweeps (`pools.system`) | Same + narrowly scoped cross-org lookup policies (never reads `api_keys`). |

Passwords ride in mounted secret files (`/run/secrets/wds_*_pw`, `/run/secrets/pg_super_pw`) so `docker inspect` stays clean.

## 2. 3-Process Connection Budget (`backend/app/db/pool.py`)

Each backend process creates two asyncpg pools (`app` + `system`). With Postgres default `max_connections=100` (97 non-superuser):

| Service | `WDS_PROCESS_ROLE` | Pools | Default max conns |
|---|---|---|---|
| `backend` | `api` | `app` + `system` | `2 × 8 = 16` |
| `backend-worker` | `worker` | `app` + `system` | `2 × 8 = 16` |
| `backend-scheduler` | `scheduler` | `app` + `system` | `2 × 8 = 16` |
| `keycloak` + `backup`/`migrate` | — | — | `~25` |
| **Total** | | | **`~73 / 97`** |

- Tune per process with `WDS_DB_POOL_MIN` (default `1`) and `WDS_DB_POOL_MAX` (default `8`, cap `50`). If scaling `backend` or `backend-worker` beyond 1 replica, raise Postgres `max_connections` or lower `WDS_DB_POOL_MAX`.
- Timeouts: `timeout=10s` (connect), `command_timeout=10s` (client), `statement_timeout=15000ms` (server), `idle_in_transaction_session_timeout=30000ms` (server), graceful `Pools.close()` timeout `5s` before `terminate()`.
- Inspect live connections by role:
  ```sql
  SELECT application_name, usename, state, count(*) FROM pg_stat_activity WHERE datname = 'wds' GROUP BY 1,2,3;
  ```

## 3. Migrations (Alembic, 0001–0009 Domain-Layered Baseline)

- `migrate` runs `alembic upgrade head` as `wds_owner` before `backend`/`worker`/`scheduler` start.
- `backend/migrations/env.py` uses `transaction_per_migration=True`: any failing revision rolls back cleanly.
- Existing migrations (`0001–0009`) **may be edited in place** while pre-production/dev (re-create `wds` DB + re-run `migrate` and `tenancy -m db`); once live customer data is in production, prefer forward revisions or a coordinated dump/restore.
- Check current revision and head:
  ```bash
  docker compose run --rm migrate alembic current
  ```
- Pre-deploy static contract gate (no live DB required):
  ```bash
  pytest tests/contract/test_migrations_layout.py tests/contract/test_db_readiness.py -v
  ```

## 4. RLS & Tenancy Verification

- All tenant (`org_id`) tables have `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, `tenant_isolation` policy (`org_id = wds_ctx_org()`), and explicit role grants.
- Only `backend/app/db/context.py` may call `set_config('app.*', ..., true)` (transaction-local).
- Live DB verification query (must return 0 rows):
  ```sql
  SELECT c.relname FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p') AND NOT c.relispartition
    AND a.attname = 'org_id' AND NOT a.attisdropped
    AND NOT (c.relrowsecurity AND c.relforcerowsecurity);
  ```

## 5. Partitions & Retention

- `tag_history` is range-partitioned monthly (`0052_history_partitions.sql`); `backend-scheduler` creates upcoming partitions on boot and periodically (`rollup.ensure_partitions`).
- Data retention defaults live in `retention_policy` (`0069_data_lifecycle.sql`) and are enforced by the scheduler lifecycle sweep.

## 6. Backup, Restore & Drill

- Automated daily backups: `backup` service (`infra/backup/backup.sh`) runs `pg_dump -Fc` on both `wds` and `keycloak`, uploads to S3 (`BACKUP_S3_BUCKET`), and retains `BACKUP_KEEP_DAYS` (default 30) — skipping retention deletion if any dump fails.
- Manual pre-deploy snapshot & restore:
  ```bash
  make backup                                     # writes timestamped .dump
  docker compose stop backend backend-worker backend-scheduler
  RESTORE_CONFIRM=1 make restore DUMP=/path/to/wds-YYYYMMDDTHHMMSSZ.dump
  docker compose run --rm migrate
  docker compose up -d backend backend-worker backend-scheduler
  ```
- Post-restore checks: verify `alembic current` matches head, run the RLS catalog query in §4, and confirm `/readyz` returns `200`.
