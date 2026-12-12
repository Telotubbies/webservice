# ADR-0004: RabbitMQ Quorum Backbone and 3-Process Backend Split

**Date**: 2026-12-10
**Status**: accepted
**Deciders**: Project owner, Enterprise Refactor Swarm

## Context

`backend/app/main.py` had grown to 1,949 lines running HTTP/WebSocket serving, MQTT telemetry ingest, and 30 background `asyncio` loops inside a single process. In-process state (`WSManager`, `history_buf`, `RateLimiter`, `asyncio.Queue(5000)`) prevented horizontal scaling (`replicas > 1`), risked data loss on crashes, and created Postgres autovacuum bloat from polling the `jobs` table.

## Decision

1. **Split the backend into 3 composable roles** controlled by `WDS_PROCESS_ROLE=all|api|worker|scheduler` (`backend/app/runtime/`, `app.worker`, `app.scheduler`), keeping `all` as the single-container dev default and running the 3-process split in `docker-compose.prod.yml`.
2. **Introduce RabbitMQ 4.0.7 (Quorum Queues)** (`backend/app/core/broker.py`, `aio-pika`) as the enterprise async backbone:
   - `wds.events` (durable topic exchange) for cross-replica WebSocket fan-out with `instance_id` self-echo suppression.
   - `wds.jobs` (durable direct exchange) + 5 quorum queues (`jobs.notify`, `jobs.webhook`, `jobs.integration`, `jobs.model_convert`, `telemetry.ingest`) backed by `wds.dlx` / `wds.dlq` with confirm-mode publish and manual ack/nack.
   - Keep **Postgres `jobs` as the transactional outbox** (post-commit wake hints via `dispatch_job_hint`, falling back to DB polling when `RABBITMQ_URL` is unset).
   - Keep **Edge/OT devices on MQTT (Mosquitto TLS 8883 + dynsec)** — never replace OT MQTT with AMQP, and never route raw video frames through RabbitMQ.
3. **Micro-batch MQTT telemetry ingest** (`TELEMETRY_BATCH_MAX = 100` in `backend/app/runtime/ingest.py`) into `record_batch` (1 DB transaction per org) while preserving ordering on non-telemetry messages.

## Alternatives Considered

### Alternative 1: Keep Postgres-Only Polling + Single Monolith
- **Pros**: Zero additional container in compose.
- **Cons**: Cannot scale API replicas without duplicate cron execution and split-brain WebSockets; high-churn queue polling competes with historian IOPS.
- **Why not**: Fails enterprise multi-replica and zero-data-loss requirements.

### Alternative 2: Apache Kafka / Redpanda
- **Pros**: High-throughput partitioned log.
- **Cons**: Heavy operational footprint (JVM/KRaft tuning, extra RAM) disproportionate for single/multi-plant SCADA workloads.
- **Why not**: Violates Ponytail/YAGNI; RabbitMQ Quorum Queues cover fan-out, work queues, and DLX in one lightweight container.

## Consequences

### Positive
- `backend` API can scale horizontally (`N` replicas) with live cross-replica WebSocket delivery.
- Worker crashes no longer lose queued notifications/webhooks/conversions; permanent failures land in `wds.dlq`.
- Micro-batching reduces Postgres transaction overhead under bursty telemetry.
- Local dev DX stays unchanged (`WDS_PROCESS_ROLE=all`, safe no-op when `RABBITMQ_URL` is unset).

### Negative
- Production deployments require managing `/run/secrets/rabbitmq_pw` and monitoring RabbitMQ health/DLQ depth.
- `backend-scheduler` must remain a singleton (`deploy.replicas: 1`, advisory in standalone Docker Compose).

### Risks
- If `RABBITMQ_URL` is configured while RabbitMQ is unreachable at boot, `boot_runtime` fails fast (mitigated by `depends_on: condition: service_healthy` in compose).
