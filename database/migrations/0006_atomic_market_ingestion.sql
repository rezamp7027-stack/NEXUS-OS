-- Make market CSV ingestion atomic at the database boundary.
-- The Edge Function validates the user JWT and passes the verified user ID.
-- This RPC re-checks membership and performs all durable writes in one transaction.
begin;

create or replace function public.nexus_ingest_market_observations(
  p_workspace_id uuid,
  p_user_id uuid,
  p_source_key text,
  p_observations jsonb,
  p_records_seen integer,
  p_records_deduplicated integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member_role text;
  v_source_id uuid;
  v_run_id uuid;
  v_records_written bigint := 0;
  v_now timestamptz := now();
begin
  if p_workspace_id is null or p_user_id is null then
    raise exception 'workspace and user are required' using errcode = '22023';
  end if;
  if p_source_key is null or p_source_key !~ '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$' then
    raise exception 'source key is invalid' using errcode = '22023';
  end if;
  if p_observations is null or jsonb_typeof(p_observations) <> 'array'
     or jsonb_array_length(p_observations) not between 1 and 1000 then
    raise exception 'observations must contain 1-1000 rows' using errcode = '22023';
  end if;
  if p_records_seen is null or p_records_deduplicated is null
     or p_records_seen < jsonb_array_length(p_observations)
     or p_records_deduplicated <> p_records_seen - jsonb_array_length(p_observations) then
    raise exception 'record counts are inconsistent' using errcode = '22023';
  end if;

  select m.role into v_member_role
  from public.workspace_members as m
  where m.workspace_id = p_workspace_id and m.user_id = p_user_id;

  if not found or v_member_role not in ('owner', 'admin', 'analyst') then
    raise exception 'workspace membership does not permit ingestion' using errcode = '42501';
  end if;

  insert into public.data_sources (
    workspace_id, name, source_type, status, configuration, created_by, updated_at
  )
  values (
    p_workspace_id,
    p_source_key,
    'manual_csv',
    'active',
    jsonb_build_object('ingestion_mode', 'csv_upload', 'last_imported_at', v_now),
    p_user_id,
    v_now
  )
  on conflict (workspace_id, name) do update
    set status = 'active',
        configuration = excluded.configuration,
        updated_at = excluded.updated_at
  returning id into v_source_id;

  insert into public.ingestion_runs (
    workspace_id, data_source_id, status, started_at, records_seen, metadata
  )
  values (
    p_workspace_id,
    v_source_id,
    'running',
    v_now,
    p_records_seen,
    jsonb_build_object(
      'source_key', p_source_key,
      'format', 'csv',
      'deduplicated', p_records_deduplicated,
      'atomic_write', true
    )
  )
  returning id into v_run_id;

  -- This nested block is a savepoint: a failed asset/observation write is rolled
  -- back completely, while the ingestion run is retained and marked failed.
  begin
    insert into public.market_assets (
      workspace_id, symbol, asset_class, quote_currency, metadata
    )
    select distinct on (x.symbol, x.asset_class)
      p_workspace_id,
      x.symbol,
      x.asset_class,
      x.currency,
      jsonb_build_object('source_key', p_source_key)
    from jsonb_to_recordset(p_observations) as x(
      symbol text,
      asset_class text,
      currency text,
      price numeric,
      observed_at timestamptz,
      retrieved_at timestamptz,
      source_uri text,
      license text,
      checksum text,
      metadata jsonb
    )
    order by x.symbol, x.asset_class, x.retrieved_at desc
    on conflict (workspace_id, symbol, asset_class) do update
      set quote_currency = excluded.quote_currency,
          metadata = excluded.metadata;

    insert into public.market_observations (
      workspace_id, asset_id, source_key, observed_at, price, currency, metadata
    )
    select
      p_workspace_id,
      a.id,
      p_source_key,
      x.observed_at,
      x.price,
      x.currency,
      coalesce(x.metadata, '{}'::jsonb) || jsonb_build_object(
        'retrieved_at', x.retrieved_at,
        'source_uri', x.source_uri,
        'license', x.license,
        'checksum', x.checksum
      )
    from jsonb_to_recordset(p_observations) as x(
      symbol text,
      asset_class text,
      currency text,
      price numeric,
      observed_at timestamptz,
      retrieved_at timestamptz,
      source_uri text,
      license text,
      checksum text,
      metadata jsonb
    )
    join public.market_assets as a
      on a.workspace_id = p_workspace_id
     and a.symbol = x.symbol
     and a.asset_class = x.asset_class
    on conflict (workspace_id, asset_id, source_key, observed_at) do update
      set price = excluded.price,
          currency = excluded.currency,
          metadata = excluded.metadata,
          ingested_at = v_now;

    get diagnostics v_records_written = row_count;

    update public.ingestion_runs
    set status = 'succeeded',
        finished_at = now(),
        records_written = v_records_written
    where id = v_run_id;

    return jsonb_build_object(
      'status', 'succeeded',
      'ingestion_run_id', v_run_id,
      'records_seen', p_records_seen,
      'records_deduplicated', p_records_deduplicated,
      'records_written', v_records_written
    );
  exception when others then
    update public.ingestion_runs
    set status = 'failed',
        finished_at = now(),
        error_summary = 'Atomic ingestion transaction failed.'
    where id = v_run_id;

    return jsonb_build_object(
      'status', 'failed',
      'ingestion_run_id', v_run_id,
      'records_seen', p_records_seen,
      'records_deduplicated', p_records_deduplicated,
      'records_written', 0,
      'error', 'Atomic ingestion transaction failed.'
    );
  end;
end;
$$;

revoke all on function public.nexus_ingest_market_observations(uuid, uuid, text, jsonb, integer, integer)
  from public, anon, authenticated;
grant execute on function public.nexus_ingest_market_observations(uuid, uuid, text, jsonb, integer, integer)
  to service_role;

commit;
