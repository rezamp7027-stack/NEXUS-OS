-- Run with a database owner in a non-production test transaction or CI database.
-- This verifies the Strategy Lab RPC security contract without creating test data.
do $$
declare
  v_function regprocedure := 'public.create_strategy_lab_run(uuid,jsonb,jsonb)'::regprocedure;
  v_is_definer boolean;
  v_config text;
begin
  select p.prosecdef, array_to_string(p.proconfig, ',')
    into v_is_definer, v_config
  from pg_proc p
  where p.oid = v_function;

  if v_is_definer then
    raise exception 'create_strategy_lab_run must be SECURITY INVOKER';
  end if;
  if coalesce(v_config, '') not like '%search_path=""%' then
    raise exception 'create_strategy_lab_run must use an empty search_path';
  end if;
  if not has_function_privilege('authenticated', v_function, 'EXECUTE') then
    raise exception 'authenticated must be able to execute the RPC';
  end if;
  if has_function_privilege('anon', v_function, 'EXECUTE') then
    raise exception 'anon must not be able to execute the RPC';
  end if;
  if not has_table_privilege('authenticated', 'public.strategy_lab_runs', 'INSERT')
     or not has_table_privilege('authenticated', 'public.strategy_lab_trades', 'INSERT') then
    raise exception 'authenticated INSERT grants are required for RLS-governed writes';
  end if;
  if has_table_privilege('anon', 'public.strategy_lab_runs', 'INSERT')
     or has_table_privilege('anon', 'public.strategy_lab_trades', 'INSERT') then
    raise exception 'anon must not have Strategy Lab INSERT privileges';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'strategy_lab_runs'
      and policyname = 'strategy_lab_runs_insert_analyst'
      and cmd = 'INSERT'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'strategy_lab_trades'
      and policyname = 'strategy_lab_trades_insert_analyst'
      and cmd = 'INSERT'
  ) then
    raise exception 'workspace-role INSERT policies are missing';
  end if;
end;
$$;
