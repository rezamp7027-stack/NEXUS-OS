begin;
create table if not exists public.market_candles (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  symbol text not null check (symbol ~ '^[A-Z0-9]{2,20}USDT$'),
  timeframe text not null check (timeframe in ('1m','5m','10m','30m','1h')),
  open_time timestamptz not null, close_time timestamptz not null,
  open numeric(30,12) not null check (open > 0),
  high numeric(30,12) not null check (high > 0),
  low numeric(30,12) not null check (low > 0),
  close numeric(30,12) not null check (close > 0),
  volume numeric(38,18) not null default 0 check (volume >= 0),
  quote_volume numeric(38,18) not null default 0 check (quote_volume >= 0),
  trade_count bigint not null default 0 check (trade_count >= 0),
  source_key text not null check (source_key in ('binance-spot','bybit-spot')),
  is_closed boolean not null default false, ingested_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  primary key (workspace_id,symbol,timeframe,open_time),
  check (close_time >= open_time),
  check (high >= greatest(open,close,low)),
  check (low <= least(open,close,high))
);
create index if not exists idx_market_candles_workspace_symbol_tf_time
  on public.market_candles(workspace_id,symbol,timeframe,open_time desc);
alter table public.market_candles enable row level security;
drop policy if exists market_candles_select_workspace_member on public.market_candles;
create policy market_candles_select_workspace_member on public.market_candles
  for select to authenticated using (exists (
    select 1 from public.workspace_members m where m.workspace_id=market_candles.workspace_id
    and m.user_id=(select auth.uid())
  ));
revoke all on public.market_candles from anon,authenticated;
grant select on public.market_candles to authenticated;
create or replace function public.nexus_upsert_market_candles(p_workspace_id uuid,p_candles jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_rows bigint:=0; v_run uuid; v_count integer; v_member_count integer;
begin
 if p_workspace_id is null or p_candles is null or jsonb_typeof(p_candles)<>'array' then
  raise exception 'workspace and candle array are required' using errcode='22023'; end if;
 v_count:=jsonb_array_length(p_candles);
 if v_count<1 or v_count>3000 then raise exception 'candle batch must contain 1-3000 rows' using errcode='22023'; end if;
 select count(*) into v_member_count from public.workspace_members m
  where m.workspace_id=p_workspace_id and m.role in ('owner','admin','analyst');
 if v_member_count<1 then raise exception 'workspace has no authorized ingestion members' using errcode='42501'; end if;
 insert into public.data_sources(workspace_id,name,source_type,status,configuration,updated_at)
 values
 (p_workspace_id,'Binance Spot Public Market Data','exchange_public_rest_websocket','active',
  jsonb_build_object('provider','Binance','market_type','spot','quote_asset','USDT','last_candle_sync_at',now()),now()),
 (p_workspace_id,'Bybit Spot Public Market Data','exchange_public_rest_websocket','active',
  jsonb_build_object('provider','Bybit','market_type','spot','quote_asset','USDT','last_candle_sync_at',now()),now())
 on conflict(workspace_id,name) do update set status='active',
  configuration=public.data_sources.configuration||excluded.configuration,updated_at=excluded.updated_at;
 insert into public.ingestion_runs(workspace_id,data_source_id,status,started_at,records_seen,metadata)
 select p_workspace_id,d.id,'running',now(),v_count,
  jsonb_build_object('kind','ohlcv_candles','providers',jsonb_build_array('Binance Spot','Bybit Spot'))
 from public.data_sources d where d.workspace_id=p_workspace_id and d.name='Binance Spot Public Market Data'
 returning id into v_run;
 insert into public.market_candles(workspace_id,symbol,timeframe,open_time,close_time,open,high,low,close,
  volume,quote_volume,trade_count,source_key,is_closed,ingested_at,metadata)
 select p_workspace_id,x.symbol,x.timeframe,x.open_time,x.close_time,x.open,x.high,x.low,x.close,
  coalesce(x.volume,0),coalesce(x.quote_volume,0),coalesce(x.trade_count,0),x.source_key,
  coalesce(x.is_closed,false),now(),coalesce(x.metadata,'{}'::jsonb)
 from jsonb_to_recordset(p_candles) as x(symbol text,timeframe text,open_time timestamptz,close_time timestamptz,
  open numeric,high numeric,low numeric,close numeric,volume numeric,quote_volume numeric,
  trade_count bigint,source_key text,is_closed boolean,metadata jsonb)
 where x.symbol~'^[A-Z0-9]{2,20}USDT$' and x.timeframe in ('1m','5m','10m','30m','1h')
  and x.open_time is not null and x.close_time>=x.open_time and x.open>0
  and x.high>=greatest(x.open,x.close,x.low) and x.low>0 and x.low<=least(x.open,x.close,x.high)
  and x.close>0 and coalesce(x.volume,0)>=0 and coalesce(x.quote_volume,0)>=0
  and x.source_key in ('binance-spot','bybit-spot')
 on conflict(workspace_id,symbol,timeframe,open_time) do update set
  close_time=excluded.close_time,open=excluded.open,high=excluded.high,low=excluded.low,close=excluded.close,
  volume=excluded.volume,quote_volume=excluded.quote_volume,trade_count=excluded.trade_count,
  source_key=excluded.source_key,is_closed=excluded.is_closed,ingested_at=excluded.ingested_at,metadata=excluded.metadata;
 get diagnostics v_rows=row_count;
 update public.ingestion_runs set status='succeeded',finished_at=now(),records_written=v_rows,
  metadata=metadata||jsonb_build_object('kind','ohlcv_candles','upserted',v_rows) where id=v_run;
 return jsonb_build_object('status','succeeded','ingestion_run_id',v_run,'records_seen',v_count,'records_written',v_rows);
end; $$;
revoke all on function public.nexus_upsert_market_candles(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.nexus_upsert_market_candles(uuid,jsonb) to service_role;
commit;