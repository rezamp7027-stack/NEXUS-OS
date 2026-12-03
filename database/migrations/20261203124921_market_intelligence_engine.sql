begin;
create table if not exists public.market_intelligence_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  symbol text not null check (symbol ~ '^[A-Z0-9]{2,20}USDT$'),
  primary_timeframe text not null check (primary_timeframe in ('5m','10m','30m','1h')),
  horizon_hours integer not null default 72 check (horizon_hours in (24,72,168)),
  status text not null default 'completed' check (status in ('running','completed','partial','failed')),
  data_from timestamptz,
  data_to timestamptz,
  data_source text not null default 'NEXUS multi-source',
  data_quality jsonb not null default '{}'::jsonb,
  technical jsonb not null default '{}'::jsonb,
  strategy_results jsonb not null default '[]'::jsonb,
  forecast jsonb not null default '{}'::jsonb,
  fundamental jsonb not null default '{}'::jsonb,
  warnings jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_market_intelligence_runs_workspace_created
  on public.market_intelligence_runs(workspace_id, created_at desc);
alter table public.market_intelligence_runs enable row level security;
drop policy if exists market_intelligence_runs_select_member on public.market_intelligence_runs;
create policy market_intelligence_runs_select_member on public.market_intelligence_runs
  for select to authenticated using (exists (
    select 1 from public.workspace_members m
    where m.workspace_id=market_intelligence_runs.workspace_id
      and m.user_id=(select auth.uid())
  ));
revoke all on public.market_intelligence_runs from anon, authenticated;
grant select on public.market_intelligence_runs to authenticated;

create table if not exists public.market_fundamental_snapshots (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  symbol text not null check (symbol ~ '^[A-Z0-9]{2,20}USDT$'),
  source_key text not null check (length(source_key) between 2 and 120),
  observed_at timestamptz not null,
  retrieved_at timestamptz not null default now(),
  status text not null default 'available' check (status in ('available','unavailable','error','not_configured')),
  payload jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists idx_market_fundamental_snapshots_workspace_symbol_time
  on public.market_fundamental_snapshots(workspace_id,symbol,retrieved_at desc);
alter table public.market_fundamental_snapshots enable row level security;
drop policy if exists market_fundamental_snapshots_select_member on public.market_fundamental_snapshots;
create policy market_fundamental_snapshots_select_member on public.market_fundamental_snapshots
  for select to authenticated using (exists (
    select 1 from public.workspace_members m
    where m.workspace_id=market_fundamental_snapshots.workspace_id
      and m.user_id=(select auth.uid())
  ));
revoke all on public.market_fundamental_snapshots from anon, authenticated;
grant select on public.market_fundamental_snapshots to authenticated;
commit;