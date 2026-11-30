-- Enforce tenant consistency across related records and tighten sensitive reads.
begin;

alter table public.data_sources add constraint uq_data_sources_workspace_id_id unique (workspace_id, id);
alter table public.market_assets add constraint uq_market_assets_workspace_id_id unique (workspace_id, id);
alter table public.model_registry add constraint uq_model_registry_workspace_id_id unique (workspace_id, id);
alter table public.agents add constraint uq_agents_workspace_id_id unique (workspace_id, id);
alter table public.workflows add constraint uq_workflows_workspace_id_id unique (workspace_id, id);

alter table public.ingestion_runs drop constraint if exists ingestion_runs_data_source_id_fkey;
alter table public.ingestion_runs add constraint fk_ingestion_runs_source_tenant
  foreign key (workspace_id, data_source_id)
  references public.data_sources(workspace_id, id) on delete restrict;

alter table public.market_observations drop constraint if exists market_observations_asset_id_fkey;
alter table public.market_observations add constraint fk_market_observations_asset_tenant
  foreign key (workspace_id, asset_id)
  references public.market_assets(workspace_id, id) on delete cascade;

alter table public.model_runs drop constraint if exists model_runs_model_id_fkey;
alter table public.model_runs add constraint fk_model_runs_model_tenant
  foreign key (workspace_id, model_id)
  references public.model_registry(workspace_id, id) on delete restrict;

alter table public.agent_runs drop constraint if exists agent_runs_agent_id_fkey;
alter table public.agent_runs add constraint fk_agent_runs_agent_tenant
  foreign key (workspace_id, agent_id)
  references public.agents(workspace_id, id) on delete restrict;

alter table public.workflow_runs drop constraint if exists workflow_runs_workflow_id_fkey;
alter table public.workflow_runs add constraint fk_workflow_runs_workflow_tenant
  foreign key (workspace_id, workflow_id)
  references public.workflows(workspace_id, id) on delete restrict;

create index if not exists idx_ingestion_runs_source_tenant on public.ingestion_runs(workspace_id, data_source_id);
create index if not exists idx_market_observations_asset_tenant on public.market_observations(workspace_id, asset_id);
create index if not exists idx_model_runs_model_tenant on public.model_runs(workspace_id, model_id);
create index if not exists idx_agent_runs_agent_tenant on public.agent_runs(workspace_id, agent_id);
create index if not exists idx_workflow_runs_workflow_tenant on public.workflow_runs(workspace_id, workflow_id);

-- Workspace settings and audit records are restricted to owners/admins.
drop policy if exists system_settings_select_member on public.system_settings;
create policy system_settings_select_admin on public.system_settings
for select to authenticated
using (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = system_settings.workspace_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner','admin')
));

drop policy if exists audit_events_select_member on public.audit_events;
create policy audit_events_select_admin on public.audit_events
for select to authenticated
using (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = audit_events.workspace_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner','admin')
));

-- Approval payloads may contain sensitive operational context.
drop policy if exists workspace_member_select on public.approvals;
create policy approval_select_admin on public.approvals
for select to authenticated
using (exists (
  select 1 from public.workspace_members m
  where m.workspace_id = approvals.workspace_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner','admin')
));

-- Notifications are visible only to their intended recipient (or workspace admins).
drop policy if exists workspace_member_select on public.notifications;
create policy notification_select_recipient_or_admin on public.notifications
for select to authenticated
using (
  (recipient_user_id is null and exists (
    select 1 from public.workspace_members m
    where m.workspace_id = notifications.workspace_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner','admin')
  ))
  or recipient_user_id = (select auth.uid())
);

commit;
