-- NEXUS OS security refinement and foreign-key indexes.
-- Keep privileged workspace provisioning outside the exposed API schema.
begin;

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

create index if not exists idx_agent_runs_agent_id on public.agent_runs(agent_id);
create index if not exists idx_approvals_requested_by on public.approvals(requested_by);
create index if not exists idx_approvals_reviewed_by on public.approvals(reviewed_by);
create index if not exists idx_audit_events_actor_user on public.audit_events(actor_user_id);
create index if not exists idx_data_sources_created_by on public.data_sources(created_by);
create index if not exists idx_ingestion_runs_data_source on public.ingestion_runs(data_source_id);
create index if not exists idx_market_observations_asset_id on public.market_observations(asset_id);
create index if not exists idx_model_runs_model_id on public.model_runs(model_id);
create index if not exists idx_model_runs_workspace_id on public.model_runs(workspace_id);
create index if not exists idx_notifications_recipient_user on public.notifications(recipient_user_id);
create index if not exists idx_notifications_workspace_id on public.notifications(workspace_id);
create index if not exists idx_system_settings_updated_by on public.system_settings(updated_by);
create index if not exists idx_workspaces_created_by on public.workspaces(created_by);
create index if not exists idx_workflow_runs_workflow_id on public.workflow_runs(workflow_id);

commit;
