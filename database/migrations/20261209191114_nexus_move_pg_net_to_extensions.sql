-- Relocate pg_net from public to extensions to satisfy Supabase Security Advisor.
-- The live request queue was checked empty before applying. pg_net-owned response
-- diagnostics are transient and are recreated by this extension reinstall.
begin;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'nexus-external-worker') then
    perform cron.unschedule(jobid)
    from cron.job
    where jobname = 'nexus-external-worker';
  end if;
end
$$;

create schema if not exists extensions;
drop extension pg_net;
create extension pg_net with schema extensions;

select cron.schedule(
  'nexus-external-worker',
  '10 seconds',
  'select private.nexus_invoke_worker();'
);
commit;