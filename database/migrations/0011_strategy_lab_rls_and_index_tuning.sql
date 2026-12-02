-- Reduce per-row auth function evaluation in strategy-lab RLS policies and cover the creator FK.
create index if not exists strategy_lab_runs_created_by_idx
  on public.strategy_lab_runs(created_by)
  where created_by is not null;

drop policy if exists strategy_lab_runs_member_select on public.strategy_lab_runs;
create policy strategy_lab_runs_member_select on public.strategy_lab_runs
  for select to authenticated
  using (exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = strategy_lab_runs.workspace_id
      and wm.user_id = (select auth.uid())
  ));

drop policy if exists strategy_lab_trades_member_select on public.strategy_lab_trades;
create policy strategy_lab_trades_member_select on public.strategy_lab_trades
  for select to authenticated
  using (exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = strategy_lab_trades.workspace_id
      and wm.user_id = (select auth.uid())
  ));
