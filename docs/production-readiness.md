# Production readiness gates

NEXUS OS is an active foundation/MVP build, not yet production-certified.

## Verified

- Supabase NEXUS-OS project is active (PostgreSQL 17.12).
- Five foundational migrations are applied.
- 20 public tables have RLS enabled and 20 policies are present.
- Deepnote PostgreSQL Session Pooler integration is attached and a live read-only SQL query succeeded.
- Deepnote notebook smoke tests passed for contracts, CSV ingestion, finance metrics and model evaluation; the UI and CSV parser source were mirrored for syntax/data-quality checks.
- Transactional SQL-level tenant-isolation test passed: user B saw only their own workspace and could not read user A's workspace or membership; rollback verified zero test records remained.
- GitHub CI passed for Python 3.11 and 3.13 (compile, Ruff, pytest) and Deno type-check for both Edge Functions; Deno validation unit tests are now included.
- Supabase Edge Function `nexus-api` is ACTIVE (version 4) and uses `@supabase/server` user-auth middleware.
- Supabase Edge Function `nexus-ingest` is ACTIVE (version 4) and uses a user-scoped membership/role check before the SDK's server-only admin client writes ingestion records.
- Bilingual Streamlit Command Center is implemented with Auth sign-in/sign-up, refresh, sign-out, workspace operations and CSV import UI.

## Not yet verified / not deployed

- A real Supabase Auth user and first workspace (Auth users, workspaces, memberships and audit events currently remain at zero).
- Real Supabase-issued access-token tests using two independent user sessions; current tenant-isolation test uses synthetic subjects in a rolled-back SQL transaction.
- Positive end-to-end CSV ingestion with a real user, including persisted source, run, asset and observation records.
- Deno lockfiles and Deno type-check CI for the pinned Edge Function SDK are still being finalized.
- Positive hosted Edge Function invocation, production browser-origin CORS allowlist, and explicit rate-limit/abuse controls.
- Licensed external market-data providers, source attribution, provider-specific rate limits, freshness checks and retry policies.
- Public Streamlit hosting with HTTPS and managed secrets.
- A least-privilege read-only database role for Deepnote; its current integration authenticates as `postgres` and is privileged.
- Private object storage and workspace-scoped storage policies if document/artifact uploads are required.
- Backup retention, restore rehearsal, alert routing and incident response.
- Scheduled jobs, monitoring, BI dashboards on validated production data, model drift monitoring and agent approval workflows.

## Release gates

1. CI green on supported Python versions and Deno checks green for Edge Functions.
2. Authenticated integration tests prove workspace creation, membership and cross-tenant denial.
3. Positive CSV ingestion is verified against a real workspace with provenance and idempotency checks.
4. No critical/high Supabase security issues; performance findings triaged using workload evidence.
5. Provider contracts, attribution, rate limits and data-quality thresholds documented.
6. Deployment secrets managed outside GitHub, notebooks and client bundles.
7. Backups and a restore rehearsal completed.
8. Monitoring, rate limits and rollback procedure exercised.
