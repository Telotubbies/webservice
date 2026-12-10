# Enterprise Architecture (`ui-v4`)

Concise reference for the production runtime split, RabbitMQ topology, Postgres tenant isolation/outbox, secret handling, and future frontend domain layout.

## 1. Three-Process Backend Split

`WDS_PROCESS_ROLE` (`all | api | worker | scheduler`, default `all`, validated in `backend/app/runtime/roles.py`) partitions the 30 background `TASK_SPECS` (`backend/app/runtime/tasks.py`) and boot hooks (`backend/app/runtime/lifecycle.py`):

| Role | Replicas | Tasks & Consumers | Responsibilities |
| --- | --- | --- | --- |
| `api` | N (horizontally scaled) | 4 tasks (`health_watchdog`, `authz_listener`, `authz_sweep`, `tags_notify_listener`) + `ws_fanout_consumer` | HTTP/WebSocket serving, MQTT command/cred publish, dynsec provisioning, WS fan-out via exclusive `ws.fanout.<instance_id>` queue (self-echo dropped by `origin_id`). |
| `worker` | N (horizontally scaled) | 11 tasks (`ingest_worker`, `dynsec_reconciler`, `derived_engine`, `history_flush`, `rules_notify_listener`, `cfg_publisher`, `vision_models_ingest`, `integration_dispatch`, `notify_jobs`, `job_runner`, `webhook_sweep`) + 4 RabbitMQ job consumers | MQTT telemetry ingest, dynsec reconciliation, command restart sweep (`sweep_interrupted`), partition bootstrap, reactive NOTIFY & job queue execution. |
| `scheduler` | 1 (singleton) | 15 periodic tasks (`retention_prune`, `integration_summaries`, `lifecycle_retention_sweep`, `odoo_sync`, `rollup_refresh`, `history_partitions`, `jobs_prune`, `stale_rule_sweep`, `insights_engine`, `escalation_sweep`, `shelve_sweep`, `vision_alarm_sweep`, `expired_exports_sweep`, `downtime_sweep`, `report_sweep`) | Rollups, monthly partitions, retention/expiry sweeps, KPIs, scheduled reports, and insights. |

- **Compose modes**: `docker-compose.yml` defaults to `WDS_PROCESS_ROLE=all` (opt-in `--profile split` adds `backend-worker` and `backend-scheduler`). `docker-compose.prod.yml` runs dedicated `api`, `worker`, and `scheduler` services.

## 2. RabbitMQ Topology

Edge gateways remain on Mosquitto/MQTT (OT boundary). RabbitMQ (`rabbitmq:4.0.7-management-alpine`, `backend/app/core/broker.py`) handles backend messaging. When `RABBITMQ_URL` is unset, `Broker` runs in disabled no-op mode without importing `aio_pika`.

- **Durable Exchanges**:
  - `wds.events` (`topic`) — transient WS fan-out across API replicas (`persistent=False`, routing `org.#`).
  - `wds.jobs` (`direct`) — persistent job wake hints (`{job_id, kind, org_id}`) published with confirm mode and `correlation_id` / `org_id` headers.
  - `wds.dlx` (`topic`) -> `wds.dlq` (quorum, binding `#`) — dead-letter sink for malformed JSON, `PermanentError`/`ValueError`/`KeyError` (`nack(requeue=False)`), or messages exceeding `x-delivery-limit`.
- **5 Quorum Work Queues** (`x-queue-type=quorum`, `x-delivery-limit=5`, DLX `wds.dlx` with `<queue>.dead`, `prefetch=16`):

| Queue | TTL | Job Kinds / Purpose | Consumer |
| --- | --- | --- | --- |
| `jobs.notify` | 24 h | `notify_send`, `send_email` | `notify.notify_jobs_worker` |
| `jobs.webhook` | 24 h | `webhook`, `webhook_deliver` | `tenancy.workers.job_runner` |
| `jobs.integration` | 24 h | `integration`, `integration_dispatch` | `integration.dispatcher.dispatch_due` |
| `jobs.model_convert` | 24 h | `model_convert` | `vision.models.ingest_once` |
| `telemetry.ingest` | 5 min | Telemetry ingest pipeline | Reserved / ingest queue |

## 3. Postgres RLS & Transactional Outbox

- **Dual Pools** (`backend/app/db/pool.py`): `Pools.app` (`wds_app`, API request path) and `Pools.system` (`wds_system`, ingest/workers/sweeps). `asyncpg` resets connection state (`RESET ALL`) on release.
- **Single-Site RLS Context** (`backend/app/db/context.py`): Only module allowed to execute transaction-local `set_config('app.*', ..., true)` via `tenant_tx` (returns typed `TenantConn`), `user_tx`, `invite_tx`, `key_tx`, and `global_tx`. Unscoped queries fail closed (0 rows on `wds_app`); cross-tenant sweeps enumerate via `active_org_ids` on `wds_system`.
- **Transactional Outbox** (`backend/app/core/jobs.py`, `backend/app/core/job_consumers.py`): Producers call `jobs.enqueue(...)` inside `tenant_tx` so job rows commit atomically with business state. Workers claim rows via `FOR UPDATE SKIP LOCKED` (`claim_due`) with a >10 min `reap_stuck` recovery. Post-commit `dispatch_job_hint` wakes RabbitMQ consumers immediately; if broker publish fails transiently, Postgres polling loops process the committed row.

## 4. Secrets & Deploy Preflight (`rabbitmq_pw`)

- **No inline credentials**: `docker-compose.prod.yml` passes password-less DSNs and AMQP URLs (`RABBITMQ_URL=amqp://${RABBITMQ_USER:-wds}@rabbitmq:5672/`, `RABBITMQ_PASSWORD_FILE=/run/secrets/rabbitmq_pw`) so secrets never appear in `docker inspect`. `resolve_rabbitmq_url()` injects the password at runtime; the RabbitMQ container exports `RABBITMQ_DEFAULT_PASS` from `/run/secrets/rabbitmq_pw`.
- **Provisioning & Gate**: `infra/gen-secrets.sh` writes `infra/secrets/rabbitmq_pw` (`0644`, env-derived from `RABBITMQ_PASS`, dev fallback `wds-dev-pass`). `scripts/ops/deploy-preflight.sh` requires all secret files (including `rabbitmq_pw`) to exist/be non-empty and blocks prod deploys if any dev-default value (`rabbitmq_pw:wds-dev-pass`) remains.

## 5. Future Frontend Domain Grouping (`web/src/features/`)

Recommended migration map consolidating the 60 flat feature directories into 7 cohesive domains (no runtime moves yet):

| Domain | Count | Feature Directories |
| --- | ---: | --- |
| **Plant & Operations** | 11 | `assets`, `commands`, `downtimes`, `home`, `line`, `line3d`, `material`, `overview`, `processes`, `production`, `wall` |
| **Alarms & Incident Response** | 8 | `alarmquality`, `alarms`, `alarmsettings`, `incidents`, `monitors`, `notify`, `slo`, `status` |
| **Observability & Analytics** | 12 | `charts`, `dashboards`, `errors`, `events`, `explore`, `insights`, `logs`, `metrics`, `notebooks`, `query`, `traces`, `trends` |
| **Edge, Connectivity & Vision** | 9 | `cameras`, `datasources`, `derived`, `devices`, `integration`, `storage`, `synthetics`, `tags`, `vision` |
| **AI & Workflows** | 4 | `assistant`, `decisions`, `lifecycle`, `mywork` |
| **Identity, Security & Admin** | 9 | `admin`, `auth`, `catalog`, `orgs`, `platform`, `security`, `sessions`, `settings`, `teams` |
| **Experience, Docs & Shell** | 7 | `devui`, `guide`, `health`, `landing`, `misc`, `mobile`, `onboarding` |

Total: 60/60 directories mapped.
