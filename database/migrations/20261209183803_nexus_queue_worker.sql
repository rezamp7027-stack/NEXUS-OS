-- NEXUS Phase 2 / Subphase 2: durable queue, job registry and database-native worker.
begin;

create extension if not exists pgmq;
create extension if not exists pg_cron;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pgmq.list_queues() where queue_name = 'nexus_jobs') then
    perform pgmq.create('nexus_jobs');
  end if;
  if not exists (select 1 from pgmq.list_queues() where queue_name = 'nexus_jobs_dead_letter') then
    perform pgmq.create('nexus_jobs_dead_letter');
  end if;
end;
$$;

create table public.nexus_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete restrict,
  job_type text not null check (job_type ~ '^[a-z][a-z0-9_.-]{2,100}$'),
  status text not null default 'queued' check (status in ('queued','running','retry_wait','succeeded','failed','cancelled','dead_letter')),
  priority smallint not null default 100 check (priority between 0 and 1000),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  result jsonb,
  error jsonb,
  idempotency_key text,
  request_id uuid,
  queue_message_id bigint,
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  available_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  cancelled_at timestamptz,
  worker_id text,
  lease_expires_at timestamptz,
  duration_ms bigint,
  constraint nexus_jobs_id_workspace_unique unique (id, workspace_id),
  constraint nexus_jobs_idempotency_length check (idempotency_key is null or length(idempotency_key) between 1 and 128),
  constraint nexus_jobs_payload_size check (octet_length(payload::text) <= 65536)
);

create unique index nexus_jobs_idempotency_uidx on public.nexus_jobs(workspace_id, requested_by, idempotency_key) where idempotency_key is not null;
create unique index nexus_jobs_queue_message_uidx on public.nexus_jobs(queue_message_id) where queue_message_id is not null;
create index nexus_jobs_workspace_created_idx on public.nexus_jobs(workspace_id, created_at desc);
create index nexus_jobs_worker_pick_idx on public.nexus_jobs(status, available_at, priority, created_at) where status in ('queued','retry_wait');
create index nexus_jobs_expired_lease_idx on public.nexus_jobs(lease_expires_at) where status = 'running';

create table public.nexus_job_events (
  id bigint generated always as identity primary key,
  job_id uuid not null,
  workspace_id uuid not null,
  event_type text not null,
  from_status text,
  to_status text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint nexus_job_events_job_fk foreign key (job_id, workspace_id)
    references public.nexus_jobs(id, workspace_id) on delete cascade
);
create index nexus_job_events_workspace_created_idx on public.nexus_job_events(workspace_id, created_at desc);
create index nexus_job_events_job_created_idx on public.nexus_job_events(job_id, created_at);

create table private.nexus_job_types (
  job_type text primary key,
  enabled boolean not null default true,
  allowed_roles text[] not null default array['owner','admin','analyst']::text[],
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  timeout_seconds integer not null default 120 check (timeout_seconds between 5 and 3600),
  description text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into private.nexus_job_types(job_type, allowed_roles, max_attempts, timeout_seconds, description)
values
 ('system.health_check', array['owner','admin','analyst','viewer'], 3, 30, 'Checks the database worker and NEXUS queue health.'),
 ('system.echo', array['owner','admin','analyst'], 1, 15, 'Returns the submitted JSON payload; used for queue contract verification.')
on conflict (job_type) do update set allowed_roles=excluded.allowed_roles, max_attempts=excluded.max_attempts,
  timeout_seconds=excluded.timeout_seconds, description=excluded.description, updated_at=now();

alter table public.nexus_jobs enable row level security;
alter table public.nexus_job_events enable row level security;
drop policy if exists nexus_jobs_member_read on public.nexus_jobs;
create policy nexus_jobs_member_read on public.nexus_jobs for select to authenticated
using (exists (select 1 from public.workspace_members wm where wm.workspace_id=nexus_jobs.workspace_id and wm.user_id=(select auth.uid())));
drop policy if exists nexus_job_events_member_read on public.nexus_job_events;
create policy nexus_job_events_member_read on public.nexus_job_events for select to authenticated
using (exists (select 1 from public.workspace_members wm where wm.workspace_id=nexus_job_events.workspace_id and wm.user_id=(select auth.uid())));

revoke all on public.nexus_jobs, public.nexus_job_events from public, anon, authenticated;
grant select on public.nexus_jobs, public.nexus_job_events to authenticated;
grant usage, select on sequence public.nexus_job_events_id_seq to authenticated;

create or replace function private.nexus_job_touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end;
$$;
drop trigger if exists nexus_jobs_touch_updated_at on public.nexus_jobs;
create trigger nexus_jobs_touch_updated_at before update on public.nexus_jobs
for each row execute function private.nexus_job_touch_updated_at();

create or replace function private.nexus_job_events_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'nexus_job_events is append-only' using errcode = '55000'; end;
$$;
revoke all on function private.nexus_job_events_immutable() from public, anon, authenticated, service_role;
drop trigger if exists nexus_job_events_append_only on public.nexus_job_events;
create trigger nexus_job_events_append_only before update or delete on public.nexus_job_events
for each row execute function private.nexus_job_events_immutable();

create or replace function public.nexus_enqueue_job(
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
begin
  if v_user_id is null then raise exception 'authentication required' using errcode='28000'; end if;
  if p_workspace_id is null or p_job_type is null then raise exception 'workspace and job type are required' using errcode='22023'; end if;
  if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>65536 then
    raise exception 'payload must be a JSON object no larger than 64 KiB' using errcode='22023';
  end if;
  if p_idempotency_key is not null and length(p_idempotency_key) not between 1 and 128 then
    raise exception 'idempotency key length must be between 1 and 128' using errcode='22023';
  end if;
  select wm.role into v_role from public.workspace_members wm
  where wm.workspace_id=p_workspace_id and wm.user_id=v_user_id;
  if v_role is null then raise exception 'workspace membership required' using errcode='42501'; end if;
  select * into v_type from private.nexus_job_types jt where jt.job_type=p_job_type and jt.enabled;
  if not found then raise exception 'unsupported or disabled job type' using errcode='22023'; end if;
  if not (v_role=any(v_type.allowed_roles)) then raise exception 'workspace role cannot enqueue this job type' using errcode='42501'; end if;
  if p_idempotency_key is not null then
    select * into v_job from public.nexus_jobs j
    where j.workspace_id=p_workspace_id and j.requested_by=v_user_id and j.idempotency_key=p_idempotency_key;
    if found then return v_job; end if;
  end if;
  insert into public.nexus_jobs(workspace_id,requested_by,job_type,payload,idempotency_key,request_id,max_attempts)
  values(p_workspace_id,v_user_id,p_job_type,p_payload,p_idempotency_key,p_request_id,v_type.max_attempts)
  returning * into v_job;
  select pgmq.send('nexus_jobs',jsonb_build_object('job_id',v_job.id)) into v_message_id;
  update public.nexus_jobs set queue_message_id=v_message_id where id=v_job.id returning * into v_job;
  insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
  values(v_job.id,v_job.workspace_id,'job.queued',null,'queued',jsonb_build_object('job_type',v_job.job_type,'request_id',v_job.request_id));
  return v_job;
end;
$$;
revoke all on function public.nexus_enqueue_job(uuid,text,jsonb,text,uuid) from public, anon;
grant execute on function public.nexus_enqueue_job(uuid,text,jsonb,text,uuid) to authenticated;

create or replace function public.nexus_cancel_job(p_job_id uuid)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid:=auth.uid(); v_job public.nexus_jobs%rowtype; v_role text;
begin
  if v_user_id is null then raise exception 'authentication required' using errcode='28000'; end if;
  select j.* into v_job from public.nexus_jobs j where j.id=p_job_id for update;
  if not found then raise exception 'job not found' using errcode='P0002'; end if;
  select wm.role into v_role from public.workspace_members wm where wm.workspace_id=v_job.workspace_id and wm.user_id=v_user_id;
  if v_role is null then raise exception 'workspace membership required' using errcode='42501'; end if;
  if v_job.requested_by<>v_user_id and v_role not in ('owner','admin') then raise exception 'only the requester or workspace owner/admin can cancel this job' using errcode='42501'; end if;
  if v_job.status not in ('queued','retry_wait') then raise exception 'only queued or retry-waiting jobs can be cancelled' using errcode='55000'; end if;
  update public.nexus_jobs set status='cancelled',cancelled_at=now(),finished_at=now(),worker_id=null,lease_expires_at=null
  where id=p_job_id returning * into v_job;
  if v_job.queue_message_id is not null then perform pgmq.archive('nexus_jobs',v_job.queue_message_id); end if;
  insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status)
  values(v_job.id,v_job.workspace_id,'job.cancelled','queued','cancelled');
  return v_job;
end;
$$;
revoke all on function public.nexus_cancel_job(uuid) from public, anon;
grant execute on function public.nexus_cancel_job(uuid) to authenticated;

create or replace function private.nexus_process_queue(p_batch_size integer default 10)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_msg record; v_job public.nexus_jobs%rowtype; v_job_id uuid; v_result jsonb; v_error jsonb;
  v_delay integer; v_processed integer:=0; v_previous_status text;
begin
  for v_msg in select * from pgmq.read('nexus_jobs',120,least(greatest(coalesce(p_batch_size,10),1),50))
  loop
    begin v_job_id:=(v_msg.message->>'job_id')::uuid;
    exception when others then
      perform pgmq.send('nexus_jobs_dead_letter',jsonb_build_object('source_message_id',v_msg.msg_id,'reason','invalid_job_message','message',v_msg.message));
      perform pgmq.archive('nexus_jobs',v_msg.msg_id); v_processed:=v_processed+1; continue;
    end;
    select * into v_job from public.nexus_jobs j where j.id=v_job_id for update;
    if not found or v_job.status not in ('queued','retry_wait') then
      perform pgmq.archive('nexus_jobs',v_msg.msg_id); v_processed:=v_processed+1; continue;
    end if;
    if v_job.available_at>now() then
      perform pgmq.set_vt('nexus_jobs',v_msg.msg_id,greatest(1,ceil(extract(epoch from(v_job.available_at-now())))::integer));
      continue;
    end if;
    v_previous_status:=v_job.status;
    update public.nexus_jobs set status='running',attempts=attempts+1,started_at=coalesce(started_at,now()),
      worker_id='supabase-pg-cron',lease_expires_at=now()+interval '120 seconds'
    where id=v_job.id returning * into v_job;
    insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
    values(v_job.id,v_job.workspace_id,'job.started',v_previous_status,'running',jsonb_build_object('attempt',v_job.attempts,'worker_id','supabase-pg-cron'));
    begin
      case v_job.job_type
        when 'system.health_check' then
          v_result:=jsonb_build_object('status','ok','worker','supabase-pg-cron','database_time',clock_timestamp(),
            'database_version',current_setting('server_version'),'job_id',v_job.id,'workspace_id',v_job.workspace_id);
        when 'system.echo' then v_result:=v_job.payload;
        else raise exception 'no handler registered for job type %',v_job.job_type using errcode='0A000';
      end case;
      update public.nexus_jobs set status='succeeded',result=v_result,error=null,finished_at=now(),
        duration_ms=greatest(0,(extract(epoch from(clock_timestamp()-v_job.started_at))*1000)::bigint),
        worker_id=null,lease_expires_at=null where id=v_job.id;
      insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
      values(v_job.id,v_job.workspace_id,'job.succeeded','running','succeeded',jsonb_build_object('attempt',v_job.attempts));
      perform pgmq.archive('nexus_jobs',v_msg.msg_id);
    exception when others then
      v_error:=jsonb_build_object('code',sqlstate,'message',left(sqlerrm,1000),'retryable',sqlstate not in ('0A000','22023','42501'));
      if v_job.attempts<v_job.max_attempts and sqlstate not in ('0A000','22023','42501') then
        v_delay:=least(3600,5*(2^greatest(v_job.attempts-1,0))::integer);
        update public.nexus_jobs set status='retry_wait',error=v_error,available_at=now()+make_interval(secs=>v_delay),
          worker_id=null,lease_expires_at=null where id=v_job.id;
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
end;
$$;
revoke all on function private.nexus_process_queue(integer) from public, anon, authenticated;
grant execute on function private.nexus_process_queue(integer) to postgres, service_role;

create or replace function private.nexus_reap_expired_jobs()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_job public.nexus_jobs%rowtype; v_count integer:=0; v_delay integer;
begin
  for v_job in select * from public.nexus_jobs where status='running' and lease_expires_at<now() for update skip locked
  loop
    if v_job.attempts<v_job.max_attempts then
      v_delay:=least(3600,5*(2^greatest(v_job.attempts-1,0))::integer);
      update public.nexus_jobs set status='retry_wait',error=jsonb_build_object('code','worker_lease_expired',
        'message','Worker lease expired before the job was acknowledged.','retryable',true),
        available_at=now()+make_interval(secs=>v_delay),worker_id=null,lease_expires_at=null where id=v_job.id;
      if v_job.queue_message_id is not null then perform pgmq.set_vt('nexus_jobs',v_job.queue_message_id,v_delay); end if;
      insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
      values(v_job.id,v_job.workspace_id,'job.lease_expired','running','retry_wait',jsonb_build_object('attempt',v_job.attempts,'delay_seconds',v_delay));
    else
      update public.nexus_jobs set status='dead_letter',error=jsonb_build_object('code','worker_lease_expired',
        'message','Maximum attempts exhausted after worker lease expiry.','retryable',false),
        finished_at=now(),worker_id=null,lease_expires_at=null where id=v_job.id;
      if v_job.queue_message_id is not null then
        perform pgmq.send('nexus_jobs_dead_letter',jsonb_build_object('job_id',v_job.id,'source_message_id',v_job.queue_message_id,'reason','worker_lease_expired'));
        perform pgmq.archive('nexus_jobs',v_job.queue_message_id);
      end if;
      insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
      values(v_job.id,v_job.workspace_id,'job.dead_lettered','running','dead_letter',jsonb_build_object('attempt',v_job.attempts,'reason','worker_lease_expired'));
    end if;
    v_count:=v_count+1;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.nexus_reap_expired_jobs() from public, anon, authenticated;
grant execute on function private.nexus_reap_expired_jobs() to postgres, service_role;

do $$
begin
  if exists(select 1 from cron.job where jobname='nexus-queue-worker') then
    perform cron.unschedule(jobid) from cron.job where jobname='nexus-queue-worker';
  end if;
  if exists(select 1 from cron.job where jobname='nexus-queue-lease-reaper') then
    perform cron.unschedule(jobid) from cron.job where jobname='nexus-queue-lease-reaper';
  end if;
end;
$$;
select cron.schedule('nexus-queue-worker','10 seconds','select private.nexus_process_queue(10);');
select cron.schedule('nexus-queue-lease-reaper','30 seconds','select private.nexus_reap_expired_jobs();');

comment on table public.nexus_jobs is 'Workspace-scoped durable NEXUS job registry. Queue payloads are stored in Supabase PGMQ.';
comment on table public.nexus_job_events is 'Append-only lifecycle events for NEXUS background jobs.';
comment on table private.nexus_job_types is 'Privileged allowlist and execution policy for NEXUS job handlers.';
commit;