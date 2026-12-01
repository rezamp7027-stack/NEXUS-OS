-- Persist reproducible strategy backtest runs and individual simulated trade legs.
-- Idempotent schema reconciliation plus atomic user-scoped result persistence.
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


-- Persist one backtest and all its trade legs atomically under the caller's JWT.
-- SECURITY INVOKER is intentional: RLS remains active for the authenticated caller.
create or replace function public.create_strategy_backtest(
  p_workspace_id uuid,
  p_run jsonb,
  p_trades jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_run_id uuid;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_run is null or jsonb_typeof(p_run) <> 'object' then
    raise exception 'workspace and run metadata are required' using errcode = '22023';
  end if;
  if p_trades is null or jsonb_typeof(p_trades) <> 'array'
     or jsonb_array_length(p_trades) > 10000 then
    raise exception 'trades must be an array of at most 10000 rows' using errcode = '22023';
  end if;

  select m.role into v_role
  from public.workspace_members as m
  where m.workspace_id = p_workspace_id and m.user_id = v_user_id;

  if not found or v_role not in ('owner', 'admin', 'analyst') then
    raise exception 'workspace membership does not permit backtest writes'
      using errcode = '42501';
  end if;

  insert into public.strategy_backtest_runs (
    workspace_id, strategy_key, symbol, entry_timeframe, structure_timeframe,
    data_source, quote_basis, data_from, data_to, parameters, metrics, status, created_by
  )
  values (
    p_workspace_id,
    p_run->>'strategy_key',
    p_run->>'symbol',
    p_run->>'entry_timeframe',
    p_run->>'structure_timeframe',
    p_run->>'data_source',
    coalesce(p_run->>'quote_basis', 'unknown'),
    (p_run->>'data_from')::timestamptz,
    (p_run->>'data_to')::timestamptz,
    coalesce(p_run->'parameters', '{}'::jsonb),
    coalesce(p_run->'metrics', '{}'::jsonb),
    'completed',
    v_user_id
  )
  returning id into v_run_id;

  insert into public.strategy_backtest_trades (
    workspace_id, backtest_run_id, setup_id, side, leg, signal_time, entry_time,
    exit_time, entry_price, stop_price, target_price, exit_price, result_r,
    result_price, exit_reason, sweep_level, pinbar_time, confirmation_time
  )
  select
    p_workspace_id, v_run_id, x.setup_id, x.side, x.leg, x.signal_time, x.entry_time,
    x.exit_time, x.entry_price, x.stop_price, x.target_price, x.exit_price, x.result_r,
    x.result_price, x.exit_reason, x.sweep_level, x.pinbar_time, x.confirmation_time
  from jsonb_to_recordset(p_trades) as x(
    setup_id bigint,
    side text,
    leg smallint,
    signal_time timestamptz,
    entry_time timestamptz,
    exit_time timestamptz,
    entry_price numeric,
    stop_price numeric,
    target_price numeric,
    exit_price numeric,
    result_r numeric,
    result_price numeric,
    exit_reason text,
    sweep_level numeric,
    pinbar_time timestamptz,
    confirmation_time timestamptz
  );

  return v_run_id;
end;
$function$;

revoke all on function public.create_strategy_backtest(uuid, jsonb, jsonb)
  from public, anon;
grant execute on function public.create_strategy_backtest(uuid, jsonb, jsonb)
  to authenticated;

commit;
