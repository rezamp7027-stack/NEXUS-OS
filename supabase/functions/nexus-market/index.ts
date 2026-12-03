import { withSupabase } from "@supabase/server";

const SYMBOLS = [
  "BTCUSDT","ETHUSDT","BNBUSDT","SOLUSDT","XRPUSDT","ADAUSDT","DOGEUSDT","TRXUSDT","TONUSDT","LINKUSDT",
  "AVAXUSDT","DOTUSDT","LTCUSDT","BCHUSDT","XLMUSDT","NEARUSDT","UNIUSDT","ETCUSDT","APTUSDT","ATOMUSDT",
];
const INTERVALS = ["1m","5m","30m","1h"] as const;
const BINANCE_HOSTS = ["https://data-api.binance.vision","https://api.binance.com","https://api1.binance.com"];
const BYBIT_INTERVAL: Record<string,string> = {"1m":"1","5m":"5","30m":"30","1h":"60"};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Candle = {
  symbol:string; timeframe:string; open_time:string; close_time:string;
  open:string; high:string; low:string; close:string; volume:string; quote_volume:string;
  trade_count:number; source_key:string; is_closed:boolean; metadata:Record<string,unknown>;
};

function json(data:unknown,status=200):Response {
  return Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
}
async function requestJson(url:string):Promise<any> {
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try {
    const response=await fetch(url,{signal:controller.signal,headers:{"Accept":"application/json"}});
    if(!response.ok)throw new Error("HTTP "+response.status);
    return await response.json();
  } finally {clearTimeout(timer);}
}
async function loadInterval(symbol:string,interval:string):Promise<{candles:Candle[],provider:string}> {
  let lastError:unknown;
  for(const host of BINANCE_HOSTS) {
    try {
      const limit=(interval==="5m"||interval==="1h")?1000:500;
      const rows=await requestJson(host+"/api/v3/klines?symbol="+symbol+"&interval="+interval+"&limit="+limit);
      if(!Array.isArray(rows)||!rows.length)throw new Error("Empty Binance response");
      const now=Date.now();
      return {provider:"Binance Spot",candles:rows.map((r:any)=>({
        symbol,timeframe:interval,open_time:new Date(Number(r[0])).toISOString(),close_time:new Date(Number(r[6])).toISOString(),
        open:String(r[1]),high:String(r[2]),low:String(r[3]),close:String(r[4]),volume:String(r[5]),quote_volume:String(r[7]),
        trade_count:Number(r[8])||0,source_key:"binance-spot",is_closed:Number(r[6])<now,
        metadata:{provider:"Binance Spot",interval,exchange_timezone:"UTC",source_endpoint:"/api/v3/klines"}
      }))};
    } catch(error) {lastError=error;}
  }
  const payload=await requestJson("https://api.bybit.com/v5/market/kline?category=spot&symbol="+symbol+"&interval="+BYBIT_INTERVAL[interval]+"&limit="+(interval==="5m"?1000:500));
  if(payload.retCode!==0||!Array.isArray(payload.result?.list)||!payload.result.list.length)throw lastError??new Error("Bybit response invalid");
  const now=Date.now(),duration=Number(BYBIT_INTERVAL[interval])*60_000;
  return {provider:"Bybit Spot",candles:payload.result.list.slice().reverse().map((r:any)=>({
    symbol,timeframe:interval,open_time:new Date(Number(r[0])).toISOString(),close_time:new Date(Number(r[0])+duration-1).toISOString(),
    open:String(r[1]),high:String(r[2]),low:String(r[3]),close:String(r[4]),volume:String(r[5]),quote_volume:String(r[6]),
    trade_count:0,source_key:"bybit-spot",is_closed:Number(r[0])+duration-1<now,
    metadata:{provider:"Bybit Spot",interval,exchange_timezone:"UTC",source_endpoint:"/v5/market/kline"}
  }))};
}
function aggregate10m(input:Candle[]):Candle[] {
  const buckets=new Map<number,Candle[]>();
  for(const c of input) {
    const t=Date.parse(c.open_time),bucket=Math.floor(t/600_000)*600_000;
    const rows=buckets.get(bucket)??[];rows.push(c);buckets.set(bucket,rows);
  }
  return [...buckets.entries()].sort((a,b)=>a[0]-b[0]).map(([bucket,rows])=>{
    rows.sort((a,b)=>Date.parse(a.open_time)-Date.parse(b.open_time));
    const first=rows[0],last=rows[rows.length-1];
    const high=rows.reduce((v,x)=>Math.max(v,Number(x.high)),Number.NEGATIVE_INFINITY);
    const low=rows.reduce((v,x)=>Math.min(v,Number(x.low)),Number.POSITIVE_INFINITY);
    const volume=rows.reduce((v,x)=>v+Number(x.volume),0);
    const quote=rows.reduce((v,x)=>v+Number(x.quote_volume),0);
    const closed=Date.parse(last.close_time)<Date.now();
    return {...first,timeframe:"10m",open_time:new Date(bucket).toISOString(),close_time:new Date(bucket+599_999).toISOString(),
      high:String(high),low:String(low),close:last.close,volume:String(volume),quote_volume:String(quote),
      trade_count:rows.reduce((v,x)=>v+x.trade_count,0),is_closed:closed,
      metadata:{...first.metadata,derived:true,aggregation:"UTC-aligned 2 x 5m OHLCV"}};
  });
}
async function mapLimit<T,R>(items:T[],limit:number,fn:(item:T)=>Promise<R>):Promise<R[]> {
  const out:R[]=new Array(items.length);let next=0;
  await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{
    while(true){const i=next++;if(i>=items.length)return;out[i]=await fn(items[i]);}
  }));
  return out;
}

Deno.serve(withSupabase({auth:"user"},async(req,ctx)=>{
  if(req.method!=="POST")return json({error:"Method not allowed."},405);
  const {data:authData,error:authError}=await ctx.supabase.auth.getUser();
  const user=authData.user;
  if(authError||!user)return json({error:"Authentication required."},401);
  let body:unknown;
  try{body=await req.json();}catch{return json({error:"A valid JSON body is required."},400);}
  if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Request body is invalid."},422);
  const workspaceId=(body as Record<string,unknown>).workspace_id;
  if(typeof workspaceId!=="string"||!UUID.test(workspaceId))return json({error:"Workspace ID is invalid."},422);
  const {data:membership,error:membershipError}=await ctx.supabase.from("workspace_members")
    .select("role").eq("workspace_id",workspaceId).eq("user_id",user.id).maybeSingle();
  if(membershipError)return json({error:"Workspace authorization check failed."},502);
  if(!membership)return json({error:"Workspace not found."},404);
  if(!["owner","admin","analyst"].includes(membership.role))return json({error:"Analyst permission is required to sync market data."},403);

  const requested=(body as Record<string,unknown>).symbols;\n  const symbols=Array.isArray(requested)?[...new Set(requested.filter((x):x is string=>typeof x==="string").map(x=>x.toUpperCase()).filter(x=>/^[A-Z0-9]{2,20}USDT$/.test(x)))].slice(0,20):SYMBOLS;\n  if(!symbols.length)return json({error:"At least one valid USDT symbol is required."},422);\n  const started=Date.now(),failures:{symbol:string;reason:string}[]=[],providers:Record<string,number>={},timeframes:Record<string,number>={};
  let written=0;
  const results=await mapLimit(symbols,4,async(symbol)=>{
    try{
      const fetched=await Promise.all(INTERVALS.map(tf=>loadInterval(symbol,tf)));
      const candles:Candle[]=fetched.flatMap(x=>x.candles);
      const oneMinute=fetched[0];
      candles.push(...aggregate10m(fetched[1].candles));
      if(candles.length>4000)throw new Error("Candle batch limit exceeded");
      const {data,error}=await ctx.supabaseAdmin.rpc("nexus_upsert_market_candles",{
        p_workspace_id:workspaceId,p_candles:candles
      });
      if(error||!data||data.status!=="succeeded")throw new Error("Database candle upsert failed");
      for(const row of candles){providers[row.source_key]=(providers[row.source_key]??0)+1;timeframes[row.timeframe]=(timeframes[row.timeframe]??0)+1;}
      return Number(data.records_written??0);
    }catch(error){
      failures.push({symbol,reason:error instanceof Error?error.message:"Unknown provider/database error"});
      return 0;
    }
  });
  written=results.reduce((a,b)=>a+b,0);
  const response={status:failures.length===0?"succeeded":written>0?"partial":"failed",
    workspace_id:workspaceId,symbols_requested:symbols.length,symbols_succeeded:symbols.length-failures.length,
    symbols_failed:failures.length,candles_upserted:written,providers,timeframes,failures,
    duration_ms:Date.now()-started,completed_at:new Date().toISOString()};
  return json(response,200);
}));
