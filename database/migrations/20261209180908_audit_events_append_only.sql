-- Immutable audit history for NEXUS Core.
-- Apply only to project zdztrcblgsfkhroupetd.
begin;

create or replace function private.prevent_audit_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_events is append-only'
    using errcode = '55000';
end;
$$;

revoke all on function private.prevent_audit_event_mutation() from public, anon, authenticated, service_role;

drop trigger if exists audit_events_append_only on public.audit_events;
create trigger audit_events_append_only
before update or delete on public.audit_events
for each row execute function private.prevent_audit_event_mutation();

comment on function private.prevent_audit_event_mutation() is
  'Rejects updates and deletes to preserve the immutable NEXUS audit trail.';

commit;
