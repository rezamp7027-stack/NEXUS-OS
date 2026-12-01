-- Authenticated atomic persistence for strategy-lab research runs.
create or replace function public.create_strategy_lab_run(
  p_workspace_id uuid,
  p_run jsonb,
  p_trades jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_run_id uuid;
  v_role text;
  v_count integer;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  select wm.role into v_role
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id and wm.user_id = v_user_id;
  if v_role is null or v_role not in ('owner','admin','analyst') then
    raise exception 'analyst workspace membership required' using errcode = '42501';
  end if;
  if jsonb_typeof(p_run) <> 'object' or jsonb_typeof(p_trades) <> 'array' then
    raise exception 'invalid run or trades payload' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_trades);
  if v_count > 20000 then
    raise exception 'trade payload exceeds 20000 rows' using errcode = '22023';
  end if;

  insert into public.strategy_lab_runs (
    workspace_id, strategy_key, symbol, entry_timeframe, structure_timeframe,
    data_from, data_to, data_source, quote_basis, parameters, metrics, status, created_by
  ) values (
    p_workspace_id,
    coalesce(p_run->>'strategy_key','xauusd_strategy_selector'),
    upper(coalesce(p_run->>'symbol','XAUUSD')),
    coalesce(p_run->>'entry_timeframe','5m'),
    coalesce(p_run->>'structure_timeframe','1h'),
    (p_run->>'data_from')::timestamptz,
    (p_run->>'data_to')::timestamptz,
    coalesce(p_run->>'data_source','Deepnote research'),
    coalesce(p_run->>'quote_basis','synthetic_spread'),
    coalesce(p_run->'parameters','{}'::jsonb),
    coalesce(p_run->'metrics','{}'::jsonb),
    'completed', v_user_id
  ) returning id into v_run_id;

  insert into public.strategy_lab_trades (
    workspace_id, run_id, strategy_key, side, regime, signal_time, entry_time,
    exit_time, entry_price, stop_price, target_price, exit_price, result_r, exit_reason
  )
  select
    p_workspace_id, v_run_id, x.strategy_key, x.side, coalesce(x.regime,'unknown'),
    x.signal_time::timestamptz, x.entry_time::timestamptz, x.exit_time::timestamptz,
    x.entry_price::numeric, x.stop_price::numeric, x.target_price::numeric,
    x.exit_price::numeric, x.result_r::numeric, x.exit_reason
  from jsonb_to_recordset(p_trades) as x(
    strategy_key text, side text, regime text, signal_time text, entry_time text,
    exit_time text, entry_price numeric, stop_price numeric, target_price numeric,
    exit_price numeric, result_r numeric, exit_reason text
  );
  return v_run_id;
end;
$$;
revoke all on function public.create_strategy_lab_run(uuid,jsonb,jsonb) from public, anon;
grant execute on function public.create_strategy_lab_run(uuid,jsonb,jsonb) to authenticated;
