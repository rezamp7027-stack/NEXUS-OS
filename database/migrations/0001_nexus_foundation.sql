-- NEXUS OS foundational schema
-- Apply only to the verified NEXUS OS Supabase project (never to legacy Crash).
begin;

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','admin','analyst','viewer')),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.system_settings (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  setting_key text not null check (length(setting_key) between 1 and 120),
  setting_value jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, setting_key)
);

create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (length(event_type) between 1 and 160),
  resource_type text,
  resource_id text,
  event_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_workspace_members_user on public.workspace_members(user_id);
create index if not exists idx_audit_events_workspace_created on public.audit_events(workspace_id, created_at desc);

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.system_settings enable row level security;
alter table public.audit_events enable row level security;

-- A signed-in user may create a workspace only as its recorded creator.
drop policy if exists workspaces_select_member on public.workspaces;
create policy workspaces_select_member on public.workspaces
for select to authenticated
using (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = id and m.user_id = (select auth.uid())
));

drop policy if exists workspaces_insert_creator on public.workspaces;
create policy workspaces_insert_creator on public.workspaces
for insert to authenticated
with check (created_by = (select auth.uid()));

-- Bootstrap the creator as owner; a user may only add themselves to a workspace
-- they created. Further member administration is reserved for a trusted backend.
drop policy if exists workspace_members_select_self on public.workspace_members;
create policy workspace_members_select_self on public.workspace_members
for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists workspace_members_insert_creator_self on public.workspace_members;
create policy workspace_members_insert_creator_self on public.workspace_members
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and role = 'owner'
  and exists (
    select 1 from public.workspaces w
    where w.id = workspace_id and w.created_by = (select auth.uid())
  )
);

drop policy if exists system_settings_select_member on public.system_settings;
create policy system_settings_select_member on public.system_settings
for select to authenticated
using (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = workspace_id and m.user_id = (select auth.uid())
));

drop policy if exists audit_events_select_member on public.audit_events;
create policy audit_events_select_member on public.audit_events
for select to authenticated
using (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = workspace_id and m.user_id = (select auth.uid())
));

drop policy if exists audit_events_insert_actor on public.audit_events;
create policy audit_events_insert_actor on public.audit_events
for insert to authenticated
with check (
  actor_user_id = (select auth.uid())
  and exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace_id and m.user_id = (select auth.uid())
  )
);

-- No direct client-side writes to settings or updates/deletes to audit history.
grant select, insert on public.workspaces to authenticated;
grant select, insert on public.workspace_members to authenticated;
grant select on public.system_settings to authenticated;
grant select, insert on public.audit_events to authenticated;

commit;
