-- NEXUS Phase 2 / Subphase 2: external worker claim/ack/fail contract.
begin;
alter table public.nexus_jobs add column if not exists timeout_seconds integer not null default 120 check(timeout_seconds between 5 and 3600);
alter table private.nexus_job_types add column if not exists execution_mode text not null default 'database' check(execution_mode in ('database','external'));

insert into private.nexus_job_types(job_type,enabled,allowed_roles,max_attempts,timeout_seconds,description,execution_mode)
values('system.worker_health',true,array['owner','admin','analyst']::text[],3,30,
 'Runs in the separately deployable NEXUS Python worker and reports its runtime health.','external')
on conflict(job_type) do update set enabled=excluded.enabled,allowed_roles=excluded.allowed_roles,
 max_attempts=excluded.max_attempts,timeout_seconds=excluded.timeout_seconds,
 description=excluded.description,execution_mode=excluded.execution_mode,updated_at=now();

create or replace function public.nexus_enqueue_job(
 p_workspace_id uuid,p_job_type text,p_payload jsonb default '{}'::jsonb,
 p_idempotency_key text default null,p_request_id uuid default null
)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid:=auth.uid();v_role text;v_type private.nexus_job_types%rowtype;
 v_job public.nexus_jobs%rowtype;v_message_id bigint;
begin
 if v_user_id is null then raise exception 'authentication required' using errcode='28000'; end if;
 if p_workspace_id is null or p_job_type is null then raise exception 'workspace and job type are required' using errcode='22023'; end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>65536 then raise exception 'payload must be a JSON object no larger than 64 KiB' using errcode='22023'; end if;
 if p_idempotency_key is not null and length(p_idempotency_key) not between 1 and 128 then raise exception 'idempotency key length must be between 1 and 128' using errcode='22023'; end if;
 select role into v_role from public.workspace_members where workspace_id=p_workspace_id and user_id=v_user_id;
 if v_role is null then raise exception 'workspace membership required' using errcode='42501'; end if;
 select * into v_type from private.nexus_job_types where job_type=p_job_type and enabled;
 if not found then raise exception 'unsupported or disabled job type' using errcode='22023'; end if;
 if not(v_role=any(v_type.allowed_roles)) then raise exception 'workspace role cannot enqueue this job type' using errcode='42501'; end if;
 insert into public.nexus_jobs(workspace_id,requested_by,job_type,payload,idempotency_key,request_id,max_attempts,timeout_seconds)
 values(p_workspace_id,v_user_id,p_job_type,p_payload,p_idempotency_key,p_request_id,v_type.max_attempts,v_type.timeout_seconds)
 on conflict(workspace_id,requested_by,idempotency_key) where idempotency_key is not null do nothing
 returning * into v_job;
 if not found then
  select * into v_job from public.nexus_jobs where workspace_id=p_workspace_id and requested_by=v_user_id and idempotency_key=p_idempotency_key for update;
  return v_job;
 end if;
 select pgmq.send('nexus_jobs',jsonb_build_object('job_id',v_job.id)) into v_message_id;
 update public.nexus_jobs set queue_message_id=v_message_id where id=v_job.id returning * into v_job;
 insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
 values(v_job.id,v_job.workspace_id,'job.queued',null,'queued',jsonb_build_object('job_type',v_job.job_type,'request_id',v_job.request_id,'execution_mode',v_type.execution_mode));
 return v_job;
end $$;
revoke all on function public.nexus_enqueue_job(uuid,text,jsonb,text,uuid) from public,anon;
grant execute on function public.nexus_enqueue_job(uuid,text,jsonb,text,uuid) to authenticated;

create or replace function private.nexus_process_queue(p_batch_size integer default 10)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_msg record;v_job public.nexus_jobs%rowtype;v_job_id uuid;v_result jsonb;v_error jsonb;
 v_delay integer;v_processed integer:=0;v_previous_status text;v_type private.nexus_job_types%rowtype;
begin
 for v_msg in select * from pgmq.read('nexus_jobs',120,least(greatest(coalesce(p_batch_size,10),1),50)) loop
  begin v_job_id:=(v_msg.message->>'job_id')::uuid;
  exception when others then
   perform pgmq.send('nexus_jobs_dead_letter',jsonb_build_object('source_message_id',v_msg.msg_id,'reason','invalid_job_message','message',v_msg.message));
   perform pgmq.archive('nexus_jobs',v_msg.msg_id);v_processed:=v_processed+1;continue;
  end;
  select * into v_job from public.nexus_jobs where id=v_job_id for update;
  if not found or v_job.status not in ('queued','retry_wait') then perform pgmq.archive('nexus_jobs',v_msg.msg_id);v_processed:=v_processed+1;continue;end if;
  select * into v_type from private.nexus_job_types where job_type=v_job.job_type and enabled;
  if not found then
   update public.nexus_jobs set status='dead_letter',error=jsonb_build_object('code','unsupported_job_type','message','No enabled job type registration exists.','retryable',false),finished_at=now() where id=v_job.id;
   perform pgmq.send('nexus_jobs_dead_letter',jsonb_build_object('job_id',v_job.id,'source_message_id',v_msg.msg_id,'reason','unsupported_job_type'));
   perform pgmq.archive('nexus_jobs',v_msg.msg_id);
   insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
   values(v_job.id,v_job.workspace_id,'job.dead_lettered',v_job.status,'dead_letter',jsonb_build_object('reason','unsupported_job_type'));
   v_processed:=v_processed+1;continue;
  end if;
  if v_type.execution_mode<>'database' then perform pgmq.set_vt('nexus_jobs',v_msg.msg_id,2);continue;end if;
  if v_job.available_at>now() then perform pgmq.set_vt('nexus_jobs',v_msg.msg_id,greatest(1,ceil(extract(epoch from(v_job.available_at-now())))::integer));continue;end if;
  v_previous_status:=v_job.status;
  update public.nexus_jobs set status='running',attempts=attempts+1,started_at=coalesce(started_at,now()),
   worker_id='supabase-pg-cron',lease_expires_at=now()+interval '120 seconds' where id=v_job.id returning * into v_job;
  insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
  values(v_job.id,v_job.workspace_id,'job.started',v_previous_status,'running',jsonb_build_object('attempt',v_job.attempts,'worker_id','supabase-pg-cron'));
  begin
   case v_job.job_type
    when 'system.health_check' then v_result:=jsonb_build_object('status','ok','worker','supabase-pg-cron','database_time',clock_timestamp(),'database_version',current_setting('server_version'),'job_id',v_job.id,'workspace_id',v_job.workspace_id);
    when 'system.echo' then v_result:=v_job.payload;
    else raise exception 'no database handler registered for job type %',v_job.job_type using errcode='0A000';
   end case;
   update public.nexus_jobs set status='succeeded',result=v_result,error=null,finished_at=now(),
    duration_ms=greatest(0,(extract(epoch from(clock_timestamp()-v_job.started_at))*1000)::bigint),worker_id=null,lease_expires_at=null where id=v_job.id;
   insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
   values(v_job.id,v_job.workspace_id,'job.succeeded','running','succeeded',jsonb_build_object('attempt',v_job.attempts));
   perform pgmq.archive('nexus_jobs',v_msg.msg_id);
  exception when others then
   v_error:=jsonb_build_object('code',sqlstate,'message',left(sqlerrm,1000),'retryable',sqlstate not in ('0A000','22023','42501'));
   if v_job.attempts<v_job.max_attempts and sqlstate not in ('0A000','22023','42501') then
    v_delay:=least(3600,5*(2^greatest(v_job.attempts-1,0))::integer);
    update public.nexus_jobs set status='retry_wait',error=v_error,available_at=now()+make_interval(secs=>v_delay),worker_id=null,lease_expires_at=null where id=v_job.id;
    perform pgmq.set_vt('nexus_jobs',v_msg.msg_id,v_delay);
    insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
    values(v_job.id,v_job.workspace_id,'job.retry_scheduled','running','retry_wait',jsonb_build_object('attempt',v_job.attempts,'delay_seconds',v_delay,'error',v_error));
   else
    update public.nexus_jobs set status='dead_letter',error=v_error,finished_at=now(),worker_id=null,lease_expires_at=null where id=v_job.id;
    perform pgmq.send('nexus_jobs_dead_letter',jsonb_build_object('job_id',v_job.id,'source_message_id',v_msg.msg_id,'job_type',v_job.job_type,'attempts',v_job.attempts,'error',v_error));
    perform pgmq.archive('nexus_jobs',v_msg.msg_id);
    insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
    values(v_job.id,v_job.workspace_id,'job.dead_lettered','running','dead_letter',jsonb_build_object('attempt',v_job.attempts,'error',v_error));
   end if;
  end;
  v_processed:=v_processed+1;
 end loop;
 return v_processed;
end $$;
revoke all on function private.nexus_process_queue(integer) from public,anon,authenticated;
grant execute on function private.nexus_process_queue(integer) to postgres,service_role;

create or replace function public.nexus_claim_jobs(p_worker_id text,p_batch_size integer default 5,p_lease_seconds integer default 120)
returns setof public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_msg record;v_job public.nexus_jobs%rowtype;v_job_id uuid;v_type private.nexus_job_types%rowtype;v_old_status text;
begin
 if p_worker_id is null or length(trim(p_worker_id)) not between 1 and 100 then raise exception 'worker id is invalid' using errcode='22023';end if;
 if p_batch_size not between 1 and 20 or p_lease_seconds not between 15 and 3600 then raise exception 'claim limits are invalid' using errcode='22023';end if;
 for v_msg in select * from pgmq.read('nexus_jobs',p_lease_seconds,least(greatest(p_batch_size,1),20)) loop
  begin v_job_id:=(v_msg.message->>'job_id')::uuid;
  exception when others then
   perform pgmq.send('nexus_jobs_dead_letter',jsonb_build_object('source_message_id',v_msg.msg_id,'reason','invalid_job_message'));
   perform pgmq.archive('nexus_jobs',v_msg.msg_id);continue;
  end;
  select * into v_job from public.nexus_jobs where id=v_job_id for update;
  if not found or v_job.status not in ('queued','retry_wait') then perform pgmq.archive('nexus_jobs',v_msg.msg_id);continue;end if;
  select * into v_type from private.nexus_job_types where job_type=v_job.job_type and enabled;
  if not found then perform pgmq.set_vt('nexus_jobs',v_msg.msg_id,1);continue;end if;
  if v_type.execution_mode<>'external' then perform pgmq.set_vt('nexus_jobs',v_msg.msg_id,2);continue;end if;
  if v_job.available_at>now() then perform pgmq.set_vt('nexus_jobs',v_msg.msg_id,greatest(1,ceil(extract(epoch from(v_job.available_at-now())))::integer));continue;end if;
  v_old_status:=v_job.status;
  update public.nexus_jobs set status='running',attempts=attempts+1,started_at=coalesce(started_at,now()),
   worker_id=p_worker_id,lease_expires_at=now()+make_interval(secs=>p_lease_seconds) where id=v_job.id returning * into v_job;
  insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
  values(v_job.id,v_job.workspace_id,'job.claimed',v_old_status,'running',jsonb_build_object('attempt',v_job.attempts,'worker_id',p_worker_id,'lease_seconds',p_lease_seconds));
  return next v_job;
 end loop;
 return;
end $$;
revoke all on function public.nexus_claim_jobs(text,integer,integer) from public,anon,authenticated;
grant execute on function public.nexus_claim_jobs(text,integer,integer) to service_role;

create or replace function public.nexus_complete_job(p_job_id uuid,p_worker_id text,p_result jsonb default '{}'::jsonb)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_job public.nexus_jobs%rowtype;
begin
 if p_result is null or jsonb_typeof(p_result)<>'object' or octet_length(p_result::text)>65536 then raise exception 'result must be a JSON object no larger than 64 KiB' using errcode='22023';end if;
 select * into v_job from public.nexus_jobs where id=p_job_id for update;
 if not found then raise exception 'job not found' using errcode='P0002';end if;
 if v_job.status<>'running' or v_job.worker_id is distinct from p_worker_id or v_job.lease_expires_at<now() then raise exception 'worker lease is not valid for this job' using errcode='55000';end if;
 update public.nexus_jobs set status='succeeded',result=p_result,error=null,finished_at=now(),
  duration_ms=greatest(0,(extract(epoch from(now()-started_at))*1000)::bigint),worker_id=null,lease_expires_at=null
 where id=p_job_id returning * into v_job;
 if v_job.queue_message_id is not null then perform pgmq.archive('nexus_jobs',v_job.queue_message_id);end if;
 insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
 values(v_job.id,v_job.workspace_id,'job.succeeded','running','succeeded',jsonb_build_object('attempt',v_job.attempts,'worker_id',p_worker_id));
 return v_job;
end $$;
revoke all on function public.nexus_complete_job(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.nexus_complete_job(uuid,text,jsonb) to service_role;

create or replace function public.nexus_fail_job(p_job_id uuid,p_worker_id text,p_error jsonb,p_retryable boolean default true)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_job public.nexus_jobs%rowtype;v_delay integer;v_next_status text;
begin
 if p_error is null or jsonb_typeof(p_error)<>'object' or octet_length(p_error::text)>8192 then raise exception 'error must be a JSON object no larger than 8 KiB' using errcode='22023';end if;
 select * into v_job from public.nexus_jobs where id=p_job_id for update;
 if not found then raise exception 'job not found' using errcode='P0002';end if;
 if v_job.status<>'running' or v_job.worker_id is distinct from p_worker_id or v_job.lease_expires_at<now() then raise exception 'worker lease is not valid for this job' using errcode='55000';end if;
 if p_retryable and v_job.attempts<v_job.max_attempts then
  v_delay:=least(3600,5*(2^greatest(v_job.attempts-1,0))::integer);
  update public.nexus_jobs set status='retry_wait',error=p_error,available_at=now()+make_interval(secs=>v_delay),worker_id=null,lease_expires_at=null
   where id=p_job_id returning * into v_job;
  if v_job.queue_message_id is not null then perform pgmq.set_vt('nexus_jobs',v_job.queue_message_id,v_delay);end if;
  v_next_status:='retry_wait';
  insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
  values(v_job.id,v_job.workspace_id,'job.retry_scheduled','running',v_next_status,jsonb_build_object('attempt',v_job.attempts,'delay_seconds',v_delay,'error',p_error));
 else
  update public.nexus_jobs set status='dead_letter',error=p_error,finished_at=now(),worker_id=null,lease_expires_at=null where id=p_job_id returning * into v_job;
  if v_job.queue_message_id is not null then
   perform pgmq.send('nexus_jobs_dead_letter',jsonb_build_object('job_id',v_job.id,'source_message_id',v_job.queue_message_id,'job_type',v_job.job_type,'attempts',v_job.attempts,'error',p_error));
   perform pgmq.archive('nexus_jobs',v_job.queue_message_id);
  end if;
  v_next_status:='dead_letter';
  insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
  values(v_job.id,v_job.workspace_id,'job.dead_lettered','running',v_next_status,jsonb_build_object('attempt',v_job.attempts,'error',p_error));
 end if;
 return v_job;
end $$;
revoke all on function public.nexus_fail_job(uuid,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.nexus_fail_job(uuid,text,jsonb,boolean) to service_role;

create or replace function public.nexus_renew_job_lease(p_job_id uuid,p_worker_id text,p_lease_seconds integer default 120)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_job public.nexus_jobs%rowtype;
begin
 if p_lease_seconds not between 15 and 3600 then raise exception 'lease duration is invalid' using errcode='22023';end if;
 update public.nexus_jobs set lease_expires_at=now()+make_interval(secs=>p_lease_seconds)
 where id=p_job_id and status='running' and worker_id=p_worker_id and lease_expires_at>now()
 returning * into v_job;
 if not found then raise exception 'worker lease is not valid for this job' using errcode='55000';end if;
 insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
 values(v_job.id,v_job.workspace_id,'job.lease_renewed','running','running',jsonb_build_object('worker_id',p_worker_id,'lease_seconds',p_lease_seconds));
 return v_job;
end $$;
revoke all on function public.nexus_renew_job_lease(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.nexus_renew_job_lease(uuid,text,integer) to service_role;
commit;