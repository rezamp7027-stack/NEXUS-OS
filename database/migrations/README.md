# Database migrations

SQL migrations in this directory are the version-controlled schema history.

Apply them only after verifying the exact Supabase project reference and environment. Do not target the legacy `Crash` project. Review RLS and grants before exposing tables through the Data API.

- `0007_strategy_backtest_persistence.sql` — tenant-scoped XAUUSD backtest persistence and atomic SECURITY INVOKER RPC. Existing strategy tables are reconciled idempotently; new backtest runs and trade legs are written in one transaction.

- `0008_strategy_backtest_fk_index.sql` — index on `strategy_backtest_runs.created_by` to cover the creator foreign key.
