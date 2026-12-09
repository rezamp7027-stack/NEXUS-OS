-- Tighten worker acknowledgement: a missing lease is never a valid lease.
begin;

create or replace function public.nexus_complete_job(p_job_id uuid,p_worker_id text,p_result jsonb default '{}'::jsonb)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_job public.nexus_jobs%rowtype;
begin
 if p_result is null or jsonb_typeof(p_result)<>'object' or octet_length(p_result::text)>65536 then
  raise exception 'result must be a JSON object no larger than 64 KiB' using errcode='22023'; end if;
 select * into v_job from public.nexus_jobs where id=p_job_id for update;
 if not found then raise exception 'job not found' using errcode='P0002'; end if;
 if v_job.status<>'running' or v_job.worker_id is distinct from p_worker_id
    or v_job.lease_expires_at is null or v_job.lease_expires_at<=now() then
  raise exception 'worker lease is not valid for this job' using errcode='55000'; end if;
 update public.nexus_jobs set status='succeeded',result=p_result,error=null,finished_at=now(),
  duration_ms=greatest(0,(extract(epoch from(now()-started_at))*1000)::bigint),worker_id=null,lease_expires_at=null
 where id=p_job_id returning * into v_job;
 if v_job.queue_message_id is not null then perform pgmq.archive('nexus_jobs',v_job.queue_message_id); end if;
 insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
 values(v_job.id,v_job.workspace_id,'job.succeeded','running','succeeded',
  jsonb_build_object('attempt',v_job.attempts,'worker_id',p_worker_id));
 return v_job;
end $$;
revoke all on function public.nexus_complete_job(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.nexus_complete_job(uuid,text,jsonb) to service_role;

create or replace function public.nexus_fail_job(p_job_id uuid,p_worker_id text,p_error jsonb,p_retryable boolean default true)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_job public.nexus_jobs%rowtype;v_delay integer;v_next_status text;
begin
 if p_error is null or jsonb_typeof(p_error)<>'object' or octet_length(p_error::text)>8192 then
  raise exception 'error must be a JSON object no larger than 8 KiB' using errcode='22023'; end if;
 select * into v_job from public.nexus_jobs where id=p_job_id for update;
 if not found then raise exception 'job not found' using errcode='P0002'; end if;
 if v_job.status<>'running' or v_job.worker_id is distinct from p_worker_id
    or v_job.lease_expires_at is null or v_job.lease_expires_at<=now() then
  raise exception 'worker lease is not valid for this job' using errcode='55000'; end if;
 if p_retryable and v_job.attempts<v_job.max_attempts then
  v_delay:=least(3600,5*(2^greatest(v_job.attempts-1,0))::integer);
  update public.nexus_jobs set status='retry_wait',error=p_error,available_at=now()+make_interval(secs=>v_delay),
   worker_id=null,lease_expires_at=null where id=p_job_id returning * into v_job;
  if v_job.queue_message_id is not null then perform pgmq.set_vt('nexus_jobs',v_job.queue_message_id,v_delay); end if;
  v_next_status:='retry_wait';
  insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
  values(v_job.id,v_job.workspace_id,'job.retry_scheduled','running',v_next_status,
   jsonb_build_object('attempt',v_job.attempts,'delay_seconds',v_delay,'error',p_error));
 else
  update public.nexus_jobs set status='dead_letter',error=p_error,finished_at=now(),worker_id=null,lease_expires_at=null
   where id=p_job_id returning * into v_job;
  if v_job.queue_message_id is not null then
   perform pgmq.send('nexus_jobs_dead_letter',jsonb_build_object('job_id',v_job.id,
    'source_message_id',v_job.queue_message_id,'job_type',v_job.job_type,'attempts',v_job.attempts,'error',p_error));
   perform pgmq.archive('nexus_jobs',v_job.queue_message_id);
  end if;
  v_next_status:='dead_letter';
  insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
  values(v_job.id,v_job.workspace_id,'job.dead_lettered','running',v_next_status,
   jsonb_build_object('attempt',v_job.attempts,'error',p_error));
 end if;
 return v_job;
end $$;
revoke all on function public.nexus_fail_job(uuid,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.nexus_fail_job(uuid,text,jsonb,boolean) to service_role;

commit;