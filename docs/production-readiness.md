# Production readiness gates

NEXUS OS is an active foundation/MVP build. It has passed core isolation, ingestion-transaction, CI and UI smoke checks, but it is **not production-certified or publicly launched**.

## Verified deployment

- Supabase project `zdztrcblgsfkhroupetd` is active on PostgreSQL 17.12.
- Eight tracked migrations are applied through `strategy_backtest_persistence`; the previous two-table strategy schema drift is now represented in the migration chain.
- Live database: 22 public tables, all 22 with RLS enabled; strategy backtest tables retain four workspace/role policies each; migration 0008 adds the creator foreign-key index.
- No table grants are assigned to `anon`; the atomic ingestion RPC is executable only by `service_role`.
- Supabase Security and Health checks report no findings. The performance linter reports 30 informational unused-index candidates; do not remove them until real query workload is observed.
- `nexus-api` is ACTIVE (version 9) with `verify_jwt=true`.
- `nexus-ingest` is ACTIVE (version 7) with `verify_jwt=true`; it checks caller membership/role and delegates writes to the atomic database RPC.
- Atomic ingestion tests passed for success, failure rollback, retained failed-run metadata, idempotency, deduplication and invalid inputs.
- SQL-level multi-tenant isolation and role policy tests passed with synthetic JWT subject claims; every test fixture was rolled back.
- GitHub Actions run [46603423716](https://github.com/rezamp7027-stack/NEXUS-OS/actions/runs/46603423716) passed Python 3.11, Python 3.13 and Deno Edge Function checks; PR #9 was merged.
- Deepnote full Python suite: 22 passed; Ruff on changed files passed. Streamlit AppTest passed for the demo landing and Strategy Lab render. Hosted Deepnote app status is running.
- Deepnote NEXUS smoke blocks passed for contracts/quality, finance calculations, model evaluation and CSV ingestion.

## Known blockers and risks

1. **Schema history:** migration 0007 now records the two strategy backtest tables and adds atomic user-scoped result persistence. A clean rebuild from an empty project is still required to prove the entire migration chain.
2. **No real Auth E2E:** there are currently zero Auth users, workspaces and memberships. Synthetic JWT SQL tests do not replace testing with Supabase-issued access tokens. SMTP/email confirmation and a real test identity are required.
3. **Deepnote privilege:** the current PostgreSQL integration authenticates as `postgres`. Replace it with a dedicated read-only role before production analytics.
4. **No Storage buckets:** private object storage and workspace-scoped storage policies are not configured.
5. **External data access:** the Dukascopy XAUUSD request returned HTTP 403 from CloudFront. A supported/licensed provider and a verified live feed remain open.
6. **Recovery and operations:** backup retention, restore rehearsal, alert routing, incident response, rate-limit/abuse controls and load testing remain unverified.
7. **Production UI:** app health is running, but a real-user browser flow, email confirmation callback, and successful CSV ingestion through the UI have not been verified.

## QA report

See [QA report — 2026-12-01](qa-report-2026-12-01.md) for the XAUUSD integration test outcomes and release limitations.

## Release gates

1. Prove a clean rebuild from migrations 0001–0008 in a fresh Supabase project; migration 0007 now records the two strategy tables and atomic persistence RPC.
2. Configure SMTP and test sign-up, confirmation, sign-in, refresh and sign-out using real Supabase-issued sessions.
3. Test two real users in separate workspaces and prove cross-tenant denial through API and PostgREST.
4. Complete positive CSV ingestion through the hosted UI and verify source/run/asset/observation provenance and idempotency.
5. Replace the Deepnote `postgres` integration with a least-privilege read-only database role.
6. Select a reliable market-data provider, document license/attribution, rate limits, freshness and retry policies.
7. Configure private Storage if document/artifact uploads are in scope.
8. Complete backup/restore rehearsal, monitoring, rate limits, load test and rollback procedure.
9. Verify all deployment secrets remain outside GitHub, notebooks and client bundles.
