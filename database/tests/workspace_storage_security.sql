-- Transactional Storage isolation test. Uses synthetic users and always rolls back.
-- Run with a database owner against the dedicated NEXUS-OS project only.
begin;

create temporary table nexus_storage_test_ids (
  label text primary key,
  workspace_id uuid not null
);
grant all on table nexus_storage_test_ids to authenticated;

insert into auth.users (id, aud, role, email, email_confirmed_at, created_at, updated_at)
values
 ('33333333-3333-4333-8333-333333333333','authenticated','authenticated','nexus-storage-a@example.invalid',now(),now(),now()),
 ('44444444-4444-4444-8444-444444444444','authenticated','authenticated','nexus-storage-b@example.invalid',now(),now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
insert into nexus_storage_test_ids
select 'a', public.create_workspace('NEXUS Storage Test A','nexus-storage-test-a');

select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
insert into nexus_storage_test_ids
select 'b', public.create_workspace('NEXUS Storage Test B','nexus-storage-test-b');

-- User A uploads an object under their own workspace prefix.
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
insert into storage.objects (bucket_id, name, owner_id, metadata)
select 'nexus-private', workspace_id::text || '/private/test.txt',
       '33333333-3333-4333-8333-333333333333',
       '{"mimetype":"text/plain","size":1}'::jsonb
from nexus_storage_test_ids where label='a';

-- User B must not see A's object and must not insert into A's prefix.
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
do $$
declare
  v_workspace_a uuid;
  v_visible integer;
begin
  select workspace_id into v_workspace_a from nexus_storage_test_ids where label='a';
  select count(*) into v_visible
  from storage.objects
  where bucket_id='nexus-private'
    and name = v_workspace_a::text || '/private/test.txt';
  if v_visible <> 0 then
    raise exception 'SECURITY TEST FAILED: user B can read user A storage object';
  end if;

  begin
    insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('nexus-private', v_workspace_a::text || '/private/outsider.txt',
            '44444444-4444-4444-8444-444444444444',
            '{"mimetype":"text/plain","size":1}'::jsonb);
    raise exception 'SECURITY TEST FAILED: user B inserted into user A workspace';
  exception when insufficient_privilege then
    null; -- Expected RLS denial.
  end;
end;
$$;

-- Expected: no exception. Roll back all synthetic data and objects.
rollback;
