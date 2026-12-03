begin;
alter table public.market_intelligence_runs
  add column if not exists price_series jsonb not null default '[]'::jsonb;
commit;