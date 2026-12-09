-- NEXUS queue hardening: race-safe idempotency and accurate cancellation events.
begin;
create or replace function public.nexus_enqueue_job(
 p_workspace_id uuid,p_job_type text,p_payload jsonb default '{}'::jsonb,
 p_idempotency_key text default null,p_request_id uuid default null
)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid:=auth.uid(); v_role text; v_type private.nexus_job_types%rowtype;
 v_job public.nexus_jobs%rowtype; v_message_id bigint;
begin
 if v_user_id is null then raise exception 'authentication required' using errcode='28000'; end if;
 if p_workspace_id is null or p_job_type is null then raise exception 'workspace and job type are required' using errcode='22023'; end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>65536 then
  raise exception 'payload must be a JSON object no larger than 64 KiB' using errcode='22023'; end if;
 if p_idempotency_key is not null and length(p_idempotency_key) not between 1 and 128 then
  raise exception 'idempotency key length must be between 1 and 128' using errcode='22023'; end if;
 select wm.role into v_role from public.workspace_members wm where wm.workspace_id=p_workspace_id and wm.user_id=v_user_id;
 if v_role is null then raise exception 'workspace membership required' using errcode='42501'; end if;
 select * into v_type from private.nexus_job_types jt where jt.job_type=p_job_type and jt.enabled;
 if not found then raise exception 'unsupported or disabled job type' using errcode='22023'; end if;
 if not (v_role=any(v_type.allowed_roles)) then raise exception 'workspace role cannot enqueue this job type' using errcode='42501'; end if;
 insert into public.nexus_jobs(workspace_id,requested_by,job_type,payload,idempotency_key,request_id,max_attempts)
 values(p_workspace_id,v_user_id,p_job_type,p_payload,p_idempotency_key,p_request_id,v_type.max_attempts)
 on conflict (workspace_id,requested_by,idempotency_key) where idempotency_key is not null do nothing
 returning * into v_job;
 if not found then
  select * into v_job from public.nexus_jobs j where j.workspace_id=p_workspace_id
   and j.requested_by=v_user_id and j.idempotency_key=p_idempotency_key for update;
  return v_job;
 end if;
 select pgmq.send('nexus_jobs',jsonb_build_object('job_id',v_job.id)) into v_message_id;
 update public.nexus_jobs set queue_message_id=v_message_id where id=v_job.id returning * into v_job;
 insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
 values(v_job.id,v_job.workspace_id,'job.queued',null,'queued',jsonb_build_object('job_type',v_job.job_type,'request_id',v_job.request_id));
 return v_job;
end;
$$;
revoke all on function public.nexus_enqueue_job(uuid,text,jsonb,text,uuid) from public,anon;
grant execute on function public.nexus_enqueue_job(uuid,text,jsonb,text,uuid) to authenticated;

create or replace function public.nexus_cancel_job(p_job_id uuid)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid:=auth.uid(); v_job public.nexus_jobs%rowtype; v_role text; v_previous_status text;
begin
 if v_user_id is null then raise exception 'authentication required' using errcode='28000'; end if;
 select j.* into v_job from public.nexus_jobs j where j.id=p_job_id for update;
 if not found then raise exception 'job not found' using errcode='P0002'; end if;
 select wm.role into v_role from public.workspace_members wm where wm.workspace_id=v_job.workspace_id and wm.user_id=v_user_id;
 if v_role is null then raise exception 'workspace membership required' using errcode='42501'; end if;
 if v_job.requested_by<>v_user_id and v_role not in ('owner','admin') then raise exception 'only the requester or workspace owner/admin can cancel this job' using errcode='42501'; end if;
 if v_job.status not in ('queued','retry_wait') then raise exception 'only queued or retry-waiting jobs can be cancelled' using errcode='55000'; end if;
 v_previous_status:=v_job.status;
 update public.nexus_jobs set status='cancelled',cancelled_at=now(),finished_at=now(),worker_id=null,lease_expires_at=null
 where id=p_job_id returning * into v_job;
 if v_job.queue_message_id is not null then perform pgmq.archive('nexus_jobs',v_job.queue_message_id); end if;
 insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status)
 values(v_job.id,v_job.workspace_id,'job.cancelled',v_previous_status,'cancelled');
 return v_job;
end;
$$;
revoke all on function public.nexus_cancel_job(uuid) from public,anon;
grant execute on function public.nexus_cancel_job(uuid) to authenticated;
commit;