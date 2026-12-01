-- XAUUSD strategy-lab persistence. Workspace-scoped and RLS-protected.
create table if not exists public.strategy_lab_runs (
  id uuid primary key default gen_random_uuid(),
  unique (workspace_id, id),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  strategy_key text not null check (length(strategy_key) between 1 and 120),
  symbol text not null default 'XAUUSD' check (symbol = upper(symbol)),
  entry_timeframe text not null default '5m',
  structure_timeframe text not null default '1h',
  data_from timestamptz not null,
  data_to timestamptz not null,
  data_source text not null,
  quote_basis text not null check (quote_basis in ('bid_ask','reference_ohlc','synthetic_spread')),
  parameters jsonb not null default '{}'::jsonb,
  metrics jsonb not null default '{}'::jsonb,
  status text not null default 'completed' check (status in ('queued','running','completed','failed')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (data_to > data_from)
);
create index if not exists strategy_lab_runs_workspace_created_idx
  on public.strategy_lab_runs(workspace_id, created_at desc);

create table if not exists public.strategy_lab_trades (
  id bigint generated always as identity primary key,
  workspace_id uuid not null,
  run_id uuid not null,
  strategy_key text not null,
  side text not null check (side in ('long','short')),
  regime text not null,
  signal_time timestamptz not null,
  entry_time timestamptz not null,
  exit_time timestamptz not null,
  entry_price numeric not null,
  stop_price numeric not null,
  target_price numeric not null,
  exit_price numeric not null,
  result_r numeric not null,
  exit_reason text not null,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, run_id)
    references public.strategy_lab_runs(workspace_id, id) on delete cascade,
  check (exit_time >= entry_time)
);
create index if not exists strategy_lab_trades_run_entry_idx
  on public.strategy_lab_trades(workspace_id, run_id, entry_time);
create index if not exists strategy_lab_trades_strategy_entry_idx
  on public.strategy_lab_trades(workspace_id, strategy_key, entry_time);

alter table public.strategy_lab_runs enable row level security;
alter table public.strategy_lab_trades enable row level security;

drop policy if exists strategy_lab_runs_member_select on public.strategy_lab_runs;
create policy strategy_lab_runs_member_select on public.strategy_lab_runs
  for select to authenticated
  using (exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = strategy_lab_runs.workspace_id
      and wm.user_id = auth.uid()
  ));

drop policy if exists strategy_lab_trades_member_select on public.strategy_lab_trades;
create policy strategy_lab_trades_member_select on public.strategy_lab_trades
  for select to authenticated
  using (exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = strategy_lab_trades.workspace_id
      and wm.user_id = auth.uid()
  ));

revoke all on public.strategy_lab_runs, public.strategy_lab_trades from anon, authenticated;
grant select on public.strategy_lab_runs, public.strategy_lab_trades to authenticated;
