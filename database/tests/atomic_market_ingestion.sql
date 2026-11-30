-- Integration test for the atomic market-ingestion RPC.
-- Run against a disposable/local NEXUS database with migrations 0001-0006 applied.
-- The entire fixture is rolled back; no Auth user or workspace is retained.
begin;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_sso_user, is_anonymous
) values (
  '00000000-0000-4000-8000-000000000011',
  'authenticated', 'authenticated', 'nexus-atomic-test@example.invalid', '',
  now(), '{}'::jsonb, '{}'::jsonb, now(), now(), false, false
);

insert into public.workspaces (id, name, slug, created_by)
values (
  '00000000-0000-4000-8000-000000000012',
  'NEXUS Atomic Test', 'nexus-atomic-test',
  '00000000-0000-4000-8000-000000000011'
);

insert into public.workspace_members (workspace_id, user_id, role)
values (
  '00000000-0000-4000-8000-000000000012',
  '00000000-0000-4000-8000-000000000011',
  'owner'
);

do $$
declare
  v_success jsonb;
  v_failure jsonb;
begin
  v_success := public.nexus_ingest_market_observations(
    '00000000-0000-4000-8000-000000000012',
    '00000000-0000-4000-8000-000000000011',
    'atomic-success',
    '[{"symbol":"ATOMIC-1","asset_class":"other","currency":"USD","price":"12.34","observed_at":"2026-01-01T00:00:00Z","retrieved_at":"2026-01-01T00:01:00Z","metadata":{"test":true}}]'::jsonb,
    1, 0
  );
  if v_success->>'status' <> 'succeeded' or (v_success->>'records_written')::integer <> 1 then
    raise exception 'expected successful atomic ingestion, got %', v_success;
  end if;

  v_failure := public.nexus_ingest_market_observations(
    '00000000-0000-4000-8000-000000000012',
    '00000000-0000-4000-8000-000000000011',
    'atomic-failure',
    '[{"symbol":"ATOMIC-2","asset_class":"invalid-class","currency":"USD","price":"1","observed_at":"2026-01-01T00:00:00Z","retrieved_at":"2026-01-01T00:01:00Z"}]'::jsonb,
    1, 0
  );
  if v_failure->>'status' <> 'failed' then
    raise exception 'expected failed atomic ingestion, got %', v_failure;
  end if;
  if exists (
    select 1 from public.market_assets
    where workspace_id = '00000000-0000-4000-8000-000000000012'
      and symbol = 'ATOMIC-2'
  ) then
    raise exception 'failed ingestion left a partial asset row';
  end if;
  if not exists (
    select 1 from public.ingestion_runs
    where workspace_id = '00000000-0000-4000-8000-000000000012'
      and status = 'failed'
      and metadata->>'source_key' = 'atomic-failure'
  ) then
    raise exception 'failed ingestion run was not retained';
  end if;
end
$$;

rollback;
