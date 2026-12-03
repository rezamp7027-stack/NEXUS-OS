begin;
create index if not exists idx_market_intelligence_runs_created_by
  on public.market_intelligence_runs(created_by);
grant all on public.market_intelligence_runs, public.market_fundamental_snapshots to service_role;
grant usage, select on sequence public.market_fundamental_snapshots_id_seq to service_role;
commit;