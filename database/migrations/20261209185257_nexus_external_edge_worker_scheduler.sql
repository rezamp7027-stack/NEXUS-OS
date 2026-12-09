-- Securely schedule the external Edge Worker through pg_net and Supabase Vault.
begin;
create extension if not exists pg_net;
do $$
begin
 if not exists(select 1 from vault.secrets where name='nexus_worker_secret') then
  perform vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'nexus_worker_secret','Shared secret between pg_net scheduler and NEXUS worker Edge Function.');
 end if;
 if not exists(select 1 from vault.secrets where name='nexus_project_url') then
  perform vault.create_secret('https://zdztrcblgsfkhroupetd.supabase.co','nexus_project_url','NEXUS Supabase project URL for the scheduled worker.');
 end if;
 if not exists(select 1 from vault.secrets where name='nexus_publishable_key') then
  perform vault.create_secret('sb_publishable_Wd0xMLkPkwgrCw_MYcrfmw_g_0hmt2j','nexus_publishable_key','NEXUS Supabase publishable key used as the Edge gateway project identifier.');
 end if;
end $$;

create or replace function private.nexus_worker_secret()
returns text language sql security definer set search_path = '' as $$
 select decrypted_secret from vault.decrypted_secrets where name='nexus_worker_secret' limit 1;
$$;
revoke all on function private.nexus_worker_secret() from public,anon,authenticated,service_role;
grant usage on schema private to service_role;
grant execute on function private.nexus_worker_secret() to service_role;

create or replace function public.nexus_get_worker_secret()
returns text language sql security invoker set search_path = '' as $$
 select private.nexus_worker_secret();
$$;
revoke all on function public.nexus_get_worker_secret() from public,anon,authenticated;
grant execute on function public.nexus_get_worker_secret() to service_role;

create or replace function private.nexus_invoke_worker()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_project_url text;v_publishable_key text;v_worker_secret text;v_request_id bigint;
begin
 select decrypted_secret into v_project_url from vault.decrypted_secrets where name='nexus_project_url';
 select decrypted_secret into v_publishable_key from vault.decrypted_secrets where name='nexus_publishable_key';
 select decrypted_secret into v_worker_secret from vault.decrypted_secrets where name='nexus_worker_secret';
 if coalesce(v_project_url,'')='' or coalesce(v_publishable_key,'')='' or coalesce(v_worker_secret,'')='' then
  raise exception 'NEXUS worker Vault configuration is incomplete';
 end if;
 select net.http_post(
  url := rtrim(v_project_url,'/')||'/functions/v1/nexus-worker',
  headers := jsonb_build_object('Content-Type','application/json','apikey',v_publishable_key,'x-nexus-worker-secret',v_worker_secret),
  body := jsonb_build_object('batch_size',10),
  timeout_milliseconds := 10000
 ) into v_request_id;
 return v_request_id;
end $$;
revoke all on function private.nexus_invoke_worker() from public,anon,authenticated;
grant execute on function private.nexus_invoke_worker() to postgres,service_role;

do $$
begin
 if exists(select 1 from cron.job where jobname='nexus-external-worker') then
  perform cron.unschedule(jobid) from cron.job where jobname='nexus-external-worker';
 end if;
end $$;
select cron.schedule('nexus-external-worker','10 seconds','select private.nexus_invoke_worker();');
commit;