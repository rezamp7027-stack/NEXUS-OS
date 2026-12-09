-- NEXUS workspace-scoped private object storage.
-- Object keys must be rooted at: <workspace-uuid>/<resource-path>.
insert into storage.buckets (id, name, public, file_size_limit)
values
  ('nexus-private', 'nexus-private', false, 52428800),
  ('nexus-knowledge', 'nexus-knowledge', false, 104857600),
  ('nexus-exports', 'nexus-exports', false, 104857600)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit;

drop policy if exists nexus_storage_member_read on storage.objects;
create policy nexus_storage_member_read
on storage.objects
for select
to authenticated
using (
  bucket_id in ('nexus-private', 'nexus-knowledge', 'nexus-exports')
  and position('/' in name) > 1
  and exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id::text = split_part(name, '/', 1)
      and wm.user_id = (select auth.uid())
  )
);

drop policy if exists nexus_storage_analyst_upload on storage.objects;
create policy nexus_storage_analyst_upload
on storage.objects
for insert
to authenticated
with check (
  bucket_id in ('nexus-private', 'nexus-knowledge', 'nexus-exports')
  and position('/' in name) > 1
  and exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id::text = split_part(name, '/', 1)
      and wm.user_id = (select auth.uid())
      and wm.role in ('owner', 'admin', 'analyst')
  )
);

drop policy if exists nexus_storage_analyst_update on storage.objects;
create policy nexus_storage_analyst_update
on storage.objects
for update
to authenticated
using (
  bucket_id in ('nexus-private', 'nexus-knowledge', 'nexus-exports')
  and position('/' in name) > 1
  and exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id::text = split_part(name, '/', 1)
      and wm.user_id = (select auth.uid())
      and wm.role in ('owner', 'admin', 'analyst')
  )
)
with check (
  bucket_id in ('nexus-private', 'nexus-knowledge', 'nexus-exports')
  and position('/' in name) > 1
  and exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id::text = split_part(name, '/', 1)
      and wm.user_id = (select auth.uid())
      and wm.role in ('owner', 'admin', 'analyst')
  )
);

drop policy if exists nexus_storage_analyst_delete on storage.objects;
create policy nexus_storage_analyst_delete
on storage.objects
for delete
to authenticated
using (
  bucket_id in ('nexus-private', 'nexus-knowledge', 'nexus-exports')
  and position('/' in name) > 1
  and exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id::text = split_part(name, '/', 1)
      and wm.user_id = (select auth.uid())
      and wm.role in ('owner', 'admin', 'analyst')
  )
);
