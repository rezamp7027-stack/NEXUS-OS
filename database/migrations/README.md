# Database migrations

SQL migrations are the version-controlled schema history for the dedicated NEXUS-OS Supabase project.

Apply migrations only after verifying the exact project reference and environment. Do not target the legacy `Crash` project. Review RLS and grants before exposing tables through the Data API.

## Important migrations

- `0001_nexus_foundation.sql` — initial workspace and tenant foundation.
- `0002_platform_core.sql` — core operational, data and agent tables.
- `0003_security_and_indexes.sql` — baseline RLS and indexes.
- `0004_tenant_integrity_and_sensitive_rls.sql` — composite tenant integrity and sensitive-table access.
- `0006_atomic_market_ingestion.sql` — transactional source/asset/observation ingestion.
- `0007_strategy_backtest_persistence.sql` and `0008_strategy_backtest_fk_index.sql` — XAUUSD backtest run/trade persistence and supporting index.
- `0009_xauusd_strategy_lab.sql` — Strategy Lab run/trade schema.
- `0010_strategy_lab_atomic_persistence.sql` — authenticated atomic Strategy Lab persistence RPC.
- `0011_strategy_lab_rls_and_index_tuning.sql` — RLS initplan optimization and creator index.
- `20261202111534_market_candles_ohlcv_storage.sql` through `20261202112046_market_candle_validation_and_source_state.sql` — workspace-scoped OHLCV storage, provenance and validation.
- `20261203124921_market_intelligence_engine.sql` through `20261203125320_market_intelligence_permissions.sql` — persisted market intelligence and permissions.
- `20261208111717_strategy_lab_invoker_security.sql` — moves Strategy Lab persistence to SECURITY INVOKER and constrains writes with RLS policies.
- `20261209162058_workspace_private_storage.sql` — creates private workspace-scoped Storage buckets and member/analyst object policies.
- `20261209183803_nexus_queue_worker.sql` through `20261209184405_nexus_worker_lease_guard.sql through 20261209184751_nexus_private_job_rpc_wrappers.sql` — durable PGMQ queues, workspace-scoped job registry, append-only job events, transactional idempotent enqueue, database worker, external worker claim/ack/fail/lease contract, exponential retry, dead-letter routing and lease recovery.

## Migration discipline

1. Preserve the exact timestamp/version used in the live Supabase migration history.
2. Never create a numeric-only migration after timestamped migrations; timestamped versions must sort after the latest applied migration.
3. Keep the GitHub migration file and the applied Supabase migration identical.
4. Use `apply_migration` for DDL and record the result.
5. Verify the migration list, table schema, RLS policies, grants and Supabase Advisors after changes.
6. Prefer additive migrations; do not drop or rewrite live data without a reviewed backup and explicit approval.
7. Test security-sensitive RPCs as the intended database role with realistic JWT claims, then roll back test data.

## Current live state — 2026-12-08

- Supabase project: `zdztrcblgsfkhroupetd`.
- PostgreSQL 17.12; project status ACTIVE.
- 27 migrations recorded (including workspace-scoped private Storage and the NEXUS Queue & Worker subsystem).
- 27 public tables; all 27 have RLS enabled.
- Strategy Lab invoker security migration applied and smoke-tested.
- Three private Storage buckets created; object reads require workspace membership and writes require owner/admin/analyst membership.
- Supabase Security Advisor currently reports leaked-password protection disabled; resolve this in Supabase Auth settings.
