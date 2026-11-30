-- NEXUS OS platform core: tenant-safe data, analytics, AI and automation metadata.
-- Apply only to Supabase project zdztrcblgsfkhroupetd (NEXUS-OS).
begin;

-- Keep the existing automatic-RLS event trigger, but prevent API roles from
-- invoking its SECURITY DEFINER function as an RPC endpoint.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated, service_role;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.create_workspace(p_name text, p_slug text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_workspace_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if p_name is null or length(trim(p_name)) not between 1 and 120 then
    raise exception 'workspace name must contain 1-120 characters' using errcode = '22023';
  end if;
  if p_slug is null or p_slug !~ '^[a-z0-9][a-z0-9-]{1,62}$' then
    raise exception 'workspace slug format is invalid' using errcode = '22023';
  end if;

  insert into public.workspaces(name, slug, created_by)
  values (trim(p_name), p_slug, v_user_id)
  returning id into v_workspace_id;

  insert into public.workspace_members(workspace_id, user_id, role)
  values (v_workspace_id, v_user_id, 'owner');

  insert into public.audit_events(workspace_id, actor_user_id, event_type, resource_type, resource_id)
  values (v_workspace_id, v_user_id, 'workspace.created', 'workspace', v_workspace_id::text);

  return v_workspace_id;
end;
$$;
revoke all on function private.create_workspace(text, text) from public, anon;
grant execute on function private.create_workspace(text, text) to authenticated;

create or replace function public.create_workspace(p_name text, p_slug text)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.create_workspace(p_name, p_slug);
$$;
revoke all on function public.create_workspace(text, text) from public, anon;
grant execute on function public.create_workspace(text, text) to authenticated;

create table if not exists public.data_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 160),
  source_type text not null check (length(source_type) between 1 and 80),
  status text not null default 'configured' check (status in ('configured','active','paused','error')),
  configuration jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name)
);

create table if not exists public.ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  data_source_id uuid references public.data_sources(id) on delete set null,
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed','cancelled')),
  started_at timestamptz,
  finished_at timestamptz,
  records_seen bigint not null default 0 check (records_seen >= 0),
  records_written bigint not null default 0 check (records_written >= 0),
  error_summary text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.datasets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  dataset_key text not null check (length(dataset_key) between 1 and 120),
  description text,
  schema_version integer not null default 1 check (schema_version > 0),
  provenance jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, dataset_key)
);

create table if not exists public.market_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  symbol text not null,
  asset_class text not null check (asset_class in ('fx','commodity','equity','crypto','index','other')),
  quote_currency text,
  display_name text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (workspace_id, symbol, asset_class)
);

create table if not exists public.market_observations (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  asset_id uuid not null references public.market_assets(id) on delete cascade,
  source_key text not null,
  observed_at timestamptz not null,
  ingested_at timestamptz not null default now(),
  price numeric(28,10) not null check (price >= 0),
  currency text,
  metadata jsonb not null default '{}'::jsonb,
  unique (workspace_id, asset_id, source_key, observed_at)
);

create table if not exists public.metric_snapshots (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  metric_key text not null,
  observed_at timestamptz not null,
  metric_value numeric(28,10),
  dimensions jsonb not null default '{}'::jsonb,
  provenance jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.model_registry (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  model_key text not null,
  version text not null,
  task_type text not null,
  artifact_uri text,
  metrics jsonb not null default '{}'::jsonb,
  status text not null default 'experimental' check (status in ('experimental','validated','active','retired')),
  created_at timestamptz not null default now(),
  unique (workspace_id, model_key, version)
);

create table if not exists public.model_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  model_id uuid references public.model_registry(id) on delete set null,
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed','cancelled')),
  parameters jsonb not null default '{}'::jsonb,
  evaluation_metrics jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  agent_key text not null,
  display_name text not null,
  policy jsonb not null default '{}'::jsonb,
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  unique (workspace_id, agent_key)
);

create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  agent_id uuid references public.agents(id) on delete set null,
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed','needs_approval','cancelled')),
  input_summary jsonb not null default '{}'::jsonb,
  output_summary jsonb not null default '{}'::jsonb,
  token_usage jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.workflows (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  workflow_key text not null,
  definition jsonb not null default '{}'::jsonb,
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, workflow_key)
);

create table if not exists public.workflow_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  workflow_id uuid references public.workflows(id) on delete set null,
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed','cancelled')),
  context jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  action_type text not null,
  action_payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired')),
  requested_by uuid references auth.users(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table if not exists public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  source_uri text,
  content_hash text,
  language text not null default 'und',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (workspace_id, content_hash)
);

create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  alert_key text not null,
  severity text not null default 'info' check (severity in ('info','warning','critical')),
  title text not null,
  body text,
  status text not null default 'open' check (status in ('open','acknowledged','resolved')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  recipient_user_id uuid references auth.users(id) on delete cascade,
  channel text not null default 'in_app',
  title text not null,
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_data_sources_workspace on public.data_sources(workspace_id, created_at desc);
create index if not exists idx_ingestion_runs_workspace on public.ingestion_runs(workspace_id, created_at desc);
create index if not exists idx_market_observations_asset_time on public.market_observations(workspace_id, asset_id, observed_at desc);
create index if not exists idx_metric_snapshots_key_time on public.metric_snapshots(workspace_id, metric_key, observed_at desc);
create index if not exists idx_agent_runs_workspace on public.agent_runs(workspace_id, created_at desc);
create index if not exists idx_workflow_runs_workspace on public.workflow_runs(workspace_id, created_at desc);
create index if not exists idx_approvals_workspace_status on public.approvals(workspace_id, status, requested_at desc);
create index if not exists idx_alerts_workspace_status on public.alerts(workspace_id, status, created_at desc);

-- Every tenant-owned table is RLS-protected. Client roles receive read-only access;
-- writes are reserved for trusted server-side workers until dedicated RPCs exist.
do $$
declare
  t text;
  tenant_tables text[] := array[
    'data_sources','ingestion_runs','datasets','market_assets','market_observations',
    'metric_snapshots','model_registry','model_runs','agents','agent_runs',
    'workflows','workflow_runs','approvals','knowledge_documents','alerts','notifications'
  ];
begin
  foreach t in array tenant_tables loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists workspace_member_select on public.%I', t);
    execute format(
      'create policy workspace_member_select on public.%I for select to authenticated using (exists (select 1 from public.workspace_members m where m.workspace_id = %I.workspace_id and m.user_id = (select auth.uid())))',
      t, t
    );
  end loop;
end $$;

revoke all on public.data_sources, public.ingestion_runs, public.datasets, public.market_assets,
  public.market_observations, public.metric_snapshots, public.model_registry, public.model_runs,
  public.agents, public.agent_runs, public.workflows, public.workflow_runs, public.approvals,
  public.knowledge_documents, public.alerts, public.notifications
from anon, authenticated;

grant select on public.data_sources, public.ingestion_runs, public.datasets, public.market_assets,
  public.market_observations, public.metric_snapshots, public.model_registry, public.model_runs,
  public.agents, public.agent_runs, public.workflows, public.workflow_runs, public.approvals,
  public.knowledge_documents, public.alerts, public.notifications to authenticated;

grant all on public.data_sources, public.ingestion_runs, public.datasets, public.market_assets,
  public.market_observations, public.metric_snapshots, public.model_registry, public.model_runs,
  public.agents, public.agent_runs, public.workflows, public.workflow_runs, public.approvals,
  public.knowledge_documents, public.alerts, public.notifications to service_role;
grant usage, select on all sequences in schema public to service_role;

commit;
