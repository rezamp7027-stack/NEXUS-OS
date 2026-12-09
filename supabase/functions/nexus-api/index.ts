import { withSupabase } from "npm:@supabase/server@1.9.2";
import { coreResponse, resolveRequestId, resolveWorkspaceContext } from "../_shared/core.ts";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG=/^[a-z0-9][a-z0-9-]{1,62}$/;
const count=(rows:unknown,key:string)=>{const out:Record<string,number>={};if(Array.isArray(rows))for(const r of rows){const v=String((r as Record<string,unknown>)[key]??"unknown");out[v]=(out[v]??0)+1;}return out;};
Deno.serve(withSupabase({auth:"user"},async(req,ctx)=>{
 const requestId=resolveRequestId(req);
 const respond=(data:unknown,status=200)=>coreResponse(data,status,requestId);
 try{
  const {data:auth,error:authErr}=await ctx.supabase.auth.getUser();const user=auth.user;
  if(authErr||!user)return respond({error:"Authentication required."},401);
  const url=new URL(req.url),segments=url.pathname.split("/").filter(Boolean);
  // Supabase's gateway may forward either the full public path or the function-relative path.
  // Normalize both forms so /nexus-api/workspaces and /functions/v1/nexus-api/workspaces
  // resolve to the same application route.
  const functionIndex=segments.lastIndexOf("nexus-api");
  const route=functionIndex>=0?"/"+segments.slice(functionIndex+1).join("/"):(url.pathname||"/");
  const p=route.split("/").filter(Boolean);
  if(req.method==="GET"&&route==="/health")return respond({status:"authenticated",service:"nexus-api"});
  if(req.method==="GET"&&route==="/me")return respond({id:user.id,email:user.email??null});
  if(req.method==="GET"&&route==="/workspaces"){
   const {data,error}=await ctx.supabase.from("workspaces").select("id,name,slug,created_at").order("created_at",{ascending:false});
   if(error)return respond({error:"Workspace query failed."},502);return respond(data??[]);
  }
  if(req.method==="POST"&&route==="/workspaces"){
   let b:unknown;try{b=await req.json();}catch{return respond({error:"A valid JSON body is required."},400);}
   if(!b||typeof b!=="object"||Array.isArray(b))return respond({error:"Workspace name or slug is invalid."},422);
   const v=b as Record<string,unknown>,name=typeof v.name==="string"?v.name.trim():"",slug=typeof v.slug==="string"?v.slug:"";
   if(!name||name.length>120||!SLUG.test(slug))return respond({error:"Workspace name or slug is invalid."},422);
   const {data,error}=await ctx.supabase.rpc("create_workspace",{p_name:name,p_slug:slug});
   if(error||typeof data!=="string"||!UUID.test(data))return respond({error:"Workspace provisioning failed."},502);
   return respond({id:data,status:"created"},201);
  }
  if(req.method==="GET"&&p.length===3&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="context"){
   const resolved=await resolveWorkspaceContext(ctx.supabase,user.id,p[1]);
   if(!resolved.ok&&resolved.reason==="lookup_failed")return respond({error:"Workspace context lookup failed."},502);
   if(!resolved.ok)return respond({error:"Workspace not found."},404);
   return respond(resolved.context);
  }
  if(req.method==="GET"&&p.length===3&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="audit-events"){
   const resolved=await resolveWorkspaceContext(ctx.supabase,user.id,p[1]);
   if(!resolved.ok&&resolved.reason==="lookup_failed")return respond({error:"Workspace context lookup failed."},502);
   if(!resolved.ok)return respond({error:"Workspace not found."},404);
   if(!["owner","admin"].includes(resolved.context.role))return respond({error:"Audit history is restricted to workspace owners and admins."},403);
   const {data,error}=await ctx.supabase.from("audit_events").select("id,actor_user_id,event_type,resource_type,resource_id,event_payload,created_at").eq("workspace_id",p[1]).order("created_at",{ascending:false}).limit(200);
   if(error)return respond({error:"Audit history query failed."},502);
   return respond(data??[]);
  }
  if(req.method==="GET"&&p.length===3&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="jobs"){
   const statusFilter=url.searchParams.get("status");
   const allowedStatuses=["queued","running","retry_wait","succeeded","failed","cancelled","dead_letter"];
   if(statusFilter&&!allowedStatuses.includes(statusFilter))return respond({error:"Job status filter is invalid."},422);
   const limit=Math.min(100,Math.max(1,Number(url.searchParams.get("limit")??"50")||50));
   const resolved=await resolveWorkspaceContext(ctx.supabase,user.id,p[1]);
   if(!resolved.ok&&resolved.reason==="lookup_failed")return respond({error:"Workspace access check failed."},502);
   if(!resolved.ok)return respond({error:"Workspace not found."},404);
   let query=ctx.supabase.from("nexus_jobs").select("id,job_type,status,priority,attempts,max_attempts,error,result,request_id,created_at,updated_at,started_at,finished_at,available_at,requested_by").eq("workspace_id",p[1]).order("created_at",{ascending:false}).limit(limit);
   if(statusFilter)query=query.eq("status",statusFilter);
   const {data,error}=await query;
   if(error)return respond({error:"Job history query failed."},502);
   return respond(data??[]);
  }
  if(req.method==="POST"&&p.length===3&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="jobs"){
   const length=Number(req.headers.get("content-length")??"0");
   if(length>96*1024)return respond({error:"Job request exceeds the 96 KiB limit."},413);
   let body:unknown;try{body=await req.json();}catch{return respond({error:"A valid JSON body is required."},400);}
   if(!body||typeof body!=="object"||Array.isArray(body))return respond({error:"Job request must be a JSON object."},422);
   const value=body as Record<string,unknown>,jobType=typeof value.job_type==="string"?value.job_type:"",payload=value.payload??{};
   if(!/^[a-z][a-z0-9_.-]{2,100}$/.test(jobType)||!payload||typeof payload!=="object"||Array.isArray(payload))return respond({error:"Job type or payload is invalid."},422);
   if(new TextEncoder().encode(JSON.stringify(payload)).length>65536)return respond({error:"Job payload exceeds the 64 KiB limit."},413);
   const idempotencyHeader=req.headers.get("idempotency-key");
   const idempotencyKey=idempotencyHeader??(typeof value.idempotency_key==="string"?value.idempotency_key:null);
   if(idempotencyKey!==null&&(idempotencyKey.length<1||idempotencyKey.length>128))return respond({error:"Idempotency-Key must be between 1 and 128 characters."},422);
   const {data,error}=await ctx.supabase.rpc("nexus_enqueue_job",{
    p_workspace_id:p[1],p_job_type:jobType,p_payload:payload,p_idempotency_key:idempotencyKey,p_request_id:requestId
   });
   if(error){
    const status=error.code==="42501"?403:error.code==="28000"?401:error.code==="22023"?422:error.code==="23505"?409:502;
    return respond({error:"Job enqueue was rejected by the workspace policy or database."},status);
   }
   const job=Array.isArray(data)?data[0]:data;
   if(!job||typeof job!=="object"||!UUID.test(String((job as Record<string,unknown>).id??"")))return respond({error:"Job enqueue returned an invalid result."},502);
   const row=job as Record<string,unknown>;
   return respond({id:row.id,status:row.status,job_type:row.job_type,created_at:row.created_at,request_id:row.request_id},202);
  }
  if(req.method==="POST"&&p.length===5&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="jobs"&&UUID.test(p[3])&&p[4]==="retry"){
   const {data,error}=await ctx.supabase.rpc("nexus_retry_job",{p_job_id:p[3]});
   if(error){
    const status=error.code==="42501"?403:error.code==="P0002"?404:error.code==="55000"?409:error.code==="22023"?422:502;
    return respond({error:"Job retry was rejected."},status);
   }
   const job=Array.isArray(data)?data[0]:data;
   if(!job||typeof job!=="object"||(job as Record<string,unknown>).workspace_id!==p[1])return respond({error:"Job not found."},404);
   const row=job as Record<string,unknown>;
   return respond({id:row.id,status:row.status,attempts:row.attempts,available_at:row.available_at},202);
  }
  if(req.method==="GET"&&p.length===4&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="jobs"&&UUID.test(p[3])){
   const resolved=await resolveWorkspaceContext(ctx.supabase,user.id,p[1]);
   if(!resolved.ok&&resolved.reason==="lookup_failed")return respond({error:"Workspace access check failed."},502);
   if(!resolved.ok)return respond({error:"Workspace not found."},404);
   const {data,error}=await ctx.supabase.from("nexus_jobs").select("id,workspace_id,requested_by,job_type,status,priority,payload,result,error,request_id,attempts,max_attempts,available_at,created_at,updated_at,started_at,finished_at,cancelled_at,duration_ms").eq("workspace_id",p[1]).eq("id",p[3]).maybeSingle();
   if(error)return respond({error:"Job detail query failed."},502);
   if(!data)return respond({error:"Job not found."},404);
   const isPrivileged=["owner","admin"].includes(resolved.context.role);
   const {payload,...safeData}=data as Record<string,unknown>;
   return respond({...safeData,...(isPrivileged||data.requested_by===user.id?{payload}: {})});
  }
  if(req.method==="GET"&&p.length===5&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="jobs"&&UUID.test(p[3])&&p[4]==="events"){
   const resolved=await resolveWorkspaceContext(ctx.supabase,user.id,p[1]);
   if(!resolved.ok&&resolved.reason==="lookup_failed")return respond({error:"Workspace access check failed."},502);
   if(!resolved.ok)return respond({error:"Workspace not found."},404);
   const {data,error}=await ctx.supabase.from("nexus_job_events").select("id,event_type,from_status,to_status,details,created_at").eq("workspace_id",p[1]).eq("job_id",p[3]).order("created_at",{ascending:true}).limit(200);
   if(error)return respond({error:"Job event history query failed."},502);
   return respond(data??[]);
  }
  if(req.method==="POST"&&p.length===5&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="jobs"&&UUID.test(p[3])&&p[4]==="cancel"){
   const {data,error}=await ctx.supabase.rpc("nexus_cancel_job",{p_job_id:p[3]});
   if(error){
    const status=error.code==="42501"?403:error.code==="P0002"?404:error.code==="55000"?409:502;
    return respond({error:"Job cancellation was rejected."},status);
   }
   const job=Array.isArray(data)?data[0]:data;
   if(!job||typeof job!=="object"||(job as Record<string,unknown>).workspace_id!==p[1])return respond({error:"Job not found."},404);
   const row=job as Record<string,unknown>;
   return respond({id:row.id,status:row.status,cancelled_at:row.cancelled_at});
  }
  if(req.method==="GET"&&p.length===3&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="overview"){
   const wid=p[1],resolved=await resolveWorkspaceContext(ctx.supabase,user.id,p[1]),m=resolved.ok?{role:resolved.context.role}:null,me=!resolved.ok&&resolved.reason==="lookup_failed"?true:null;
   if(me)return respond({error:"Workspace access check failed."},502);if(!m)return respond({error:"Workspace not found."},404);
   const [s,r,a,strategies,backtests,observations]=await Promise.all([
     ctx.supabase.from("data_sources").select("id,status").eq("workspace_id",wid),
     ctx.supabase.from("ingestion_runs").select("id,status").eq("workspace_id",wid),
     ctx.supabase.from("alerts").select("id,status,severity").eq("workspace_id",wid),
     ctx.supabase.from("strategy_lab_runs").select("id",{count:"exact",head:true}).eq("workspace_id",wid),
     ctx.supabase.from("strategy_backtest_runs").select("id",{count:"exact",head:true}).eq("workspace_id",wid),
     ctx.supabase.from("market_observations").select("id",{count:"exact",head:true}).eq("workspace_id",wid)
    ]);
   const ap=["owner","admin"].includes(m.role)?await ctx.supabase.from("approvals").select("id,status").eq("workspace_id",wid):{data:[],error:null};
   if(s.error||r.error||a.error||strategies.error||backtests.error||observations.error||ap.error)return respond({error:"Workspace overview query failed."},502);
   return respond({workspace_id:wid,role:m.role,data_sources:count(s.data,"status"),ingestion_runs:count(r.data,"status"),alerts_by_status:count(a.data,"status"),alerts_by_severity:count(a.data,"severity"),approvals:count(ap.data,"status"),saved_strategies:strategies.count??0,backtest_runs:backtests.count??0,stored_market_observations:observations.count??0});
  }

  if(req.method==="GET"&&p.length===3&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="strategy-backtests"){
   const wid=p[1],resolved=await resolveWorkspaceContext(ctx.supabase,user.id,p[1]),m=resolved.ok?{role:resolved.context.role}:null,me=!resolved.ok&&resolved.reason==="lookup_failed"?true:null;
   if(me)return respond({error:"Workspace access check failed."},502);if(!m)return respond({error:"Workspace not found."},404);
   const {data,error}=await ctx.supabase.from("strategy_backtest_runs").select("id,strategy_key,symbol,entry_timeframe,structure_timeframe,data_source,quote_basis,data_from,data_to,metrics,status,created_at").eq("workspace_id",wid).order("created_at",{ascending:false}).limit(50);
   if(error)return respond({error:"Backtest history query failed."},502);return respond(data??[]);
  }
  if(req.method==="GET"&&p.length===5&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="strategy-backtests"&&UUID.test(p[3])&&p[4]==="trades"){
   const wid=p[1],runId=p[3],resolved=await resolveWorkspaceContext(ctx.supabase,user.id,wid),m=resolved.ok?{role:resolved.context.role}:null,me=!resolved.ok&&resolved.reason==="lookup_failed"?true:null;
   if(me)return respond({error:"Workspace access check failed."},502);if(!m)return respond({error:"Workspace not found."},404);
   const {data,error}=await ctx.supabase.from("strategy_backtest_trades").select("setup_id,side,leg,signal_time,entry_time,exit_time,entry_price,stop_price,target_price,exit_price,result_r,result_price,exit_reason,sweep_level,pinbar_time,confirmation_time").eq("workspace_id",wid).eq("backtest_run_id",runId).order("entry_time",{ascending:true}).limit(10000);
   if(error)return respond({error:"Backtest trade query failed."},502);return respond(data??[]);
  }
  if(req.method==="POST"&&p.length===3&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="strategy-backtests"){
   const wid=p[1],contentLength=Number(req.headers.get("content-length")??"0");
   if(contentLength>8*1024*1024)return respond({error:"Backtest payload exceeds the 8 MB limit."},413);
   let body:unknown;try{body=await req.json();}catch{return respond({error:"A valid JSON body is required."},400);}
   if(!body||typeof body!=="object"||Array.isArray(body))return respond({error:"Backtest payload is invalid."},422);
   const value=body as Record<string,unknown>,run=value.run,trades=value.trades;
   if(!run||typeof run!=="object"||Array.isArray(run)||!Array.isArray(trades)||trades.length>10000)return respond({error:"Backtest metadata or trade ledger is invalid."},422);
   const resolved=await resolveWorkspaceContext(ctx.supabase,user.id,wid);const m=resolved.ok?{role:resolved.context.role}:null;const me=!resolved.ok&&resolved.reason==="lookup_failed"?true:null;
   if(me)return respond({error:"Workspace access check failed."},502);if(!m)return respond({error:"Workspace not found."},404);
   if(!["owner","admin","analyst"].includes(m.role))return respond({error:"Analyst permission is required to save backtests."},403);
   const runData=run as Record<string,unknown>;
   if(runData.symbol!=="XAUUSD"||runData.entry_timeframe!=="5m"||runData.structure_timeframe!=="1h"||runData.quote_basis!=="bid_ask")return respond({error:"Only XAUUSD M5/H1 BID/ASK backtests can be saved."},422);
   const {data,error}=await ctx.supabase.rpc("create_strategy_backtest",{p_workspace_id:wid,p_run:runData,p_trades:trades});
   if(error||typeof data!=="string"||!UUID.test(data))return respond({error:"Backtest persistence failed validation or database constraints."},422);
   return respond({id:data,status:"completed",trade_legs:trades.length},201);
  }

  if(req.method==="GET"&&p.length===3&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="strategy-lab-runs"){
   const wid=p[1],resolved=await resolveWorkspaceContext(ctx.supabase,user.id,p[1]),m=resolved.ok?{role:resolved.context.role}:null,me=!resolved.ok&&resolved.reason==="lookup_failed"?true:null;
   if(me)return respond({error:"Workspace access check failed."},502);if(!m)return respond({error:"Workspace not found."},404);
   const {data,error}=await ctx.supabase.from("strategy_lab_runs").select("id,strategy_key,symbol,entry_timeframe,structure_timeframe,data_from,data_to,data_source,quote_basis,parameters,metrics,status,created_at").eq("workspace_id",wid).order("created_at",{ascending:false}).limit(50);
   if(error)return respond({error:"Strategy lab history query failed."},502);return respond(data??[]);
  }
  if(req.method==="GET"&&p.length===5&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="strategy-lab-runs"&&UUID.test(p[3])&&p[4]==="trades"){
   const wid=p[1],runId=p[3],resolved=await resolveWorkspaceContext(ctx.supabase,user.id,wid),m=resolved.ok?{role:resolved.context.role}:null,me=!resolved.ok&&resolved.reason==="lookup_failed"?true:null;
   if(me)return respond({error:"Workspace access check failed."},502);if(!m)return respond({error:"Workspace not found."},404);
   const {data,error}=await ctx.supabase.from("strategy_lab_trades").select("strategy_key,side,regime,signal_time,entry_time,exit_time,entry_price,stop_price,target_price,exit_price,result_r,exit_reason").eq("workspace_id",wid).eq("run_id",runId).order("entry_time",{ascending:true}).limit(20000);
   if(error)return respond({error:"Strategy lab trade query failed."},502);return respond(data??[]);
  }
  if(req.method==="POST"&&p.length===3&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="strategy-lab-runs"){
   const wid=p[1],contentLength=Number(req.headers.get("content-length")??"0");
   if(contentLength>8*1024*1024)return respond({error:"Strategy lab payload exceeds the 8 MB limit."},413);
   let body:unknown;try{body=await req.json();}catch{return respond({error:"A valid JSON body is required."},400);}
   if(!body||typeof body!=="object"||Array.isArray(body))return respond({error:"Strategy lab payload is invalid."},422);
   const value=body as Record<string,unknown>,run=value.run,trades=value.trades;
   if(!run||typeof run!=="object"||Array.isArray(run)||!Array.isArray(trades)||trades.length>20000)return respond({error:"Strategy lab metadata or trade ledger is invalid."},422);
   const resolved=await resolveWorkspaceContext(ctx.supabase,user.id,wid);const m=resolved.ok?{role:resolved.context.role}:null;const me=!resolved.ok&&resolved.reason==="lookup_failed"?true:null;
   if(me)return respond({error:"Workspace access check failed."},502);if(!m)return respond({error:"Workspace not found."},404);
   if(!["owner","admin","analyst"].includes(m.role))return respond({error:"Analyst permission is required to save strategy lab runs."},403);
   const runData=run as Record<string,unknown>;
   if(runData.symbol!=="XAUUSD"||runData.entry_timeframe!=="5m"||runData.structure_timeframe!=="1h"||!["bid_ask","reference_ohlc","synthetic_spread"].includes(String(runData.quote_basis)))return respond({error:"Strategy lab instrument, timeframe or quote basis is invalid."},422);
   const {data,error}=await ctx.supabase.rpc("create_strategy_lab_run",{p_workspace_id:wid,p_run:runData,p_trades:trades});
   if(error||typeof data!=="string"||!UUID.test(data))return respond({error:"Strategy lab persistence failed validation or database constraints."},422);
   return respond({id:data,status:"completed",trades:trades.length},201);
  }
  if(req.method==="GET"&&p.length===3&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="market-candles"){
   const wid=p[1],symbol=(url.searchParams.get("symbol")??"").toUpperCase(),timeframe=url.searchParams.get("timeframe")??"";
   const allowedTimeframes=["1m","5m","10m","30m","1h"];
   if(!/^[A-Z0-9]{2,20}USDT$/.test(symbol)||!allowedTimeframes.includes(timeframe))return respond({error:"Symbol or timeframe is invalid."},422);
   const limit=Math.min(1000,Math.max(1,Number(url.searchParams.get("limit")??"500")||500));
   const resolved=await resolveWorkspaceContext(ctx.supabase,user.id,wid);const m=resolved.ok?{role:resolved.context.role}:null;const me=!resolved.ok&&resolved.reason==="lookup_failed"?true:null;
   if(me)return respond({error:"Workspace access check failed."},502);if(!m)return respond({error:"Workspace not found."},404);
   const {data,error}=await ctx.supabase.from("market_candles").select("symbol,timeframe,open_time,close_time,open,high,low,close,volume,quote_volume,trade_count,source_key,is_closed,ingested_at,metadata").eq("workspace_id",wid).eq("symbol",symbol).eq("timeframe",timeframe).order("open_time",{ascending:false}).limit(limit);
   if(error)return respond({error:"Market candle history query failed."},502);
   // Fetch the newest bounded window, then restore chronological order for chart consumers.
   return respond((data??[]).reverse());
  }
  if(req.method==="GET"&&p.length===3&&p[0]==="workspaces"&&UUID.test(p[1])){
   const wid=p[1],resource=p[2];
   const specs:Record<string,{table:string;columns:string;sort:string}>={
    "data-sources":{table:"data_sources",columns:"id,name,source_type,status,created_at,updated_at",sort:"created_at"},
    "ingestion-runs":{table:"ingestion_runs",columns:"id,data_source_id,status,started_at,finished_at,records_seen,records_written,error_summary,metadata,created_at",sort:"created_at"},
    "market-observations":{table:"market_observations",columns:"id,observed_at,ingested_at,price,currency,source_key,metadata,market_assets(symbol,asset_class,display_name)",sort:"observed_at"},
    "alerts":{table:"alerts",columns:"id,alert_key,severity,title,body,status,metadata,created_at,resolved_at",sort:"created_at"},
    "approvals":{table:"approvals",columns:"id,action_type,action_payload,status,requested_at,reviewed_at,requested_by,reviewed_by",sort:"requested_at"}
   };
   const spec=specs[resource];
   if(!spec)return respond({error:"Route not found."},404);
   const resolved=await resolveWorkspaceContext(ctx.supabase,user.id,wid);const m=resolved.ok?{role:resolved.context.role}:null;const me=!resolved.ok&&resolved.reason==="lookup_failed"?true:null;
   if(me)return respond({error:"Workspace access check failed."},502);if(!m)return respond({error:"Workspace not found."},404);
   if(resource==="approvals"&&!["owner","admin"].includes(m.role))return respond({error:"Approvals are available to workspace owners and admins."},403);
   const db:any=ctx.supabase;
   const {data,error}=await db.from(spec.table).select(spec.columns).eq("workspace_id",wid).order(spec.sort,{ascending:false}).limit(500);
   if(error)return respond({error:"Workspace resource query failed."},502);return respond(data??[]);
  }
  return respond({error:"Route not found."},404);
 }catch(e){console.error("nexus-api request failed",{request_id:requestId,error_type:e instanceof Error?e.name:"unknown"});return respond({error:"The request could not be completed."},502);}
}));
