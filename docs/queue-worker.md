# NEXUS Queue & Worker — Phase 2 / Subphase 2

**Status:** Implemented in Supabase; database worker schedules are active. External Python worker image and runtime are committed; a container host must run it with server-side credentials before external-mode jobs are consumed.

## Architecture

- **Durable broker:** Supabase PGMQ, using logged Postgres tables (not unlogged queues).
- **Job registry:** `public.nexus_jobs`; one row per logical operation.
- **Lifecycle stream:** `public.nexus_job_events`; append-only and workspace-scoped.
- **Policy registry:** `private.nexus_job_types`; not exposed to the Data API.
- **Database worker:** `pg_cron` calls `private.nexus_process_queue(10)` every 10 seconds.
- **Lease reaper:** `pg_cron` calls `private.nexus_reap_expired_jobs()` every 30 seconds.
- **External worker:** `nexus/worker`, packaged in `Dockerfile.worker`, consumes only job types registered with `execution_mode='external'`.

Enqueue is transactional: the job row, PGMQ message and initial event commit together. The queue is the delivery mechanism; `nexus_jobs` is the authoritative business state. A message is archived only after a terminal state is persisted. Retries keep the same logical job ID and message.

## Job state machine

`queued → running → succeeded`

`queued/running → retry_wait → running`

`running → dead_letter`

`queued/retry_wait → cancelled`

- Maximum attempts are set by the job-type registry (1–20).
- Retry backoff is exponential: 5, 10, 20, 40… seconds, capped at 3,600 seconds.
- PGMQ visibility timeout prevents another consumer from claiming a live lease.
- External workers must acknowledge/fail using the matching worker ID and an unexpired lease.
- Lease renewal extends both the database lease and the PGMQ visibility timeout. Expired leases are returned to retry or Dead Letter by the reaper.
- Payloads and results are JSON objects capped at 64 KiB; error metadata is capped at 8 KiB.
- Idempotency keys are unique per workspace and requesting user. Concurrent duplicate submissions return the same job.
- Cancellation is allowed only before execution starts, by the requester or a workspace owner/admin.

## Job types currently registered

| Job type | Execution mode | Purpose |
|---|---|---|
| `system.health_check` | database | Checks PostgreSQL and the database worker path |
| `system.echo` | database | Contract/integration test handler |
| `system.worker_health` | external | Checks the separately deployed Python worker |

Domain handlers for Research, AI Orchestrator, Operations and Financial Intelligence are intentionally registered in their respective later Phase 2 subphases. The queue itself does not invent placeholder execution for unfinished engines. Public lifecycle RPCs are invoker wrappers; privileged implementations and the job-type registry live in the non-exposed `private` schema. Authenticated users receive only the minimal schema usage and EXECUTE grants required by those wrappers.

## API

Base URL: `https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-api`

All routes require a valid Supabase user JWT and workspace membership.

- `POST /workspaces/{workspace_id}/jobs` — enqueue; returns HTTP 202. Send `Idempotency-Key` for safe retries.
- `GET /workspaces/{workspace_id}/jobs?status=queued&limit=50` — recent job metadata.
- `GET /workspaces/{workspace_id}/jobs/{job_id}` — detail. Payload is returned only to the requester or owner/admin.
- `GET /workspaces/{workspace_id}/jobs/{job_id}/events` — lifecycle history.
- `POST /workspaces/{workspace_id}/jobs/{job_id}/cancel` — cancel queued/retry-waiting work.
- `POST /workspaces/{workspace_id}/jobs/{job_id}/retry` — owner/admin or original requester requeues a terminal failed/dead-lettered job with a new queue message.

FastAPI local adapter mirrors the same contract under `/api/v1`.

## External worker deployment

Build:

```bash
docker build -f Dockerfile.worker -t nexus-worker:latest .
```

Run on a trusted container host with secret-manager injection:

```bash
docker run --restart unless-stopped \
  -e SUPABASE_URL=https://zdztrcblgsfkhroupetd.supabase.co \
  -e SUPABASE_SERVICE_ROLE_KEY=<server-side-secret> \
  -e NEXUS_WORKER_ID=<unique-instance-id> \
  nexus-worker:latest
```

The service-role key must never be placed in GitHub source, frontend variables, notebooks or logs. Configure one unique `NEXUS_WORKER_ID` per replica. The worker claims one external job at a time, renews its lease, enforces each job's wall-clock timeout, and acknowledges or classifies failures. Horizontal scaling is supported through multiple worker replicas.

Environment:
- `SUPABASE_URL` — required.
- `SUPABASE_SERVICE_ROLE_KEY` — required, server-side only.
- `NEXUS_WORKER_ID` — optional; generated when omitted.
- `NEXUS_WORKER_POLL_INTERVAL` — 1 second default; valid 0.1–30.
- `NEXUS_WORKER_LEASE_SECONDS` — 120 default; valid 15–3,600.
- `NEXUS_LOG_LEVEL` — INFO default.

## Database migrations and verification

- `20261209183803_nexus_queue_worker.sql`
- `20261209183857_nexus_queue_idempotency_hardening.sql`
- `20261209184202_nexus_external_worker_contract.sql`
- `20261209184405_nexus_worker_lease_guard.sql`
- `20261209184513_nexus_worker_visibility_and_manual_retry.sql`
- `20261209184751_nexus_private_job_rpc_wrappers.sql`

SQL contract tests:
- `database/tests/queue_worker_contract.sql`
- `database/tests/external_worker_contract.sql`

Both tests run inside a transaction and roll back all synthetic users, workspaces, jobs and queue messages.

## Operational boundary

The database-native worker and reaper are live on the NEXUS Supabase project. The external worker source and container build are ready, but the external container is not yet running in production because no worker-host deployment connection is configured in this workspace. Until a host is connected and the container is started with a server-side key, `system.worker_health` remains queued; database-mode handlers continue to run normally.
