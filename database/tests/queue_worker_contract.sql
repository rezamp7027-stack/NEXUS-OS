-- Run on the dedicated NEXUS project. All fixtures and queue messages are rolled back.
begin;

insert into auth.users(id,aud,role,email,email_confirmed_at,created_at,updated_at)
values
 ('55555555-5555-4555-8555-555555555555','authenticated','authenticated','nexus-queue-a@example.invalid',now(),now(),now()),
 ('66666666-6666-4666-8666-666666666666','authenticated','authenticated','nexus-queue-b@example.invalid',now(),now(),now());

insert into public.workspaces(id,name,slug,created_by) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','NEXUS Queue Test A','nexus-queue-test-a','55555555-5555-4555-8555-555555555555'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','NEXUS Queue Test B','nexus-queue-test-b','66666666-6666-4666-8666-666666666666');

insert into public.workspace_members(workspace_id,user_id,role) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','55555555-5555-4555-8555-555555555555','owner'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','66666666-6666-4666-8666-666666666666','viewer');

create temporary table nexus_queue_test_ids(label text primary key,job_id uuid not null);
grant all on nexus_queue_test_ids to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);

insert into nexus_queue_test_ids
select 'first',id from public.nexus_enqueue_job(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','system.echo',
 '{"test":"durable-queue","attempt":1}'::jsonb,'nexus-queue-idempotency-test',gen_random_uuid()
);
insert into nexus_queue_test_ids
select 'duplicate',id from public.nexus_enqueue_job(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','system.echo',
 '{"test":"must-not-replace-original"}'::jsonb,'nexus-queue-idempotency-test',gen_random_uuid()
);

do $$
declare v_count integer; v_denied boolean:=false;
begin
 select count(*) into v_count from public.nexus_jobs;
 if v_count<>1 then raise exception 'RLS tenant isolation failed: expected one visible job, got %',v_count; end if;
 begin
  perform public.nexus_enqueue_job('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','system.health_check','{}'::jsonb,null,null);
  raise exception 'cross-workspace enqueue unexpectedly succeeded';
 exception when insufficient_privilege then v_denied:=true;
 end;
 if not v_denied then raise exception 'cross-workspace enqueue was not denied'; end if;
end $$;

-- A caller may cancel their own queued work.
insert into nexus_queue_test_ids
select 'cancel',id from public.nexus_enqueue_job(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','system.echo','{"cancel":true}'::jsonb,null,gen_random_uuid()
);
select (public.nexus_cancel_job((select job_id from nexus_queue_test_ids where label='cancel'))).status;
reset role;

do $$
declare v_first uuid;v_duplicate uuid;
begin
 select job_id into v_first from nexus_queue_test_ids where label='first';
 select job_id into v_duplicate from nexus_queue_test_ids where label='duplicate';
 if v_first is distinct from v_duplicate then raise exception 'idempotency key did not return the original job'; end if;
 if (select status from public.nexus_jobs where id=(select job_id from nexus_queue_test_ids where label='cancel'))<>'cancelled' then
  raise exception 'queued cancellation did not persist';
 end if;
end $$;

select private.nexus_process_queue(10);

do $$
declare v_status text;v_result jsonb;v_events integer;
begin
 select status,result into v_status,v_result from public.nexus_jobs
 where id=(select job_id from nexus_queue_test_ids where label='first');
 select count(*) into v_events from public.nexus_job_events
 where job_id=(select job_id from nexus_queue_test_ids where label='first');
 if v_status<>'succeeded' then raise exception 'expected succeeded, got %',v_status; end if;
 if v_result->>'test'<>'durable-queue' then raise exception 'worker result payload mismatch'; end if;
 if v_events<3 then raise exception 'expected queued/started/succeeded events, got %',v_events; end if;
end $$;

-- Unregistered handlers must be isolated in the dead-letter queue.
insert into public.nexus_jobs(id,workspace_id,requested_by,job_type,status,payload,max_attempts)
values('cccccccc-cccc-4ccc-8ccc-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 '55555555-5555-4555-8555-555555555555','test.unregistered','queued','{}'::jsonb,1);
update public.nexus_jobs set queue_message_id=(select pgmq.send('nexus_jobs',jsonb_build_object('job_id','cccccccc-cccc-4ccc-8ccc-cccccccccccc')))
where id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
select private.nexus_process_queue(10);

do $$
declare v_status text;v_dlq integer;
begin
 select status into v_status from public.nexus_jobs where id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 select count(*) into v_dlq from pgmq.q_nexus_jobs_dead_letter where message->>'job_id'='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 if v_status<>'dead_letter' then raise exception 'expected dead_letter, got %',v_status; end if;
 if v_dlq<>1 then raise exception 'expected one dead-letter message, got %',v_dlq; end if;
end $$;

-- Expired worker leases are moved to retry_wait and their message visibility is delayed.
insert into public.nexus_jobs(id,workspace_id,requested_by,job_type,status,payload,attempts,max_attempts,worker_id,lease_expires_at)
values('dddddddd-dddd-4ddd-8ddd-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 '55555555-5555-4555-8555-555555555555','system.echo','running','{}'::jsonb,1,2,'crashed-worker',now()-interval '1 minute');
update public.nexus_jobs set queue_message_id=(select pgmq.send('nexus_jobs',jsonb_build_object('job_id','dddddddd-dddd-4ddd-8ddd-dddddddddddd')))
where id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
select private.nexus_reap_expired_jobs();

do $$
declare v_status text;v_delay interval;
begin
 select status,available_at-now() into v_status,v_delay from public.nexus_jobs where id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
 if v_status<>'retry_wait' or v_delay<=interval '0 seconds' then raise exception 'lease reaper did not schedule retry'; end if;
end $$;

-- Append-only event log rejects both mutation paths.
do $$
declare v_id bigint;v_update_denied boolean:=false;v_delete_denied boolean:=false;
begin
 select id into v_id from public.nexus_job_events
 where job_id=(select job_id from nexus_queue_test_ids where label='first') limit 1;
 begin update public.nexus_job_events set event_type='tampered' where id=v_id;
 exception when sqlstate '55000' then v_update_denied:=true; end;
 begin delete from public.nexus_job_events where id=v_id;
 exception when sqlstate '55000' then v_delete_denied:=true; end;
 if not v_update_denied or not v_delete_denied then raise exception 'job event immutability guard failed'; end if;
end $$;

do $$
declare v_persistence "char";
begin
 select c.relpersistence into v_persistence from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='pgmq' and c.relname='q_nexus_jobs';
 if v_persistence<>'p' then raise exception 'NEXUS queue is not a logged durable table'; end if;
end $$;

rollback;