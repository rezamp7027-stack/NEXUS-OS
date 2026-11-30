# Production readiness gates

NEXUS OS is an active foundation/MVP build, not yet production-certified or publicly launched.

## Verified

- Supabase NEXUS-OS project is active (PostgreSQL 17.12).
- Five foundational migrations are applied.
- 20 public tables have RLS enabled and 20 policies are present.
- Current database check confirms zero Auth users and zero workspaces; no real user data has been provisioned.
- Deepnote PostgreSQL Session Pooler integration is attached and a live read-only SQL query succeeded.
- Deepnote notebook last full run (2026-11-30) completed successfully.
- Notebook smoke tests cover contracts, CSV ingestion, finance metrics, model evaluation and UI source import/syntax checks.
- Transactional SQL-level tenant-isolation test passed: user B saw only their own workspace and could not read user A's workspace or membership; rollback verified zero test records remained. This used synthetic JWT subject claims, not real Auth sessions.
- Supabase Security Advisor returned no security lints at the latest check. Performance Advisor reports 28 informational unused-index findings; do not remove indexes until workload evidence exists.
- Supabase Edge Function `nexus-api` is ACTIVE (version 6), deployed from GitHub source with `verify_jwt=true` and `@supabase/server` user-auth middleware.
- Supabase Edge Function `nexus-ingest` is ACTIVE (version 7), deployed from GitHub source with `verify_jwt=true` and user-scoped membership/role checks before calling the atomic ingestion RPC.
- Migration `0006_atomic_market_ingestion` is applied. The RPC rechecks workspace membership, uses a fixed empty `search_path`, and is executable only by `service_role`; verification confirms anon/authenticated cannot execute it.
- Market asset and observation writes are atomic. If the write block fails, it rolls back while the ingestion run is retained with failed status.
- The Deepnote Command Center source is synchronized to the GitHub main-branch application and configured with project URL, publishable key and hosted-app redirect through Streamlit Secrets.
- Bilingual Streamlit Command Center source supports Auth sign-in/sign-up, refresh, sign-out, workspace operations and CSV import UI.

## Not yet verified / not deployed

- A real Supabase Auth user and first workspace.
- Real Supabase-issued access-token tests using two independent user sessions.
- Positive end-to-end CSV ingestion with a real user and persisted source/run/asset/observation records.
- Latest GitHub Actions status for the current documentation/source commit must be checked before release.
- Production browser-origin CORS allowlist, explicit rate-limit/abuse controls and public hosting.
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
