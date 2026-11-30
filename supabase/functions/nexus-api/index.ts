import { withSupabase } from "npm:@supabase/server@1.9.2";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG=/^[a-z0-9][a-z0-9-]{1,62}$/;
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const count=(rows:unknown,key:string)=>{const out:Record<string,number>={};if(Array.isArray(rows))for(const r of rows){const v=String((r as Record<string,unknown>)[key]??"unknown");out[v]=(out[v]??0)+1;}return out;};
Deno.serve(withSupabase({auth:"user"},async(req,ctx)=>{
 try{
  const {data:auth,error:authErr}=await ctx.supabase.auth.getUser();const user=auth.user;
  if(authErr||!user)return json({error:"Authentication required."},401);
  const url=new URL(req.url),prefix="/functions/v1/nexus-api";
  const route=url.pathname.startsWith(prefix)?url.pathname.slice(prefix.length)||"/":url.pathname;
  const p=route.split("/").filter(Boolean);
  if(req.method==="GET"&&route==="/health")return json({status:"authenticated",service:"nexus-api"});
  if(req.method==="GET"&&route==="/me")return json({id:user.id,email:user.email??null});
  if(req.method==="GET"&&route==="/workspaces"){
   const {data,error}=await ctx.supabase.from("workspaces").select("id,name,slug,created_at").order("created_at",{ascending:false});
   if(error)return json({error:"Workspace query failed."},502);return json(data??[]);
  }
  if(req.method==="POST"&&route==="/workspaces"){
   let b:unknown;try{b=await req.json();}catch{return json({error:"A valid JSON body is required."},400);}
   if(!b||typeof b!=="object"||Array.isArray(b))return json({error:"Workspace name or slug is invalid."},422);
   const v=b as Record<string,unknown>,name=typeof v.name==="string"?v.name.trim():"",slug=typeof v.slug==="string"?v.slug:"";
   if(!name||name.length>120||!SLUG.test(slug))return json({error:"Workspace name or slug is invalid."},422);
   const {data,error}=await ctx.supabase.rpc("create_workspace",{p_name:name,p_slug:slug});
   if(error||typeof data!=="string"||!UUID.test(data))return json({error:"Workspace provisioning failed."},502);
   return json({id:data,status:"created"},201);
  }
  if(req.method==="GET"&&p.length===3&&p[0]==="workspaces"&&UUID.test(p[1])&&p[2]==="overview"){
   const wid=p[1],{data:m,error:me}=await ctx.supabase.from("workspace_members").select("role").eq("workspace_id",wid).eq("user_id",user.id).maybeSingle();
   if(me)return json({error:"Workspace access check failed."},502);if(!m)return json({error:"Workspace not found."},404);
   const [s,r,a]=await Promise.all([ctx.supabase.from("data_sources").select("id,status").eq("workspace_id",wid),ctx.supabase.from("ingestion_runs").select("id,status").eq("workspace_id",wid),ctx.supabase.from("alerts").select("id,status,severity").eq("workspace_id",wid)]);
   const ap=["owner","admin"].includes(m.role)?await ctx.supabase.from("approvals").select("id,status").eq("workspace_id",wid):{data:[],error:null};
   if(s.error||r.error||a.error||ap.error)return json({error:"Workspace overview query failed."},502);
   return json({workspace_id:wid,role:m.role,data_sources:count(s.data,"status"),ingestion_runs:count(r.data,"status"),alerts_by_status:count(a.data,"status"),alerts_by_severity:count(a.data,"severity"),approvals:count(ap.data,"status")});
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
   if(!spec)return json({error:"Route not found."},404);
   const {data:m,error:me}=await ctx.supabase.from("workspace_members").select("role").eq("workspace_id",wid).eq("user_id",user.id).maybeSingle();
   if(me)return json({error:"Workspace access check failed."},502);if(!m)return json({error:"Workspace not found."},404);
   if(resource==="approvals"&&!["owner","admin"].includes(m.role))return json({error:"Approvals are available to workspace owners and admins."},403);
   const db:any=ctx.supabase;
   const {data,error}=await db.from(spec.table).select(spec.columns).eq("workspace_id",wid).order(spec.sort,{ascending:false}).limit(500);
   if(error)return json({error:"Workspace resource query failed."},502);return json(data??[]);
  }
  return json({error:"Route not found."},404);
 }catch(e){console.error("nexus-api request failed",{error_type:e instanceof Error?e.name:"unknown"});return json({error:"The request could not be completed."},502);}
}));
