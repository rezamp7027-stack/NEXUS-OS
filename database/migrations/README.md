# Database migrations

SQL migrations in this directory are the version-controlled schema history.

Apply them only after verifying the exact Supabase project reference and environment. Do not target the legacy `Crash` project. Review RLS and grants before exposing tables through the Data API.


- `0006_strategy_backtests.sql` — tenant-scoped backtest run and simulated trade-leg storage with RLS and analyst/admin policies.
