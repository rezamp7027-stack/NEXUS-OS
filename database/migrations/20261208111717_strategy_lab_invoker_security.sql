-- Move strategy-lab persistence behind explicit RLS insert policies.
-- The RPC no longer needs SECURITY DEFINER: authenticated callers receive only
-- INSERT privilege, and RLS enforces creator identity plus analyst membership.

drop policy if exists strategy_lab_runs_insert_analyst on public.strategy_lab_runs;
create policy strategy_lab_runs_insert_analyst
  on public.strategy_lab_runs
  for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1
      from public.workspace_members wm
      where wm.workspace_id = strategy_lab_runs.workspace_id
        and wm.user_id = (select auth.uid())
        and wm.role in ('owner', 'admin', 'analyst')
    )
  );

drop policy if exists strategy_lab_trades_insert_analyst on public.strategy_lab_trades;
create policy strategy_lab_trades_insert_analyst
  on public.strategy_lab_trades
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.workspace_members wm
      where wm.workspace_id = strategy_lab_trades.workspace_id
        and wm.user_id = (select auth.uid())
        and wm.role in ('owner', 'admin', 'analyst')
    )
  );

grant insert on public.strategy_lab_runs, public.strategy_lab_trades to authenticated;

alter function public.create_strategy_lab_run(uuid, jsonb, jsonb) security invoker;
alter function public.create_strategy_lab_run(uuid, jsonb, jsonb) set search_path = '';

revoke all on function public.create_strategy_lab_run(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.create_strategy_lab_run(uuid, jsonb, jsonb) to authenticated, service_role;
