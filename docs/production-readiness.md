# Production readiness gates

NEXUS OS is an active MVP foundation. The connected GitHub, Supabase and Deepnote components are not yet production-certified or publicly launched.

## Verified deployment — 2026-12-02

- Supabase project `zdztrcblgsfkhroupetd` is ACTIVE on PostgreSQL 17.12.
- Eleven ordered migrations are recorded, including strategy-lab RLS and index tuning.
- The live database has 24 public tables; all 24 have RLS enabled.
- One confirmed Auth user, one workspace and one workspace membership exist. The user has signed in at least once. No market observations or saved strategy-lab runs exist yet.
- Client roles remain read-only by default; privileged ingestion writes use a narrowly scoped server-side RPC.
- `nexus-api` is ACTIVE (version 12) and `nexus-ingest` is ACTIVE (version 8); both require Gateway JWT verification.
- `nexus-ingest` now normalizes both full Supabase gateway paths and function-relative paths. Deno regression tests cover both forms.
- Migration 0011 resolved the two strategy-lab RLS-initplan warnings and added the strategy-lab creator foreign-key index.
- Supabase Security Advisor still reports two warnings: the intentionally authenticated SECURITY DEFINER strategy-lab persistence RPC, which validates `auth.uid()` and workspace role before atomic writes; and disabled leaked-password protection. The performance advisor reports 30 informational unused-index candidates; do not remove them before real query workload is observed.
- GitHub Actions run [46841183948](https://github.com/rezamp7027-stack/NEXUS-OS/actions/runs/46841183948) passed Python 3.11, Python 3.13 and Deno Edge Function checks after PR #16.
- GitHub Pages workflow [46841183577](https://github.com/rezamp7027-stack/NEXUS-OS/actions/runs/46841183577) runs the frontend regression tests, Playwright browser tests, HTML shell validation and deployment.
- Deepnote research project `NEXUS OS` retains its PostgreSQL Session Pooler integration. Its latest recorded notebook run on 2026-12-01 succeeded.
- The hosted Deepnote Command Center Streamlit app exists, but its project machine is STOPPED and the app health check currently reports unavailable.

## Known blockers and risks

1. **Clean rebuild:** a clean rebuild from all eleven migrations in a fresh Supabase project has not yet been performed.
2. **Real-user E2E:** one confirmed user exists, but full browser testing with Supabase-issued access tokens, password recovery, workspace switching, CSV upload and a second tenant has not been completed.
3. **Auth hardening:** custom SMTP and leaked-password protection are not configured/verified. The current Supabase default mailer is unsuitable for public registration.
4. **Deepnote privilege:** the research project's PostgreSQL integration authenticates as `postgres`. Replace it with a dedicated read-only role before production analytics.
5. **Hosted Streamlit availability:** the Command Center project machine is stopped. Starting it consumes machine time; obtain approval before starting it.
6. **Storage:** private object storage and workspace-scoped storage policies are not configured.
7. **Market data:** no licensed, reliable live market-data provider is selected. The Dukascopy XAUUSD request returned HTTP 403. CSV import is the current supported ingestion path.
8. **Research performance:** current XAUUSD and BTC research experiments have negative expectancy on the tested samples. Keep all live order execution disabled.
9. **Operations:** backup retention, restore rehearsal, alert routing, incident response, abuse/rate-limit controls, load testing and rollback drills remain unverified.

## Release gates

1. Prove a clean rebuild from migrations 0001–0011 in a fresh Supabase project.
2. Configure custom SMTP, redirect URLs, password policy and leaked-password protection.
3. Complete browser E2E with real Supabase-issued sessions, including two users and cross-tenant denial.
4. Complete a positive hosted UI CSV ingestion and verify source/run/asset/observation provenance and idempotency.
5. Replace the Deepnote `postgres` integration with a least-privilege read-only database role.
6. Select a reliable licensed market-data provider and document attribution, rate limits, freshness and retry policies.
7. Start and verify the hosted Streamlit Command Center after compute approval.
8. Configure private Storage if document/artifact uploads are in scope.
9. Complete monitoring, backup/restore, rate-limit, load-test and rollback procedures.
10. Verify deployment secrets remain outside GitHub, notebooks and client bundles.
