# Production readiness gates

**Audit date:** 2026-12-09  
**Status:** MVP foundation active; not production-certified; BLACKOPPS not started.

## Verified infrastructure

- Supabase project `zdztrcblgsfkhroupetd` is ACTIVE in `eu-west-1`, PostgreSQL 17.12.
- 20 migrations are recorded in the live project, including private workspace-scoped Storage.
- 27 public tables exist and all 27 have RLS enabled.
- Current seed state: one confirmed Auth user, two workspaces and two workspace-membership rows. The synthetic two-user tenant-isolation SQL test passed (`1, 0, 1, 0`); a real second Auth account and JWT/browser E2E test remain outstanding.
- Active JWT-protected Edge Functions: `nexus-api` v15, `nexus-ingest` v8, `nexus-market` v5 and `nexus-intelligence` v7.
- Latest phase-one CI run [48348599309](https://github.com/rezamp7027-stack/NEXUS-OS/actions/runs/48348599309) succeeded (Python 3.11, Python 3.13 and Edge Functions). Latest observed Pages workflow [47111573553](https://github.com/rezamp7027-stack/NEXUS-OS/actions/runs/47111573553) succeeded.
- React/Vite frontend, Python FastAPI local runtime, Streamlit Command Center source, Supabase schema and research code exist. The production API today is Edge Functions; FastAPI is not deployed as a hosted central API.
- Deepnote research project `NEXUS OS` is connected to Supabase through a PostgreSQL integration named `NEXUS-SUPABASE`. Its latest observed notebook run on 2026-12-01 succeeded.
- The Streamlit Command Center project exists but its machine is STOPPED and its app is unavailable. Starting it consumes machine time; do not start it without an explicit cost decision.

## Security findings

- All 27 public tables have RLS enabled.
- Strategy Lab persistence was hardened in migration `20261208111717_strategy_lab_invoker_security`: SECURITY INVOKER, fixed empty search_path, authenticated INSERT grants limited by RLS policies to owner/admin/analyst membership, and explicit execute grants. An authenticated owner-role smoke test passed inside a rolled-back transaction.
- Supabase Security Advisor now reports one security warning: **Leaked Password Protection Disabled**. Enable it in Supabase Auth password security settings.
- Custom SMTP, production redirect allow-lists and complete password-recovery flows are not verified.
- The Deepnote research integration is documented as using the PostgreSQL `postgres` account. Replace it with a dedicated read-only role before using it for routine production analytics. Do not attach this privileged integration to the customer-facing Streamlit project.
- `pgvector` is available in the extension catalog but is not installed in the current database; semantic embedding storage is not implemented.
- Three private Storage buckets are configured (`nexus-private`, `nexus-knowledge`, `nexus-exports`). Object policies require workspace membership for reads and owner/admin/analyst membership for writes. Storage isolation test passed using synthetic users; script: `database/tests/workspace_storage_security.sql`.
- No service-role key was found in the inspected Deepnote Streamlit secrets file; it contained only public runtime configuration. Continue to keep all server secrets out of notebook content and Git.

## Functional gaps

1. **Identity:** Supabase Auth and workspace membership exist; Telegram account linking, one-time token issuance/consumption, unlinking and account-link audit do not.
2. **Operations:** the database has approvals/workflows/agent runs, but the specified central operations state machine, operation events/logs, idempotency contract, retry/dead-letter handling and durable worker are not implemented.
3. **Missions and decisions:** mission/step/event and decision/options/assumptions/review/prediction modules and APIs are missing.
4. **Intelligence and memory:** knowledge documents and market intelligence exist, but the full Intelligence Vault, relations/tags, provider-independent AI orchestrator, embeddings and private/workspace/shared memory scopes are incomplete.
5. **API architecture:** Edge Functions are the hosted API today; FastAPI has only a small local route set. A single versioned Core API contract and production FastAPI deployment are not complete.
6. **Execution infrastructure:** Redis, a background worker service, scheduled job orchestration, operation recovery and dead-letter handling are not deployed.
7. **Frontend:** the React client has auth/workspace, dashboard, Markets and Intelligence features; several navigation destinations in the master specification are not complete end-to-end.
8. **Billing:** subscription, plan, invoice and quota enforcement modules are absent.
9. **Environments:** distinct development, staging and production projects/secrets and a tested promotion path are not established.

## Data and research constraints

- Market-data functions currently cover 20 USDT **spot** crypto pairs via Binance Spot with Bybit Spot fallback. They do not provide futures, FX, equities or XAUUSD quotes.
- XAUUSD historical research uses a mix of Dukascopy BID/ASK and public reference OHLC samples. The documented Dukascopy download path returned HTTP 403 from the Deepnote runtime; some pilot work therefore used synthetic spread assumptions.
- The XAUUSD and BTC variants tested in Deepnote have negative expectancy on their recorded samples. The latest notebook run succeeded technically, but the strategy verdict is NO TRADE. Live order execution must remain disabled.
- No licensed production XAUUSD provider has been selected.
- Clean rebuild from migrations in a fresh Supabase project, backup retention, restore rehearsal, monitoring, alert routing, incident response, rate limiting, load testing and rollback drills remain unverified.

## Release gates before public production

1. Enable leaked-password protection; configure custom SMTP, exact Auth redirect URLs and password recovery.
2. Create and test a second user/workspace; verify cross-tenant read/write denial for every exposed table and API route.
3. Replace the Deepnote PostgreSQL superuser integration with a dedicated read-only role and verify its grants.
4. Decide and provision production hosting for FastAPI, Redis and workers, or formally revise the architecture to an Edge/pgmq-based execution model.
5. Implement Telegram linking, operations, mission/decision APIs, AI orchestration and scoped memory before building BLACKOPPS handlers.
6. Install pgvector only with a defined embedding model/dimension and migration; implement embedding lifecycle and access filtering.
7. Verify Storage upload/download through the Supabase Storage API using the workspace UUID path convention; buckets and object policies are provisioned.
8. Select a licensed, instrument-matched XAUUSD provider; document quote side, contract type, timezone, spread, retention and redistribution rights.
9. Complete clean migration rebuild, end-to-end browser tests, positive ingestion/idempotency tests, backup/restore rehearsal, monitoring and rollback drills.
10. Start the hosted Streamlit Command Center only after approving its machine-time cost and confirming the app is still required.
11. Keep live trading disabled until out-of-sample results, realistic costs and broker execution are independently validated.
