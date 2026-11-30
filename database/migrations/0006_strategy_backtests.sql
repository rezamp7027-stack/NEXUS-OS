-- Persist reproducible strategy backtest runs and individual simulated trade legs.
-- Raw OHLC datasets remain in the research data store; Supabase stores metadata and results.
begin;

create table if not exists public.strategy_backtest_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  strategy_key text not null check (length(strategy_key) between 1 and 120),
  symbol text not null check (symbol = upper(symbol) and length(symbol) between 3 and 32),
  entry_timeframe text not null check (entry_timeframe in ('1m','5m','15m','30m','1h','4h','1d')),
  structure_timeframe text not null check (structure_timeframe in ('1m','5m','15m','30m','1h','4h','1d')),
  data_source text not null check (length(data_source) between 1 and 240),
  quote_basis text not null default 'unknown'
    check (quote_basis in ('bid_ask','reference_ohlc','synthetic_spread','unknown')),
  data_from timestamptz not null,
  data_to timestamptz not null,
  parameters jsonb not null default '{}'::jsonb,
  metrics jsonb not null default '{}'::jsonb,
  status text not null default 'completed'
    check (status in ('queued','running','completed','failed')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint strategy_backtest_runs_valid_range check (data_to > data_from),
  constraint uq_strategy_backtest_runs_workspace_id unique (workspace_id, id)
);

create table if not exists public.strategy_backtest_trades (
  id bigint generated always as identity primary key,
  workspace_id uuid not null,
  backtest_run_id uuid not null,
  setup_id bigint not null check (setup_id > 0),
  side text not null check (side in ('long','short')),
  leg smallint not null check (leg between 1 and 3),
  signal_time timestamptz not null,
  entry_time timestamptz not null,
  exit_time timestamptz not null,
  entry_price numeric(20,8) not null,
  stop_price numeric(20,8) not null,
  target_price numeric(20,8) not null,
  exit_price numeric(20,8) not null,
  result_r numeric(20,8) not null,
  result_price numeric(20,8) not null,
  exit_reason text not null check (length(exit_reason) between 1 and 40),
  sweep_level numeric(20,8) not null,
  pinbar_time timestamptz not null,
  confirmation_time timestamptz not null,
  created_at timestamptz not null default now(),
  constraint fk_strategy_backtest_trades_run_tenant
    foreign key (workspace_id, backtest_run_id)
    references public.strategy_backtest_runs(workspace_id, id) on delete cascade,
  constraint uq_strategy_backtest_trade_leg unique (workspace_id, backtest_run_id, setup_id, leg),
  constraint strategy_backtest_trade_time_order
    check (signal_time <= pinbar_time and pinbar_time <= confirmation_time
      and confirmation_time < entry_time and entry_time <= exit_time)
);

create index if not exists idx_strategy_backtest_runs_workspace_created
  on public.strategy_backtest_runs(workspace_id, created_at desc);
create index if not exists idx_strategy_backtest_runs_symbol_period
  on public.strategy_backtest_runs(workspace_id, symbol, data_from desc);
create index if not exists idx_strategy_backtest_trades_run
  on public.strategy_backtest_trades(workspace_id, backtest_run_id);
create index if not exists idx_strategy_backtest_trades_entry
  on public.strategy_backtest_trades(workspace_id, entry_time desc);

alter table public.strategy_backtest_runs enable row level security;
alter table public.strategy_backtest_trades enable row level security;

revoke all on public.strategy_backtest_runs, public.strategy_backtest_trades from public, anon, authenticated;
grant select, insert, update, delete on public.strategy_backtest_runs to authenticated;
grant select, insert, update, delete on public.strategy_backtest_trades to authenticated;
grant usage, select on sequence public.strategy_backtest_trades_id_seq to authenticated;

drop policy if exists strategy_backtest_runs_select_member on public.strategy_backtest_runs;
create policy strategy_backtest_runs_select_member on public.strategy_backtest_runs
for select to authenticated
using (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = strategy_backtest_runs.workspace_id
    and m.user_id = (select auth.uid())
));

drop policy if exists strategy_backtest_runs_insert_analyst on public.strategy_backtest_runs;
create policy strategy_backtest_runs_insert_analyst on public.strategy_backtest_runs
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and exists (
    select 1 from public.workspace_members m
    where m.workspace_id = strategy_backtest_runs.workspace_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner','admin','analyst')
  )
);

drop policy if exists strategy_backtest_runs_update_admin on public.strategy_backtest_runs;
create policy strategy_backtest_runs_update_admin on public.strategy_backtest_runs
for update to authenticated
using (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = strategy_backtest_runs.workspace_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner','admin','analyst')
))
with check (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = strategy_backtest_runs.workspace_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner','admin','analyst')
));

drop policy if exists strategy_backtest_runs_delete_admin on public.strategy_backtest_runs;
create policy strategy_backtest_runs_delete_admin on public.strategy_backtest_runs
for delete to authenticated
using (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = strategy_backtest_runs.workspace_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner','admin')
));

drop policy if exists strategy_backtest_trades_select_member on public.strategy_backtest_trades;
create policy strategy_backtest_trades_select_member on public.strategy_backtest_trades
for select to authenticated
using (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = strategy_backtest_trades.workspace_id
    and m.user_id = (select auth.uid())
));

drop policy if exists strategy_backtest_trades_insert_analyst on public.strategy_backtest_trades;
create policy strategy_backtest_trades_insert_analyst on public.strategy_backtest_trades
for insert to authenticated
with check (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = strategy_backtest_trades.workspace_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner','admin','analyst')
));

drop policy if exists strategy_backtest_trades_update_analyst on public.strategy_backtest_trades;
create policy strategy_backtest_trades_update_analyst on public.strategy_backtest_trades
for update to authenticated
using (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = strategy_backtest_trades.workspace_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner','admin','analyst')
))
with check (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = strategy_backtest_trades.workspace_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner','admin','analyst')
));

drop policy if exists strategy_backtest_trades_delete_admin on public.strategy_backtest_trades;
create policy strategy_backtest_trades_delete_admin on public.strategy_backtest_trades
for delete to authenticated
using (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = strategy_backtest_trades.workspace_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner','admin')
));

commit;
