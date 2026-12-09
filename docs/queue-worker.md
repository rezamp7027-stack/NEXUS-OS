# NEXUS Queue & Worker — Phase 2 / Subphase 2

**Status:** Live on the dedicated NEXUS Supabase project. Database execution, lease recovery, and the Supabase Edge Worker scheduler are active. A real `system.worker_health` job completed successfully through the external Edge Worker.

## Architecture

- **Durable broker:** Supabase PGMQ with three logged queues:
  - `nexus_jobs` — database-native work.
  - `nexus_external_jobs` — externally executed work.
  - `nexus_jobs_dead_letter` — terminal failures and malformed messages.
- **Authoritative job registry:** `public.nexus_jobs`, one row per logical operation, including `queue_name` and queue message ID.
- **Lifecycle stream:** `public.nexus_job_events`, append-only and workspace-scoped.
- **Policy registry:** `private.nexus_job_types`, not exposed to the Data API. It defines enabled state, allowed workspace roles, retry limits, timeout and execution mode.
- **Database worker:** `pg_cron` calls `private.nexus_process_queue(10)` every 10 seconds and consumes only `nexus_jobs`.
- **Lease reaper:** `pg_cron` calls `private.nexus_reap_expired_jobs()` every 30 seconds.
- **External Edge Worker:** `supabase/functions/nexus-worker` claims only `nexus_external_jobs`. The `nexus-external-worker` cron invokes it every 10 seconds through `pg_net`.
- **Worker authentication:** a random shared secret is stored in Supabase Vault; the scheduler sends it over HTTPS with the project publishable key. The Edge Function checks the secret before using service-role RPCs. No service-role key or worker secret is stored in GitHub.

Enqueue is transactional: the job row, PGMQ message and initial event commit together. The queue is the delivery mechanism; `nexus_jobs` is the authoritative business state. Messages are archived only after a terminal state is persisted. Each job is routed to its execution-mode queue at enqueue time; manual retries use the same routing rule.

## Job state machine

`queued → running → succeeded`

`queued/running → retry_wait → running`

`running → dead_letter`

`queued/retry_wait → cancelled`

- Maximum attempts are set by the job-type registry (1–20).
- Retry backoff is exponential: 5, 10, 20, 40… seconds, capped at 3,600 seconds.
- PGMQ visibility timeout prevents another consumer from claiming a live lease.
- External workers must acknowledge/fail using the matching worker ID and an unexpired lease.
- Lease renewal extends both the database lease and the PGMQ visibility timeout. Expired leases return to retry or Dead Letter through the reaper.
- Payloads and results are JSON objects capped at 64 KiB; error metadata is capped at 8 KiB.
- Idempotency keys are unique per workspace and requesting user. Concurrent duplicate submissions return the same job.
- Cancellation is allowed only before execution starts, by the requester or a workspace owner/admin.

## Job types currently registered

| Job type | Execution mode | Purpose |
|---|---|---|
| `system.health_check` | database | Checks PostgreSQL and the database worker path |
| `system.echo` | database | Contract/integration test handler |
| `system.worker_health` | external | Reports Edge Worker runtime health |

Domain handlers for Research, AI Orchestrator, Operations and Financial Intelligence are intentionally registered in their respective later Phase 2 subphases. The queue does not invent placeholder execution for unfinished engines. Public user lifecycle RPCs are invoker wrappers; privileged implementations and the job-type registry live in the non-exposed `private` schema. Worker claim/ack/renew/fail RPCs are service-role-only.

## API

Base URL: `https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-api`

All routes require a valid Supabase user JWT and workspace membership.

- `POST /workspaces/{workspace_id}/jobs` — enqueue; returns HTTP 202. Send `Idempotency-Key` for safe retries.
- `GET /workspaces/{workspace_id}/jobs?status=queued&limit=50` — recent job metadata.
- `GET /workspaces/{workspace_id}/jobs/{job_id}` — detail. Payload is returned only to the requester or owner/admin.
- `GET /workspaces/{workspace_id}/jobs/{job_id}/events` — lifecycle history.
- `POST /workspaces/{workspace_id}/jobs/{job_id}/cancel` — cancel queued/retry-waiting work.
- `POST /workspaces/{workspace_id}/jobs/{job_id}/retry` — requester or owner/admin requeues a terminal failed/dead-lettered job with a new queue message.

FastAPI local adapter mirrors the same contract under `/api/v1`.

## External Edge Worker operations

The Edge Function is deployed and scheduled in Supabase; it does not require a separate container host for the currently registered `system.worker_health` handler. Its cron schedule is 10 seconds. The scheduler uses `pg_net` from the `extensions` schema and Vault-backed secrets. The worker secret is never returned to client roles.

A separate Python worker runtime is also packaged for future long-running/heavier external handlers:

```bash
docker build -f Dockerfile.worker -t nexus-worker:latest .
```

It requires a trusted container host and secret-manager injection of `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and a unique `NEXUS_WORKER_ID`. This optional Python container is not the active consumer for the Edge Worker health job. Never place service-role credentials in GitHub source, frontend variables, notebooks or logs.

## Database migrations and verification

- `20261209183803_nexus_queue_worker.sql`
- `20261209183857_nexus_queue_idempotency_hardening.sql`
- `20261209184202_nexus_external_worker_contract.sql`
- `20261209184405_nexus_worker_lease_guard.sql`
- `20261209184513_nexus_worker_visibility_and_manual_retry.sql`
- `20261209184751_nexus_private_job_rpc_wrappers.sql`
- `20261209185203_nexus_split_execution_queues.sql`
- `20261209185257_nexus_external_edge_worker_scheduler.sql`
- `20261209190000_nexus_move_pg_net_to_extensions.sql`

SQL contract tests:
- `database/tests/queue_worker_contract.sql`
- `database/tests/external_worker_contract.sql`

Both tests run inside a transaction and roll back all synthetic users, workspaces, jobs and queue messages. Live SQL contract tests passed. A live external job completed with status `succeeded`, one attempt, and worker `supabase-edge-worker`.

## Operational boundary

The database worker, lease reaper and Supabase Edge Worker scheduler are active. The external Python worker image is an optional runtime for future heavier handlers, not a prerequisite for the currently deployed Edge Worker. Future domain handlers are outside this subphase.
