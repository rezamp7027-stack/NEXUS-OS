-- Run on the dedicated NEXUS project. All synthetic data and messages are rolled back.
begin;
insert into auth.users(id,aud,role,email,email_confirmed_at,created_at,updated_at)
values('77777777-7777-4777-8777-777777777777','authenticated','authenticated','nexus-worker-test@example.invalid',now(),now(),now());
insert into public.workspaces(id,name,slug,created_by)
values('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','NEXUS External Worker Test','nexus-external-worker-test','77777777-7777-4777-8777-777777777777');
insert into public.workspace_members(workspace_id,user_id,role)
values('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','77777777-7777-4777-8777-777777777777','owner');

create temporary table nexus_worker_test_ids(label text primary key,job_id uuid not null);
grant all on nexus_worker_test_ids to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
insert into nexus_worker_test_ids
select 'external',id from public.nexus_enqueue_job('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','system.worker_health','{}'::jsonb,null,gen_random_uuid());
insert into nexus_worker_test_ids
select 'database',id from public.nexus_enqueue_job('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','system.echo','{"mode":"database"}'::jsonb,null,gen_random_uuid());
reset role;

-- External worker claims only external-mode jobs.
create temporary table nexus_worker_claimed as
select id,job_type,status,worker_id,attempts from public.nexus_claim_jobs('test-worker-01',5,120);
do $$
declare v_count integer;v_type text;v_worker text;
begin
 select count(*) into v_count from nexus_worker_claimed;
 select job_type,worker_id into v_type,v_worker from nexus_worker_claimed limit 1;
 if v_count<>1 or v_type<>'system.worker_health' or v_worker<>'test-worker-01' then
  raise exception 'external claim policy failed: count %, type %, worker %',v_count,v_type,v_worker;
 end if;
end $$;

-- Lease renewal and successful acknowledgement.
select public.nexus_renew_job_lease((select job_id from nexus_worker_test_ids where label='external'),'test-worker-01',180);

do $lease_visibility_test$
declare v_vt timestamptz;v_message_id bigint;
begin
 select queue_message_id into v_message_id from public.nexus_jobs where id=(select job_id from nexus_worker_test_ids where label='external');
 select vt into v_vt from pgmq.q_nexus_external_jobs where msg_id=v_message_id;
 if v_vt < now()+interval '150 seconds' then raise exception 'lease renewal did not extend PGMQ visibility'; end if;
end $lease_visibility_test$;

select public.nexus_complete_job((select job_id from nexus_worker_test_ids where label='external'),'test-worker-01','{"status":"ok","worker":"test-worker-01"}'::jsonb);

-- Release the short visibility hold placed by the external poller; the cron worker then claims it.
select pgmq.set_vt('nexus_jobs',(select queue_message_id from public.nexus_jobs where id=(select job_id from nexus_worker_test_ids where label='database')),0);
select private.nexus_process_queue(10);

do $$
declare v_external text;v_database text;v_events integer;
begin
 select status into v_external from public.nexus_jobs where id=(select job_id from nexus_worker_test_ids where label='external');
 select status into v_database from public.nexus_jobs where id=(select job_id from nexus_worker_test_ids where label='database');
 select count(*) into v_events from public.nexus_job_events where job_id=(select job_id from nexus_worker_test_ids where label='external');
 if v_external<>'succeeded' then raise exception 'external job acknowledgement failed: %',v_external; end if;
 if v_database<>'succeeded' then raise exception 'database job processing failed: %',v_database; end if;
 if v_events<4 then raise exception 'expected claimed/renewed/succeeded lifecycle events, got %',v_events; end if;
end $$;

-- Retryable worker failure must schedule a delayed retry.
set local role authenticated;
insert into nexus_worker_test_ids
select 'retry',id from public.nexus_enqueue_job('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','system.worker_health','{}'::jsonb,null,gen_random_uuid());
reset role;
select public.nexus_claim_jobs('test-worker-02',5,120);
select public.nexus_fail_job((select job_id from nexus_worker_test_ids where label='retry'),'test-worker-02',
 '{"code":"temporary_upstream","message":"temporary test failure"}'::jsonb,true);
do $$
declare v_status text;v_available timestamptz;
begin
 select status,available_at into v_status,v_available from public.nexus_jobs where id=(select job_id from nexus_worker_test_ids where label='retry');
 if v_status<>'retry_wait' or v_available<=now() then raise exception 'retry scheduling failed'; end if;
end $$;

-- Non-retryable worker failure must be routed to the DLQ.
set local role authenticated;
insert into nexus_worker_test_ids
select 'terminal',id from public.nexus_enqueue_job('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','system.worker_health','{}'::jsonb,null,gen_random_uuid());
reset role;
select public.nexus_claim_jobs('test-worker-03',5,120);
select public.nexus_fail_job((select job_id from nexus_worker_test_ids where label='terminal'),'test-worker-03',
 '{"code":"invalid_job","message":"terminal test failure"}'::jsonb,false);
do $$
declare v_status text;v_dlq integer;
begin
 select status into v_status from public.nexus_jobs where id=(select job_id from nexus_worker_test_ids where label='terminal');
 select count(*) into v_dlq from pgmq.q_nexus_jobs_dead_letter where message->>'job_id'=(select job_id::text from nexus_worker_test_ids where label='terminal');
 if v_status<>'dead_letter' or v_dlq<>1 then raise exception 'terminal failure did not reach DLQ'; end if;
end $$;


-- Requester may explicitly requeue a dead-lettered job; attempts and terminal fields reset.
set local role authenticated;
select public.nexus_retry_job((select job_id from nexus_worker_test_ids where label='terminal'));
reset role;
do $nexus_retry_test$
declare v_status text;v_attempts integer;v_new_message bigint;
begin
 select status,attempts,queue_message_id into v_status,v_attempts,v_new_message
 from public.nexus_jobs where id=(select job_id from nexus_worker_test_ids where label='terminal');
 if v_status<>'queued' or v_attempts<>0 or v_new_message is null then
  raise exception 'manual retry did not requeue the dead-lettered job';
 end if;
end $nexus_retry_test$;

rollback;