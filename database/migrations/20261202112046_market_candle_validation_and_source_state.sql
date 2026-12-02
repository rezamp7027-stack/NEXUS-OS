begin;
create or replace function public.nexus_upsert_market_candles(p_workspace_id uuid,p_candles jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_rows bigint:=0; v_run uuid; v_count integer; v_member_count integer;
 v_has_binance boolean:=false; v_has_bybit boolean:=false; v_valid_count integer:=0;
begin
 if p_workspace_id is null or p_candles is null or jsonb_typeof(p_candles)<>'array' then
  raise exception 'workspace and candle array are required' using errcode='22023'; end if;
 v_count:=jsonb_array_length(p_candles);
 if v_count<1 or v_count>4000 then raise exception 'candle batch must contain 1-4000 rows' using errcode='22023'; end if;
 select count(*) into v_member_count from public.workspace_members m
  where m.workspace_id=p_workspace_id and m.role in ('owner','admin','analyst');
 if v_member_count<1 then raise exception 'workspace has no authorized ingestion members' using errcode='42501'; end if;
 select count(*),bool_or(x.source_key='binance-spot'),bool_or(x.source_key='bybit-spot')
 into v_valid_count,v_has_binance,v_has_bybit
 from jsonb_to_recordset(p_candles) as x(symbol text,timeframe text,open_time timestamptz,close_time timestamptz,
  open numeric,high numeric,low numeric,close numeric,volume numeric,quote_volume numeric,
  trade_count bigint,source_key text,is_closed boolean,metadata jsonb)
 where x.symbol~'^[A-Z0-9]{2,20}USDT$' and x.timeframe in ('1m','5m','10m','30m','1h')
  and x.open_time is not null and x.close_time>=x.open_time and x.open>0
  and x.high>=greatest(x.open,x.close,x.low) and x.low>0 and x.low<=least(x.open,x.close,x.high)
  and x.close>0 and coalesce(x.volume,0)>=0 and coalesce(x.quote_volume,0)>=0
  and coalesce(x.trade_count,0)>=0 and x.source_key in ('binance-spot','bybit-spot');
 if v_valid_count<>v_count then raise exception 'candle batch contains invalid rows' using errcode='22023'; end if;
 insert into public.data_sources(workspace_id,name,source_type,status,configuration,updated_at)
 values
 (p_workspace_id,'Binance Spot Public Market Data','exchange_public_rest_websocket',
  case when coalesce(v_has_binance,false) then 'active' else 'configured' end,
  jsonb_build_object('provider','Binance','market_type','spot','quote_asset','USDT')||
    case when coalesce(v_has_binance,false) then jsonb_build_object('last_candle_sync_at',now()) else '{}'::jsonb end,now()),
 (p_workspace_id,'Bybit Spot Public Market Data','exchange_public_rest_websocket',
  case when coalesce(v_has_bybit,false) then 'active' else 'configured' end,
  jsonb_build_object('provider','Bybit','market_type','spot','quote_asset','USDT')||
    case when coalesce(v_has_bybit,false) then jsonb_build_object('last_candle_sync_at',now()) else '{}'::jsonb end,now()),
 (p_workspace_id,'NEXUS Multi-Exchange OHLCV Sync','market_data_sync','active',
  jsonb_build_object('providers',jsonb_build_array('Binance Spot','Bybit Spot'),'last_sync_at',now()),now())
 on conflict(workspace_id,name) do update set
  status=case when excluded.status='active' then 'active' else public.data_sources.status end,
  configuration=public.data_sources.configuration||excluded.configuration,updated_at=excluded.updated_at;
 insert into public.ingestion_runs(workspace_id,data_source_id,status,started_at,records_seen,metadata)
 select p_workspace_id,d.id,'running',now(),v_count,
  jsonb_build_object('kind','ohlcv_candles','providers',
   to_jsonb(array_remove(array[case when coalesce(v_has_binance,false) then 'Binance Spot' end,
                              case when coalesce(v_has_bybit,false) then 'Bybit Spot' end],null)))
 from public.data_sources d where d.workspace_id=p_workspace_id and d.name='NEXUS Multi-Exchange OHLCV Sync'
 returning id into v_run;
 insert into public.market_candles(workspace_id,symbol,timeframe,open_time,close_time,open,high,low,close,
  volume,quote_volume,trade_count,source_key,is_closed,ingested_at,metadata)
 select p_workspace_id,x.symbol,x.timeframe,x.open_time,x.close_time,x.open,x.high,x.low,x.close,
  coalesce(x.volume,0),coalesce(x.quote_volume,0),coalesce(x.trade_count,0),x.source_key,
  coalesce(x.is_closed,false),now(),coalesce(x.metadata,'{}'::jsonb)
 from jsonb_to_recordset(p_candles) as x(symbol text,timeframe text,open_time timestamptz,close_time timestamptz,
  open numeric,high numeric,low numeric,close numeric,volume numeric,quote_volume numeric,
  trade_count bigint,source_key text,is_closed boolean,metadata jsonb)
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