-- Manual transactional tenant-isolation test for the NEXUS-OS Supabase project.
-- Uses synthetic Auth users and always rolls back. Never run against Crash.
begin;

create temporary table nexus_workspace_test_ids (
  label text primary key,
  workspace_id uuid not null
);
grant all on table nexus_workspace_test_ids to authenticated;

insert into auth.users (
  id, aud, role, email, email_confirmed_at, created_at, updated_at
)
values
  (
    '11111111-1111-4111-8111-111111111111',
    'authenticated',
    'authenticated',
    'nexus-rls-a@example.invalid',
    now(),
    now(),
    now()
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'authenticated',
    'authenticated',
    'nexus-rls-b@example.invalid',
    now(),
    now(),
    now()
  );

set local role authenticated;

-- Simulate user A's authenticated JWT subject and provision a workspace via the public RPC.
select set_config(
  'request.jwt.claim.sub',
  '11111111-1111-4111-8111-111111111111',
  true
);
insert into nexus_workspace_test_ids
select 'user-a', public.create_workspace('NEXUS RLS Test A', 'nexus-rls-test-a');

-- Switch to user B and provision a separate workspace.
select set_config(
  'request.jwt.claim.sub',
  '22222222-2222-4222-8222-222222222222',
  true
);
insert into nexus_workspace_test_ids
select 'user-b', public.create_workspace('NEXUS RLS Test B', 'nexus-rls-test-b');

-- Expected: user B sees exactly their own workspace, not user A's workspace or membership.
select
  (select count(*) from public.workspaces) as user_b_visible_workspaces,
  (
    select count(*)
    from public.workspaces w
    join nexus_workspace_test_ids t on t.workspace_id = w.id
    where t.label = 'user-a'
  ) as user_b_can_see_user_a_workspace,
  (
    select count(*)
    from public.workspaces w
    join nexus_workspace_test_ids t on t.workspace_id = w.id
    where t.label = 'user-b'
  ) as user_b_can_see_own_workspace,
  (
    select count(*)
    from public.workspace_members m
    where m.user_id = '11111111-1111-4111-8111-111111111111'
  ) as user_a_memberships_visible_to_user_b;

-- Expected result: 1, 0, 1, 0.
-- Roll back synthetic users, workspaces, memberships and audit events.
rollback;
