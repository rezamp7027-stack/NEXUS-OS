-- Run against the NEXUS test database inside a transaction; always roll back.
begin;

do $$
declare
  v_workspace_id uuid;
  v_event_id bigint;
  v_update_blocked boolean := false;
  v_delete_blocked boolean := false;
begin
  select id into v_workspace_id from public.workspaces order by created_at limit 1;
  if v_workspace_id is null then
    raise exception 'workspace fixture required for audit immutability test';
  end if;

  insert into public.audit_events(workspace_id, event_type, resource_type)
  values (v_workspace_id, 'test.audit_immutability', 'test')
  returning id into v_event_id;

  begin
    update public.audit_events set event_type = 'test.mutated' where id = v_event_id;
  exception when sqlstate '55000' then
    v_update_blocked := true;
  end;

  begin
    delete from public.audit_events where id = v_event_id;
  exception when sqlstate '55000' then
    v_delete_blocked := true;
  end;

  if not v_update_blocked or not v_delete_blocked then
    raise exception 'audit immutability trigger did not block both mutation paths';
  end if;
end;
$$;

rollback;
