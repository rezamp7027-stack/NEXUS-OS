-- Ensure notification visibility always requires workspace membership.
begin;
drop policy if exists notification_select_recipient_or_admin on public.notifications;
create policy notification_select_recipient_or_admin on public.notifications
for select to authenticated
using (
  exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = notifications.workspace_id
      and m.user_id = (select auth.uid())
      and (
        notifications.recipient_user_id = (select auth.uid())
        or (
          notifications.recipient_user_id is null
          and m.role in ('owner','admin')
        )
      )
  )
);
commit;
