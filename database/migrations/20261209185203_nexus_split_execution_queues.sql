-- NEXUS Phase 2 / Subphase 2: separate database and external execution queues.
begin;

do $$
begin
  if not exists (select 1 from pgmq.list_queues() where queue_name = 'nexus_external_jobs') then
    perform pgmq.create('nexus_external_jobs');
  end if;
end
$$;

alter table public.nexus_jobs
  add column if not exists queue_name text not null default 'nexus_jobs'
  check (queue_name in ('nexus_jobs', 'nexus_external_jobs'));

update public.nexus_jobs j
set queue_name = case when t.execution_mode = 'external' then 'nexus_external_jobs' else 'nexus_jobs' end
from private.nexus_job_types t
where t.job_type = j.job_type
  and j.queue_name = 'nexus_jobs'
  and t.execution_mode = 'external';

drop index if exists public.nexus_jobs_queue_message_uidx;
create unique index nexus_jobs_queue_message_uidx
  on public.nexus_jobs(queue_name, queue_message_id)
  where queue_message_id is not null;

create or replace function private.nexus_enqueue_job(
  p_workspace_id uuid, p_job_type text, p_payload jsonb default '{}'::jsonb,
  p_idempotency_key text default null, p_request_id uuid default null
)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_type private.nexus_job_types%rowtype;
  v_job public.nexus_jobs%rowtype;
  v_message_id bigint;
  v_queue_name text;
begin
  if v_user_id is null then raise exception 'authentication required' using errcode='28000'; end if;
  if p_workspace_id is null or p_job_type is null then raise exception 'workspace and job type are required' using errcode='22023'; end if;
  if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>65536 then
    raise exception 'payload must be a JSON object no larger than 64 KiB' using errcode='22023';
  end if;
  if p_idempotency_key is not null and length(p_idempotency_key) not between 1 and 128 then
    raise exception 'idempotency key length must be between 1 and 128' using errcode='22023';
  end if;
  select role into v_role from public.workspace_members where workspace_id=p_workspace_id and user_id=v_user_id;
  if v_role is null then raise exception 'workspace membership required' using errcode='42501'; end if;
  select * into v_type from private.nexus_job_types where job_type=p_job_type and enabled;
  if not found then raise exception 'unsupported or disabled job type' using errcode='22023'; end if;
  if not (v_role=any(v_type.allowed_roles)) then raise exception 'workspace role cannot enqueue this job type' using errcode='42501'; end if;
  v_queue_name := case when v_type.execution_mode='external' then 'nexus_external_jobs' else 'nexus_jobs' end;
  insert into public.nexus_jobs(workspace_id,requested_by,job_type,payload,idempotency_key,request_id,
    max_attempts,timeout_seconds,queue_name)
  values(p_workspace_id,v_user_id,p_job_type,p_payload,p_idempotency_key,p_request_id,
    v_type.max_attempts,v_type.timeout_seconds,v_queue_name)
  on conflict(workspace_id,requested_by,idempotency_key) where idempotency_key is not null do nothing
  returning * into v_job;
  if not found then
    select * into v_job from public.nexus_jobs
    where workspace_id=p_workspace_id and requested_by=v_user_id and idempotency_key=p_idempotency_key
    for update;
    return v_job;
  end if;
  select pgmq.send(v_queue_name,jsonb_build_object('job_id',v_job.id)) into v_message_id;
  update public.nexus_jobs set queue_message_id=v_message_id where id=v_job.id returning * into v_job;
  insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
  values(v_job.id,v_job.workspace_id,'job.queued',null,'queued',
    jsonb_build_object('job_type',v_job.job_type,'request_id',v_job.request_id,
      'execution_mode',v_type.execution_mode,'queue_name',v_queue_name));
  return v_job;
end $$;

create or replace function private.nexus_cancel_job(p_job_id uuid)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_job public.nexus_jobs%rowtype;
  v_role text;
  v_previous_status text;
begin
  if v_user_id is null then raise exception 'authentication required' using errcode='28000'; end if;
  select * into v_job from public.nexus_jobs where id=p_job_id for update;
  if not found then raise exception 'job not found' using errcode='P0002'; end if;
  select role into v_role from public.workspace_members where workspace_id=v_job.workspace_id and user_id=v_user_id;
  if v_role is null then raise exception 'workspace membership required' using errcode='42501'; end if;
  if v_job.requested_by<>v_user_id and v_role not in ('owner','admin') then
    raise exception 'only the requester or workspace owner/admin can cancel this job' using errcode='42501';
  end if;
  if v_job.status not in ('queued','retry_wait') then
    raise exception 'only queued or retry-waiting jobs can be cancelled' using errcode='55000';
  end if;
  v_previous_status := v_job.status;
  update public.nexus_jobs set status='cancelled',cancelled_at=now(),finished_at=now(),
    worker_id=null,lease_expires_at=null where id=p_job_id returning * into v_job;
  if v_job.queue_message_id is not null then perform pgmq.archive(v_job.queue_name,v_job.queue_message_id); end if;
  insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status)
  values(v_job.id,v_job.workspace_id,'job.cancelled',v_previous_status,'cancelled');
  return v_job;
end $$;

create or replace function private.nexus_retry_job(p_job_id uuid)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_job public.nexus_jobs%rowtype;
  v_role text;
  v_type private.nexus_job_types%rowtype;
  v_message_id bigint;
  v_queue_name text;
  v_previous_status text;
begin
  if v_user_id is null then raise exception 'authentication required' using errcode='28000'; end if;
  select * into v_job from public.nexus_jobs where id=p_job_id for update;
  if not found then raise exception 'job not found' using errcode='P0002'; end if;
  select role into v_role from public.workspace_members where workspace_id=v_job.workspace_id and user_id=v_user_id;
  if v_role is null then raise exception 'workspace membership required' using errcode='42501'; end if;
  if v_job.requested_by<>v_user_id and v_role not in ('owner','admin') then
    raise exception 'only the requester or workspace owner/admin can retry this job' using errcode='42501';
  end if;
  if v_job.status not in ('dead_letter','failed') then raise exception 'only terminal failed jobs can be retried' using errcode='55000'; end if;
  select * into v_type from private.nexus_job_types where job_type=v_job.job_type and enabled;
  if not found then raise exception 'job type is disabled and cannot be retried' using errcode='22023'; end if;
  v_previous_status := v_job.status;
  v_queue_name := case when v_type.execution_mode='external' then 'nexus_external_jobs' else 'nexus_jobs' end;
  select pgmq.send(v_queue_name,jsonb_build_object('job_id',v_job.id)) into v_message_id;
  update public.nexus_jobs set status='queued',attempts=0,error=null,result=null,available_at=now(),
    started_at=null,finished_at=null,cancelled_at=null,worker_id=null,lease_expires_at=null,
    duration_ms=null,queue_name=v_queue_name,queue_message_id=v_message_id
  where id=p_job_id returning * into v_job;
  insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
  values(v_job.id,v_job.workspace_id,'job.requeued',v_previous_status,'queued',
    jsonb_build_object('requested_by',v_user_id,'execution_mode',v_type.execution_mode,'queue_name',v_queue_name));
  return v_job;
end $$;

create or replace function public.nexus_claim_jobs(
  p_worker_id text, p_batch_size integer default 5, p_lease_seconds integer default 120
)
returns setof public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare
  v_msg record;
  v_job public.nexus_jobs%rowtype;
  v_job_id uuid;
  v_type private.nexus_job_types%rowtype;
  v_old_status text;
begin
  if p_worker_id is null or length(trim(p_worker_id)) not between 1 and 100 then raise exception 'worker id is invalid' using errcode='22023'; end if;
  if p_batch_size not between 1 and 20 or p_lease_seconds not between 15 and 3600 then raise exception 'claim limits are invalid' using errcode='22023'; end if;
  for v_msg in select * from pgmq.read('nexus_external_jobs',p_lease_seconds,least(greatest(p_batch_size,1),20)) loop
    begin v_job_id := (v_msg.message->>'job_id')::uuid;
    exception when others then
      perform pgmq.send('nexus_jobs_dead_letter',jsonb_build_object('source_message_id',v_msg.msg_id,'reason','invalid_job_message'));
      perform pgmq.archive('nexus_external_jobs',v_msg.msg_id);
      continue;
    end;
    select * into v_job from public.nexus_jobs where id=v_job_id for update;
    if not found or v_job.status not in ('queued','retry_wait') then perform pgmq.archive('nexus_external_jobs',v_msg.msg_id); continue; end if;
    select * into v_type from private.nexus_job_types where job_type=v_job.job_type and enabled;
    if not found or v_type.execution_mode<>'external' then perform pgmq.set_vt('nexus_external_jobs',v_msg.msg_id,1); continue; end if;
    if v_job.available_at>now() then
      perform pgmq.set_vt('nexus_external_jobs',v_msg.msg_id,greatest(1,ceil(extract(epoch from(v_job.available_at-now())))::integer));
      continue;
    end if;
    v_old_status := v_job.status;
    update public.nexus_jobs set status='running',attempts=attempts+1,started_at=coalesce(started_at,now()),
      worker_id=p_worker_id,lease_expires_at=now()+make_interval(secs=>p_lease_seconds)
    where id=v_job.id returning * into v_job;
    insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
    values(v_job.id,v_job.workspace_id,'job.claimed',v_old_status,'running',
      jsonb_build_object('attempt',v_job.attempts,'worker_id',p_worker_id,'lease_seconds',p_lease_seconds));
    return next v_job;
  end loop;
  return;
end $$;

create or replace function public.nexus_complete_job(p_job_id uuid,p_worker_id text,p_result jsonb default '{}'::jsonb)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_job public.nexus_jobs%rowtype;
begin
  if p_result is null or jsonb_typeof(p_result)<>'object' or octet_length(p_result::text)>65536 then raise exception 'result must be a JSON object no larger than 64 KiB' using errcode='22023'; end if;
  select * into v_job from public.nexus_jobs where id=p_job_id for update;
  if not found then raise exception 'job not found' using errcode='P0002'; end if;
  if v_job.status<>'running' or v_job.worker_id is distinct from p_worker_id or v_job.lease_expires_at is null or v_job.lease_expires_at<=now() then raise exception 'worker lease is not valid for this job' using errcode='55000'; end if;
  update public.nexus_jobs set status='succeeded',result=p_result,error=null,finished_at=now(),
    duration_ms=greatest(0,(extract(epoch from(now()-started_at))*1000)::bigint),worker_id=null,lease_expires_at=null
  where id=p_job_id returning * into v_job;
  if v_job.queue_message_id is not null then perform pgmq.archive(v_job.queue_name,v_job.queue_message_id); end if;
  insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
  values(v_job.id,v_job.workspace_id,'job.succeeded','running','succeeded',jsonb_build_object('attempt',v_job.attempts,'worker_id',p_worker_id));
  return v_job;
end $$;

create or replace function public.nexus_fail_job(p_job_id uuid,p_worker_id text,p_error jsonb,p_retryable boolean default true)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_job public.nexus_jobs%rowtype;v_delay integer;v_next_status text;
begin
  if p_error is null or jsonb_typeof(p_error)<>'object' or octet_length(p_error::text)>8192 then raise exception 'error must be a JSON object no larger than 8 KiB' using errcode='22023'; end if;
  select * into v_job from public.nexus_jobs where id=p_job_id for update;
  if not found then raise exception 'job not found' using errcode='P0002'; end if;
  if v_job.status<>'running' or v_job.worker_id is distinct from p_worker_id or v_job.lease_expires_at is null or v_job.lease_expires_at<=now() then raise exception 'worker lease is not valid for this job' using errcode='55000'; end if;
  if p_retryable and v_job.attempts<v_job.max_attempts then
    v_delay := least(3600,5*(2^greatest(v_job.attempts-1,0))::integer);
    update public.nexus_jobs set status='retry_wait',error=p_error,available_at=now()+make_interval(secs=>v_delay),
      worker_id=null,lease_expires_at=null where id=p_job_id returning * into v_job;
    if v_job.queue_message_id is not null then perform pgmq.set_vt(v_job.queue_name,v_job.queue_message_id,v_delay); end if;
    v_next_status := 'retry_wait';
    insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
    values(v_job.id,v_job.workspace_id,'job.retry_scheduled','running',v_next_status,
      jsonb_build_object('attempt',v_job.attempts,'delay_seconds',v_delay,'error',p_error));
  else
    update public.nexus_jobs set status='dead_letter',error=p_error,finished_at=now(),worker_id=null,lease_expires_at=null
    where id=p_job_id returning * into v_job;
    if v_job.queue_message_id is not null then
      perform pgmq.send('nexus_jobs_dead_letter',jsonb_build_object('job_id',v_job.id,'source_message_id',v_job.queue_message_id,
        'job_type',v_job.job_type,'attempts',v_job.attempts,'error',p_error));
      perform pgmq.archive(v_job.queue_name,v_job.queue_message_id);
    end if;
    v_next_status := 'dead_letter';
    insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
    values(v_job.id,v_job.workspace_id,'job.dead_lettered','running',v_next_status,jsonb_build_object('attempt',v_job.attempts,'error',p_error));
  end if;
  return v_job;
end $$;

create or replace function public.nexus_renew_job_lease(p_job_id uuid,p_worker_id text,p_lease_seconds integer default 120)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_job public.nexus_jobs%rowtype;
begin
  if p_lease_seconds not between 15 and 3600 then raise exception 'lease duration is invalid' using errcode='22023'; end if;
  update public.nexus_jobs set lease_expires_at=now()+make_interval(secs=>p_lease_seconds)
  where id=p_job_id and status='running' and worker_id=p_worker_id and lease_expires_at>now()
  returning * into v_job;
  if not found then raise exception 'worker lease is not valid for this job' using errcode='55000'; end if;
  if v_job.queue_message_id is not null then perform pgmq.set_vt(v_job.queue_name,v_job.queue_message_id,p_lease_seconds); end if;
  insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
  values(v_job.id,v_job.workspace_id,'job.lease_renewed','running','running',
    jsonb_build_object('worker_id',p_worker_id,'lease_seconds',p_lease_seconds));
  return v_job;
end $$;

create or replace function private.nexus_reap_expired_jobs()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_job public.nexus_jobs%rowtype;v_count integer:=0;v_delay integer;
begin
  for v_job in select * from public.nexus_jobs where status='running' and lease_expires_at<now() for update skip locked loop
    if v_job.attempts<v_job.max_attempts then
      v_delay := least(3600,5*(2^greatest(v_job.attempts-1,0))::integer);
      update public.nexus_jobs set status='retry_wait',
        error=jsonb_build_object('code','worker_lease_expired','message','Worker lease expired before the job was acknowledged.','retryable',true),
        available_at=now()+make_interval(secs=>v_delay),worker_id=null,lease_expires_at=null where id=v_job.id;
      if v_job.queue_message_id is not null then perform pgmq.set_vt(v_job.queue_name,v_job.queue_message_id,v_delay); end if;
      insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
      values(v_job.id,v_job.workspace_id,'job.lease_expired','running','retry_wait',jsonb_build_object('attempt',v_job.attempts,'delay_seconds',v_delay));
    else
      update public.nexus_jobs set status='dead_letter',
        error=jsonb_build_object('code','worker_lease_expired','message','Maximum attempts exhausted after worker lease expiry.','retryable',false),
        finished_at=now(),worker_id=null,lease_expires_at=null where id=v_job.id;
      if v_job.queue_message_id is not null then
        perform pgmq.send('nexus_jobs_dead_letter',jsonb_build_object('job_id',v_job.id,'source_message_id',v_job.queue_message_id,'reason','worker_lease_expired'));
        perform pgmq.archive(v_job.queue_name,v_job.queue_message_id);
      end if;
      insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
      values(v_job.id,v_job.workspace_id,'job.dead_lettered','running','dead_letter',jsonb_build_object('attempt',v_job.attempts,'reason','worker_lease_expired'));
    end if;
    v_count := v_count+1;
  end loop;
  return v_count;
end $$;

commit;
