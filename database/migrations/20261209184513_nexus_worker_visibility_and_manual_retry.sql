-- Keep PGMQ visibility synchronized with renewed leases and support audited manual retries.
begin;

create or replace function public.nexus_renew_job_lease(p_job_id uuid,p_worker_id text,p_lease_seconds integer default 120)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_job public.nexus_jobs%rowtype;
begin
 if p_lease_seconds not between 15 and 3600 then raise exception 'lease duration is invalid' using errcode='22023'; end if;
 update public.nexus_jobs set lease_expires_at=now()+make_interval(secs=>p_lease_seconds)
 where id=p_job_id and status='running' and worker_id=p_worker_id and lease_expires_at>now()
 returning * into v_job;
 if not found then raise exception 'worker lease is not valid for this job' using errcode='55000'; end if;
 if v_job.queue_message_id is not null then perform pgmq.set_vt('nexus_jobs',v_job.queue_message_id,p_lease_seconds); end if;
 insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
 values(v_job.id,v_job.workspace_id,'job.lease_renewed','running','running',
  jsonb_build_object('worker_id',p_worker_id,'lease_seconds',p_lease_seconds));
 return v_job;
end $$;
revoke all on function public.nexus_renew_job_lease(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.nexus_renew_job_lease(uuid,text,integer) to service_role;

create or replace function public.nexus_retry_job(p_job_id uuid)
returns public.nexus_jobs language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid:=auth.uid();v_job public.nexus_jobs%rowtype;v_role text;v_type private.nexus_job_types%rowtype;v_message_id bigint;
begin
 if v_user_id is null then raise exception 'authentication required' using errcode='28000'; end if;
 select * into v_job from public.nexus_jobs where id=p_job_id for update;
 if not found then raise exception 'job not found' using errcode='P0002'; end if;
 select role into v_role from public.workspace_members where workspace_id=v_job.workspace_id and user_id=v_user_id;
 if v_role is null then raise exception 'workspace membership required' using errcode='42501'; end if;
 if v_job.requested_by<>v_user_id and v_role not in ('owner','admin') then
  raise exception 'only the requester or workspace owner/admin can retry this job' using errcode='42501'; end if;
 if v_job.status not in ('dead_letter','failed') then raise exception 'only terminal failed jobs can be retried' using errcode='55000'; end if;
 select * into v_type from private.nexus_job_types where job_type=v_job.job_type and enabled;
 if not found then raise exception 'job type is disabled and cannot be retried' using errcode='22023'; end if;
 select pgmq.send('nexus_jobs',jsonb_build_object('job_id',v_job.id)) into v_message_id;
 update public.nexus_jobs set status='queued',attempts=0,error=null,result=null,available_at=now(),
  started_at=null,finished_at=null,cancelled_at=null,worker_id=null,lease_expires_at=null,
  duration_ms=null,queue_message_id=v_message_id where id=p_job_id returning * into v_job;
 insert into public.nexus_job_events(job_id,workspace_id,event_type,from_status,to_status,details)
 values(v_job.id,v_job.workspace_id,'job.requeued','dead_letter','queued',
  jsonb_build_object('requested_by',v_user_id,'execution_mode',v_type.execution_mode));
 return v_job;
end $$;
revoke all on function public.nexus_retry_job(uuid) from public,anon;
grant execute on function public.nexus_retry_job(uuid) to authenticated;

commit;