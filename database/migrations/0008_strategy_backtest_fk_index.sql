-- Cover the created_by foreign key on strategy backtest runs.
create index if not exists idx_strategy_backtest_runs_created_by
  on public.strategy_backtest_runs(created_by)
  where created_by is not null;
