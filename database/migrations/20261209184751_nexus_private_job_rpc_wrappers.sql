-- Keep privileged job lifecycle logic in a non-exposed schema; public RPCs are invoker wrappers.
begin;

alter function public.nexus_enqueue_job(uuid,text,jsonb,text,uuid) set schema private;
alter function public.nexus_cancel_job(uuid) set schema private;
alter function public.nexus_retry_job(uuid) set schema private;

revoke all on function private.nexus_enqueue_job(uuid,text,jsonb,text,uuid) from public,anon,service_role;
revoke all on function private.nexus_cancel_job(uuid) from public,anon,service_role;
revoke all on function private.nexus_retry_job(uuid) from public,anon,service_role;
grant usage on schema private to authenticated;
grant execute on function private.nexus_enqueue_job(uuid,text,jsonb,text,uuid) to authenticated;
grant execute on function private.nexus_cancel_job(uuid) to authenticated;
grant execute on function private.nexus_retry_job(uuid) to authenticated;

create function public.nexus_enqueue_job(
 p_workspace_id uuid,p_job_type text,p_payload jsonb default '{}'::jsonb,
 p_idempotency_key text default null,p_request_id uuid default null
)
returns public.nexus_jobs language sql security invoker set search_path = '' as $$
 select private.nexus_enqueue_job(p_workspace_id,p_job_type,p_payload,p_idempotency_key,p_request_id);
$$;
revoke all on function public.nexus_enqueue_job(uuid,text,jsonb,text,uuid) from public,anon;
grant execute on function public.nexus_enqueue_job(uuid,text,jsonb,text,uuid) to authenticated;

create function public.nexus_cancel_job(p_job_id uuid)
returns public.nexus_jobs language sql security invoker set search_path = '' as $$
 select private.nexus_cancel_job(p_job_id);
$$;
revoke all on function public.nexus_cancel_job(uuid) from public,anon;
grant execute on function public.nexus_cancel_job(uuid) to authenticated;

create function public.nexus_retry_job(p_job_id uuid)
returns public.nexus_jobs language sql security invoker set search_path = '' as $$
 select private.nexus_retry_job(p_job_id);
$$;
revoke all on function public.nexus_retry_job(uuid) from public,anon;
grant execute on function public.nexus_retry_job(uuid) to authenticated;

commit;