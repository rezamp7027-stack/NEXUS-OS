import { withSupabase } from "@supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SYMBOL = /^[A-Z0-9]{2,20}USDT$/;
const BINANCE = ["https://data-api.binance.vision", "https://api.binance.com", "https://api1.binance.com"];
const FEE = 0.0005;
const SLIPPAGE = 0.0002;
type Candle = { time:number; open:number; high:number; low:number; close:number; volume:number; quoteVolume:number; tradeCount:number; source:string; openTime:string; closeTime:string; closed:boolean };
type Metric = { totalTrades:number; winRate:number|null; profitFactor:number|null; netReturnPct:number|null; maxDrawdownPct:number|null; expectancyPct:number|null; avgTradePct:number|null; sharpePerTrade:number|null; };
const json = (body:unknown,status=200) => Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const finite = (n:unknown) => typeof n==="number" && Number.isFinite(n);
async function getJson(url:string,timeout=9000):Promise<any>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
  try{const r=await fetch(url,{signal:controller.signal,headers:{"Accept":"application/json","User-Agent":"NEXUS-OS/2.0"}});if(!r.ok)throw new Error("HTTP "+r.status);return await r.json();}
  finally{clearTimeout(timer);}
}
async function fetchKlines(symbol:string,interval:string,limit:number):Promise<Candle[]>{
  let last:unknown;
  for(const host of BINANCE){
    try{
      const rows=await getJson(host+"/api/v3/klines?symbol="+symbol+"&interval="+interval+"&limit="+limit);
      if(!Array.isArray(rows)||!rows.length)throw new Error("Empty kline response");
      return rows.map((r:any)=>({time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5]),quoteVolume:Number(r[7]),tradeCount:Number(r[8])||0,source:"binance-spot",openTime:new Date(Number(r[0])).toISOString(),closeTime:new Date(Number(r[6])).toISOString(),closed:Number(r[6])<Date.now()}));
    }catch(e){last=e;}
  }
  const bybitInterval:Record<string,string>={"1m":"1","5m":"5","30m":"30","1h":"60"};
  const r=await getJson("https://api.bybit.com/v5/market/kline?category=spot&symbol="+symbol+"&interval="+bybitInterval[interval]+"&limit="+limit);
  if(r.retCode!==0||!Array.isArray(r.result?.list)||!r.result.list.length)throw last??new Error("Both candle providers failed");
  const duration=Number(bybitInterval[interval])*60000;
  return r.result.list.slice().reverse().map((x:any)=>({time:Number(x[0]),open:Number(x[1]),high:Number(x[2]),low:Number(x[3]),close:Number(x[4]),volume:Number(x[5]),quoteVolume:Number(x[6]),tradeCount:0,source:"bybit-spot",openTime:new Date(Number(x[0])).toISOString(),closeTime:new Date(Number(x[0])+duration-1).toISOString(),closed:Number(x[0])+duration-1<Date.now()}));
}
function aggregate(input:Candle[],minutes:number):Candle[]{
  const width=minutes*60000,buckets=new Map<number,Candle[]>();
  for(const c of input){const k=Math.floor(c.time/width)*width,a=buckets.get(k)??[];a.push(c);buckets.set(k,a);}
  return [...buckets.entries()].sort((a,b)=>a[0]-b[0]).map(([t,a])=>{a.sort((x,y)=>x.time-y.time);const f=a[0],l=a[a.length-1];return {time:t,open:f.open,high:Math.max(...a.map(x=>x.high)),low:Math.min(...a.map(x=>x.low)),close:l.close,volume:a.reduce((s,x)=>s+x.volume,0),quoteVolume:a.reduce((s,x)=>s+x.quoteVolume,0),tradeCount:a.reduce((s,x)=>s+x.tradeCount,0),source:f.source,openTime:new Date(t).toISOString(),closeTime:new Date(t+width-1).toISOString(),closed:l.closed&&a.length>=minutes/5};});
}
function toDb(symbol:string,tf:string,rows:Candle[]){
  return rows.map(c=>({symbol,timeframe:tf,open_time:c.openTime,close_time:c.closeTime,open:String(c.open),high:String(c.high),low:String(c.low),close:String(c.close),volume:String(c.volume),quote_volume:String(c.quoteVolume),trade_count:c.tradeCount,source_key:c.source,is_closed:c.closed,metadata:{provider:c.source==="binance-spot"?"Binance Spot":"Bybit Spot",engine:"nexus-intelligence",interval:tf}}));
}
function ema(values:number[],period:number):(number|null)[]{const out:(number|null)[]=Array(values.length).fill(null);if(values.length<period)return out;let s=0;for(let i=0;i<period;i++)s+=values[i];let e=s/period;out[period-1]=e;const k=2/(period+1);for(let i=period;i<values.length;i++){e=values[i]*k+e*(1-k);out[i]=e;}return out;}
function sma(values:number[],period:number):(number|null)[]{return values.map((_,i)=>i+1<period?null:values.slice(i-period+1,i+1).reduce((a,b)=>a+b,0)/period);}
function atr(rows:Candle[],period=14):(number|null)[]{const tr=rows.map((c,i)=>i===0?c.high-c.low:Math.max(c.high-c.low,Math.abs(c.high-rows[i-1].close),Math.abs(c.low-rows[i-1].close)));const out:(number|null)[]=Array(rows.length).fill(null);if(rows.length<period)return out;let v=tr.slice(0,period).reduce((a,b)=>a+b,0)/period;out[period-1]=v;for(let i=period;i<rows.length;i++){v=(v*(period-1)+tr[i])/period;out[i]=v;}return out;}
function rsi(values:number[],period=14):(number|null)[]{const out:(number|null)[]=Array(values.length).fill(null);if(values.length<=period)return out;let up=0,down=0;for(let i=1;i<=period;i++){const d=values[i]-values[i-1];up+=Math.max(d,0);down+=Math.max(-d,0);}let ag=up/period,al=down/period;out[period]=al===0?100:100-100/(1+ag/al);for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];ag=(ag*(period-1)+Math.max(d,0))/period;al=(al*(period-1)+Math.max(-d,0))/period;out[i]=al===0?100:100-100/(1+ag/al);}return out;}
function rollingStd(values:number[],period:number):(number|null)[]{return values.map((_,i)=>{if(i+1<period)return null;const a=values.slice(i-period+1,i+1),m=a.reduce((s,x)=>s+x,0)/period;return Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/period);});}
function indicators(rows:Candle[]){
  const close=rows.map(x=>x.close),high=rows.map(x=>x.high),low=rows.map(x=>x.low),vol=rows.map(x=>x.volume);
  const e9=ema(close,9),e20=ema(close,20),e50=ema(close,50),e200=ema(close,200),r=rsi(close),a=atr(rows),m12=ema(close,12),m26=ema(close,26),macd=close.map((_,i)=>m12[i]!==null&&m26[i]!==null?(m12[i] as number)-(m26[i] as number):null);
  const macdValues=macd.map(x=>x??0),sig=ema(macdValues,9),hist=macd.map((x,i)=>x!==null&&sig[i]!==null?x-(sig[i] as number):null);
  const mid=sma(close,20),sd=rollingStd(close,20),upper=mid.map((x,i)=>x!==null&&sd[i]!==null?x+2*(sd[i] as number):null),lower=mid.map((x,i)=>x!==null&&sd[i]!==null?x-2*(sd[i] as number):null);
  const obv:number[]=Array(rows.length).fill(0);for(let i=1;i<rows.length;i++)obv[i]=obv[i-1]+(close[i]>close[i-1]?vol[i]:close[i]<close[i-1]?-vol[i]:0);
  const vwap:number[]=[],dayVol=new Map<string,{pv:number;v:number}>();for(let i=0;i<rows.length;i++){const day=new Date(rows[i].time).toISOString().slice(0,10),x=dayVol.get(day)??{pv:0,v:0},typ=(high[i]+low[i]+close[i])/3;x.pv+=typ*vol[i];x.v+=vol[i];dayVol.set(day,x);vwap[i]=x.v?x.pv/x.v:close[i];}
  const stoch:(number|null)[]=rows.map((_,i)=>{if(i<13)return null;const hh=Math.max(...high.slice(i-13,i+1)),ll=Math.min(...low.slice(i-13,i+1));return hh===ll?50:(close[i]-ll)/(hh-ll)*100;});
  const plus:number[]=[],minus:number[]=[],dx:(number|null)[]=Array(rows.length).fill(null);for(let i=0;i<rows.length;i++){if(i===0){plus[i]=0;minus[i]=0;continue;}const up=high[i]-high[i-1],dn=low[i-1]-low[i];plus[i]=up>dn&&up>0?up:0;minus[i]=dn>up&&dn>0?dn:0;}
  const adx:(number|null)[]=Array(rows.length).fill(null);for(let i=14;i<rows.length;i++){const tr=rows.slice(i-13,i+1).reduce((s,c,j)=>{const prev=rows[i-13+j-1];return s+Math.max(c.high-c.low,prev?Math.abs(c.high-prev.close):0,prev?Math.abs(c.low-prev.close):0);},0);const p=plus.slice(i-13,i+1).reduce((s,x)=>s+x,0),n=minus.slice(i-13,i+1).reduce((s,x)=>s+x,0),pdi=tr?p/tr*100:0,ndi=tr?n/tr*100:0;dx[i]=pdi+ndi?Math.abs(pdi-ndi)/(pdi+ndi)*100:0;if(i>=27){const recent=dx.slice(i-13,i+1).filter((x):x is number=>x!==null);if(recent.length)adx[i]=recent.reduce((s,x)=>s+x,0)/recent.length;}}
  return {e9,e20,e50,e200,rsi:r,atr:a,macd,hist,bbMid:mid,bbUpper:upper,bbLower:lower,obv,vwap,stoch,adx};
}
function pct(a:number,b:number){return b?((a/b)-1)*100:0;}
function qtile(values:number[],q:number){if(!values.length)return null;const s=[...values].sort((a,b)=>a-b),p=(s.length-1)*q,i=Math.floor(p),f=p-i;return s[i+1]===undefined?s[i]:s[i]+f*(s[i+1]-s[i]);}
function regimeAt(i:number,rows:Candle[],ind:ReturnType<typeof indicators>){const c=rows[i].close,e50=ind.e50[i],e200=ind.e200[i];if(e50===null||e200===null)return "unclassified";if(c<e50&&e50<e200)return "bear";if(c>e50&&e50>e200)return "bull";return "range";}
function metrics(trades:{ret:number}[]):Metric{
  if(!trades.length)return {totalTrades:0,winRate:null,profitFactor:null,netReturnPct:null,maxDrawdownPct:null,expectancyPct:null,avgTradePct:null,sharpePerTrade:null};
  let eq=1,peak=1,maxDd=0,grossWin=0,grossLoss=0,sum=0,sumSq=0,wins=0;
  for(const t of trades){eq*=1+t.ret;peak=Math.max(peak,eq);maxDd=Math.max(maxDd,(peak-eq)/peak);sum+=t.ret;sumSq+=t.ret*t.ret;if(t.ret>0){wins++;grossWin+=t.ret;}else grossLoss+=Math.abs(t.ret);}
  const mean=sum/trades.length,variance=Math.max(0,sumSq/trades.length-mean*mean),sd=Math.sqrt(variance);
  return {totalTrades:trades.length,winRate:wins/trades.length*100,profitFactor:grossLoss?grossWin/grossLoss:grossWin?null:0,netReturnPct:(eq-1)*100,maxDrawdownPct:maxDd*100,expectancyPct:mean*100,avgTradePct:mean*100,sharpePerTrade:sd?mean/sd*Math.sqrt(trades.length):null};
}
function makeSignals(rows:Candle[],ind:ReturnType<typeof indicators>){
  const n=rows.length,signals:Record<string,number[]>={
    "EMA 20/50 crossover":Array(n).fill(0),"RSI 14 reversal":Array(n).fill(0),"MACD zero cross":Array(n).fill(0),
    "Bollinger re-entry":Array(n).fill(0),"Donchian 20 breakout":Array(n).fill(0),"Supertrend proxy":Array(n).fill(0),
    "12h momentum":Array(n).fill(0),"VWAP deviation":Array(n).fill(0)
  };
  const stDir:number[]=Array(n).fill(0);for(let i=14;i<n;i++){const av=ind.atr[i];if(av===null)continue;const mid=(rows[i].high+rows[i].low)/2,band=mid+2.5*av;stDir[i]=rows[i].close>band?1:rows[i].close<mid-2.5*av?-1:(stDir[i-1]||0);}
  for(let i=2;i<n;i++){
    const c=rows[i].close,prev=rows[i-1].close;
    if(ind.e20[i-1]!==null&&ind.e50[i-1]!==null&&ind.e20[i]!==null&&ind.e50[i]!==null){if((ind.e20[i-1] as number)<(ind.e50[i-1] as number)&&(ind.e20[i] as number)>=(ind.e50[i] as number))signals["EMA 20/50 crossover"][i]=1;if((ind.e20[i-1] as number)>(ind.e50[i-1] as number)&&(ind.e20[i] as number)<=(ind.e50[i] as number))signals["EMA 20/50 crossover"][i]=-1;}
    if(ind.rsi[i-1]!==null&&ind.rsi[i]!==null){if((ind.rsi[i-1] as number)<30&&(ind.rsi[i] as number)>=30)signals["RSI 14 reversal"][i]=1;if((ind.rsi[i-1] as number)>70&&(ind.rsi[i] as number)<=70)signals["RSI 14 reversal"][i]=-1;}
    if(ind.hist[i-1]!==null&&ind.hist[i]!==null){if((ind.hist[i-1] as number)<=0&&(ind.hist[i] as number)>0)signals["MACD zero cross"][i]=1;if((ind.hist[i-1] as number)>=0&&(ind.hist[i] as number)<0)signals["MACD zero cross"][i]=-1;}
    if(ind.bbLower[i-1]!==null&&ind.bbUpper[i-1]!==null&&ind.bbLower[i]!==null&&ind.bbUpper[i]!==null){if(prev<(ind.bbLower[i-1] as number)&&c>=(ind.bbLower[i] as number))signals["Bollinger re-entry"][i]=1;if(prev>(ind.bbUpper[i-1] as number)&&c<=(ind.bbUpper[i] as number))signals["Bollinger re-entry"][i]=-1;}
    if(i>=20){const hh=Math.max(...rows.slice(i-20,i).map(x=>x.high)),ll=Math.min(...rows.slice(i-20,i).map(x=>x.low));if(c>hh)signals["Donchian 20 breakout"][i]=1;if(c<ll)signals["Donchian 20 breakout"][i]=-1;}
    if(stDir[i]!==0&&stDir[i-1]!==0&&stDir[i]!==stDir[i-1])signals["Supertrend proxy"][i]=stDir[i];
    if(i>=12){const mom=pct(c,rows[i-12].close);if(mom>2.5)signals["12h momentum"][i]=1;if(mom< -2.5)signals["12h momentum"][i]=-1;}
    if(ind.vwap[i]>0){const dev=pct(c,ind.vwap[i]);if(dev< -1.5&&ind.rsi[i]!==null&&(ind.rsi[i] as number)<40)signals["VWAP deviation"][i]=1;if(dev>1.5&&ind.rsi[i]!==null&&(ind.rsi[i] as number)>60)signals["VWAP deviation"][i]=-1;}
  }
  return signals;
}
function simulate(rows:Candle[],ind:ReturnType<typeof indicators>,signals:number[],start:number,end:number){
  const trades:{ret:number;side:number;entry:number;exit:number;entryTime:number;exitTime:number;reason:string}[]=[];let i=Math.max(start,201);
  while(i<Math.min(end,rows.length-2)){
    const side=signals[i];if(!side){i++;continue;}const entryBar=i+1,entry=rows[entryBar].open,av=ind.atr[i]??entry*0.01;if(!finite(entry)||entry<=0||!finite(av)||av<=0){i++;continue;}
    const stop=entry-side*2*av,target=entry+side*3*av;const horizonEnd=Math.min(entryBar+23,end-1);let exit=rows[horizonEnd].close,exitIndex=horizonEnd,reason="time";
    for(let j=entryBar;j<=horizonEnd;j++){
      const hitStop=side===1?rows[j].low<=stop:rows[j].high>=stop,hitTarget=side===1?rows[j].high>=target:rows[j].low<=target;
      if(hitStop){exit=stop;exitIndex=j;reason="stop";break;}
      if(hitTarget){exit=target;exitIndex=j;reason="target";break;}
    }
    const gross=side*pct(exit,entry)/100,net=gross-2*(FEE+SLIPPAGE);
    trades.push({ret:net,side,entry,exit,entryTime:rows[entryBar].time,exitTime:rows[exitIndex].time,reason});i=exitIndex+1;
  }
  return trades;
}
function backtest(rows:Candle[],ind:ReturnType<typeof indicators>){
  const signals=makeSignals(rows,ind),cut=Math.floor(rows.length*0.7),out:any[]=[];
  for(const [name,s] of Object.entries(signals)){
    const all=simulate(rows,ind,s,201,rows.length-1),train=simulate(rows,ind,s,201,cut),test=simulate(rows,ind,s,cut,rows.length-1);
    const full=metrics(all),oos=metrics(test),ins=metrics(train);
    out.push({strategy:name,all:full,inSample:ins,outOfSample:oos,validation:oos.totalTrades>=10?"usable_sample":oos.totalTrades>0?"small_oos_sample":"no_oos_trades",costModel:{feePerSidePct:FEE*100,slippagePerSidePct:SLIPPAGE*100,leverage:1},assumptions:{instrumentModel:"Synthetic 1x directional long/short on spot OHLCV; borrow and futures funding excluded.",entry:"next candle open after signal close",stopAtr:2,targetAtr:3,maxHoldingBars:24,ifStopAndTargetSameBar:"stop first",stopGapExecution:"assumed fill at stop price; gaps can worsen realized execution",overlappingPositions:"not allowed"}});
  }
  return out.sort((a,b)=>(b.outOfSample.netReturnPct??-999)-(a.outOfSample.netReturnPct??-999));
}
function levels(rows:Candle[],price:number){
  const highs:number[]=[],lows:number[]=[];for(let i=Math.max(3,rows.length-180);i<rows.length-3;i++){const h=rows[i].high,l=rows[i].low;if(rows.slice(i-3,i).every(x=>h>=x.high)&&rows.slice(i+1,i+4).every(x=>h>=x.high))highs.push(h);if(rows.slice(i-3,i).every(x=>l<=x.low)&&rows.slice(i+1,i+4).every(x=>l<=x.low))lows.push(l);}
  const nearest=(a:number[],below:boolean)=>a.filter(x=>below?x<price:x>price).sort((x,y)=>below?y-x:x-y).slice(0,4);
  return {supports:nearest(lows,true),resistances:nearest(highs,false),swingLow:Math.min(...rows.slice(-72).map(x=>x.low)),swingHigh:Math.max(...rows.slice(-72).map(x=>x.high))};
}
function forecast(rows:Candle[],ind:ReturnType<typeof indicators>){
  const last=rows.length-1,price=rows[last].close,regime=regimeAt(last,rows,ind),sample=(h:number)=>{const a:number[]=[];for(let i=220;i<rows.length-h;i++){if(regimeAt(i,rows,ind)===regime)a.push(pct(rows[i+h].close,rows[i].close));}return a;};
  const dist=(h:number)=>{const a=sample(h);return {samples:a.length,probabilityUpPct:a.length?a.filter(x=>x>0).length/a.length*100:null,returnPct:{p10:qtile(a,.1),median:qtile(a,.5),p90:qtile(a,.9)},method:"Historical forward-return distribution conditioned on current EMA regime; overlapping observations; not a calibrated forecast."};};
  const atrNow=ind.atr[last]??price*.02,lev=levels(rows,price);
  return {currentPrice:price,currentRegime:regime,atr14:atrNow,atrPct:atrNow/price*100,riskProfile:{atrPct:atrNow/price*100,twoAtrStopDistancePct:atrNow/price*200,threeAtrTargetDistancePct:atrNow/price*300,theoreticalRewardRisk:1.5,volatilityBand:atrNow/price>=0.04?"high":atrNow/price<=0.015?"low":"moderate",note:"ATR-based distances are descriptive; gap risk, liquidity, funding and execution can worsen realized losses."},supportResistance:lev,horizons:{"24h":dist(24),"72h":dist(72)},scenarioBands:{"24h":{low:price*(1+(qtile(sample(24),.1)??(-2*atrNow/price))/100),median:price*(1+(qtile(sample(24),.5)??0)/100),high:price*(1+(qtile(sample(24),.9)??(2*atrNow/price))/100)},"72h":{low:price*(1+(qtile(sample(72),.1)??(-4*atrNow/price))/100),median:price*(1+(qtile(sample(72),.5)??0)/100),high:price*(1+(qtile(sample(72),.9)??(4*atrNow/price))/100)}}};
}

type FundamentalResult={key:string;status:"available"|"unavailable"|"not_configured";observed_at:string;payload:any};
async function getText(url:string,timeout=9000):Promise<string>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
  try{const r=await fetch(url,{signal:controller.signal,headers:{"Accept":"text/csv,text/plain","User-Agent":"NEXUS-OS/2.0"}});if(!r.ok)throw new Error("HTTP "+r.status);return await r.text();}
  finally{clearTimeout(timer);}
}
async function loadFredMacro():Promise<FundamentalResult>{
  const ids=["DGS2","DGS10","VIXCLS","WALCL","RRPONTSYD","STLFSI4"];
  const series=await Promise.all(ids.map(async(id)=>{
    try{
      const csv=await getText("https://fred.stlouisfed.org/graph/fredgraph.csv?id="+id);
      const lines=csv.trim().split(/\r?\n/),header=lines[0]?.split(",")??[],column=header.indexOf(id);
      if(column<0)throw new Error("Series column missing");
      for(let i=lines.length-1;i>0;i--){const cells=lines[i].split(","),value=Number(cells[column]);if(cells[column]&&cells[column]!=="."&&Number.isFinite(value))return {id,date:cells[0],value,status:"available"};}
      throw new Error("No numeric observations");
    }catch(e){return {id,date:null,value:null,status:"unavailable",reason:e instanceof Error?e.message:"Provider unavailable"};}
  }));
  return {key:"fred_macro",status:series.some(x=>x.status==="available")?"available":"unavailable",observed_at:new Date().toISOString(),payload:{provider:"FRED public chart CSV",series,attribution:"This product uses FRED data and is not endorsed or certified by the Federal Reserve Bank of St. Louis."}};
}

async function loadFundamentals(symbol:string):Promise<FundamentalResult[]>{
  const now=new Date().toISOString();
  const tasks:Array<[string,string]>=[
    ["binance_funding","https://fapi.binance.com/fapi/v1/fundingRate?symbol="+symbol+"&limit=8"],
    ["binance_open_interest","https://fapi.binance.com/futures/data/openInterestHist?symbol="+symbol+"&period=1h&limit=24"],
    ["binance_global_long_short","https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol="+symbol+"&period=1h&limit=24"],
    ["binance_taker_flow","https://fapi.binance.com/futures/data/takerlongshortRatio?symbol="+symbol+"&period=1h&limit=24"],
    ["fear_greed","https://api.alternative.me/fng/?limit=7&format=json"]
  ];
  const results:FundamentalResult[]=await Promise.all(tasks.map(async([key,url]):Promise<FundamentalResult>=>{
    try{return {key,status:"available",observed_at:now,payload:await getJson(url)};}
    catch(e){return {key,status:"unavailable",observed_at:now,payload:{reason:e instanceof Error?e.message:"Provider unavailable"}};}
  }));
  results.push(await loadFredMacro());
  results.push({key:"etf_flows",status:"not_configured",observed_at:now,payload:{reason:"No verified ETF flow provider/API credential configured; no estimate is substituted."}});
  results.push({key:"macro_calendar",status:"not_configured",observed_at:now,payload:{reason:"No licensed macro calendar or FRED credential configured."}});
  return results;
}

function latestTechnical(rows:Candle[],ind:ReturnType<typeof indicators>){
  const i=rows.length-1,c=rows[i],get=(a:(number|null)[])=>a[i]??null;
  const e20=get(ind.e20),e50=get(ind.e50),e200=get(ind.e200),r=get(ind.rsi),h=get(ind.hist),atrNow=get(ind.atr);
  const signals=[e20!==null&&e50!==null?(e20>e50?"EMA20_ABOVE_EMA50":"EMA20_BELOW_EMA50"):"EMA_WARMUP",e50!==null&&e200!==null?(e50>e200?"EMA50_ABOVE_EMA200":"EMA50_BELOW_EMA200"):"EMA200_WARMUP",r!==null?(r<30?"RSI_OVERSOLD":r>70?"RSI_OVERBOUGHT":"RSI_NEUTRAL"):"RSI_WARMUP",h!==null?(h>0?"MACD_POSITIVE":"MACD_NEGATIVE"):"MACD_WARMUP"];
  return {price:c.close,openTime:c.openTime,indicators:{ema9:get(ind.e9),ema20:e20,ema50:e50,ema200:e200,rsi14:r,macdHistogram:h,atr14:atrNow,adx14:get(ind.adx),stochastic14:get(ind.stoch),bollingerUpper:get(ind.bbUpper),bollingerLower:get(ind.bbLower),vwapUtcSession:get(ind.vwap),obv:get(ind.obv)},signals,regime:regimeAt(i,rows,ind)};
}
Deno.serve(withSupabase({auth:"user"},async(req,ctx)=>{
  if(req.method!=="POST"&&req.method!=="GET")return json({error:"Method not allowed."},405);
  const {data:authData,error:authError}=await ctx.supabase.auth.getUser(),user=authData.user;
  if(authError||!user)return json({error:"Authentication required."},401);
  const url=new URL(req.url),segments=url.pathname.split("/").filter(Boolean),idx=segments.lastIndexOf("nexus-intelligence"),route=idx>=0?"/"+segments.slice(idx+1).join("/"):(url.pathname||"/");
  if(req.method==="GET"&&route==="/health")return json({status:"ok",service:"nexus-intelligence",version:"1.0.0"});
  let body:any={};
  if(req.method==="POST"){try{body=await req.json()}catch{return json({error:"A valid JSON body is required."},400);}}
  const workspaceId=req.method==="GET"?url.searchParams.get("workspace_id"):body.workspace_id;
  if(typeof workspaceId!=="string"||!UUID.test(workspaceId))return json({error:"Workspace ID is invalid."},422);
  const {data:member,error:memberError}=await ctx.supabase.from("workspace_members").select("role").eq("workspace_id",workspaceId).eq("user_id",user.id).maybeSingle();
  if(memberError)return json({error:"Workspace authorization failed."},502);if(!member)return json({error:"Workspace not found."},404);
  if(req.method==="GET"&&route==="/history"){
    const {data,error}=await ctx.supabase.from("market_intelligence_runs").select("id,symbol,primary_timeframe,horizon_hours,status,data_from,data_to,data_source,data_quality,technical,strategy_results,forecast,fundamental,warnings,price_series,created_at").eq("workspace_id",workspaceId).order("created_at",{ascending:false}).limit(20);
    if(error)return json({error:"Analysis history unavailable."},502);return json(data??[]);
  }
  if(route!=="/analyze"||req.method!=="POST")return json({error:"Route not found."},404);
  if(!["owner","admin","analyst"].includes(member.role))return json({error:"Analyst permission is required."},403);
  const symbol=typeof body.symbol==="string"?body.symbol.toUpperCase():"BTCUSDT";
  if(!SYMBOL.test(symbol))return json({error:"Symbol must be a USDT spot pair."},422);
  const refresh=body.refresh===true,started=Date.now(),warnings:string[]=[];
  let refreshInfo:any={status:"skipped"};
  if(refresh){
    try{
      const [m1,m5,m30,h1]=await Promise.all([fetchKlines(symbol,"1m",1000),fetchKlines(symbol,"5m",1000),fetchKlines(symbol,"30m",500),fetchKlines(symbol,"1h",1000)]);
      const ten=aggregate(m5,10);
      const all=[...toDb(symbol,"1m",m1),...toDb(symbol,"5m",m5),...toDb(symbol,"10m",ten),...toDb(symbol,"30m",m30),...toDb(symbol,"1h",h1)];
      if(all.length>4000)throw new Error("Candle batch exceeds database capacity");
      const {data,error}=await ctx.supabaseAdmin.rpc("nexus_upsert_market_candles",{p_workspace_id:workspaceId,p_candles:all});
      if(error||data?.status!=="succeeded")throw new Error(error?.message??"Candle persistence failed");
      refreshInfo={status:"succeeded",provider:"Binance primary / Bybit fallback",candles:all.length,recordsWritten:data.records_written};
    }catch(e){refreshInfo={status:"failed",reason:e instanceof Error?e.message:"Provider error"};warnings.push("Fresh market-data sync failed; stored candles will be used only if they pass freshness checks.");}
  }
  const {data:rowsRaw,error:readError}=await ctx.supabaseAdmin.from("market_candles").select("open_time,close_time,open,high,low,close,volume,source_key,is_closed,ingested_at").eq("workspace_id",workspaceId).eq("symbol",symbol).eq("timeframe","1h").eq("is_closed",true).order("open_time",{ascending:false}).limit(1000);
  if(readError)return json({error:"Stored market candles could not be loaded."},502);
  const rows:Candle[]=(rowsRaw??[]).reverse().map((x:any)=>({time:Date.parse(x.open_time),open:Number(x.open),high:Number(x.high),low:Number(x.low),close:Number(x.close),volume:Number(x.volume),quoteVolume:Number(x.quote_volume??0),tradeCount:Number(x.trade_count??0),source:x.source_key,openTime:x.open_time,closeTime:x.close_time,closed:x.is_closed}));
  if(rows.length<230)return json({error:"At least 230 closed hourly candles are required. Refresh the market data and retry.",availableCandles:rows.length,refresh:refreshInfo},422);
  const last=rows[rows.length-1],ageMin=(Date.now()-Date.parse(last.closeTime))/60000,quality={candles:rows.length,firstCandle:rows[0].openTime,lastClosedCandle:last.closeTime,latestIngestedAt:rowsRaw?.[0]?.ingested_at??null,ageMinutes:Math.max(0,ageMin),fresh:ageMin<=90,providerCounts:rows.reduce((o:any,x)=>{o[x.source]=(o[x.source]??0)+1;return o;},{})};
  if(!quality.fresh)warnings.push("Hourly candle data is stale by "+Math.round(ageMin)+" minutes. Refresh succeeded status: "+refreshInfo.status+".");
  if(rows.length<400)warnings.push("Less than 400 hourly candles: long-horizon indicators and out-of-sample results have limited history.");
  const ind=indicators(rows),technical=latestTechnical(rows,ind),strategies=backtest(rows,ind),forecastData=forecast(rows,ind);
  const fundRows=await loadFundamentals(symbol),fundObj:any={sources:fundRows.map(x=>({source:x.key,status:x.status,observedAt:x.observed_at})),raw:{},signals:[],coverage:{available:0,unavailable:0,notConfigured:0}};
  for(const x of fundRows){fundObj.raw[x.key]=x.payload;fundObj.coverage[x.status==="available"?"available":x.status==="not_configured"?"notConfigured":"unavailable"]++;}
  const lastVal=(x:any)=>Array.isArray(x)?x[x.length-1]:x;
  const fRate=Number(lastVal(fundObj.raw.binance_funding)?.fundingRate);if(Number.isFinite(fRate)){fundObj.fundingRate=fRate;fundObj.signals.push({key:"funding",value:fRate,bias:fRate< -0.0001?"short_crowded":fRate>0.0005?"long_crowded":"neutral"});}
  const oi=fundObj.raw.binance_open_interest;if(Array.isArray(oi)&&oi.length>=2){const first=Number(oi[0].sumOpenInterest),lastOi=Number(oi[oi.length-1].sumOpenInterest);if(first>0&&Number.isFinite(lastOi)){fundObj.openInterestChange24hPct=pct(lastOi,first);fundObj.signals.push({key:"open_interest_24h",value:fundObj.openInterestChange24hPct,bias:fundObj.openInterestChange24hPct>5?"rapid_expansion":fundObj.openInterestChange24hPct< -5?"rapid_contraction":"neutral"});}}
  const ls=fundObj.raw.binance_global_long_short;if(Array.isArray(ls)&&ls.length){const v=Number(ls[ls.length-1].longShortRatio);if(Number.isFinite(v)){fundObj.globalLongShortRatio=v;fundObj.signals.push({key:"positioning",value:v,bias:v>1.8?"long_crowded":v<0.7?"short_crowded":"mixed"});}}
  const tk=fundObj.raw.binance_taker_flow;if(Array.isArray(tk)&&tk.length){const v=Number(tk[tk.length-1].buySellRatio);if(Number.isFinite(v)){fundObj.takerBuySellRatio=v;fundObj.signals.push({key:"taker_flow",value:v,bias:v>1.1?"buy_pressure":v<0.9?"sell_pressure":"balanced"});}}
  const fg=fundObj.raw.fear_greed,fgv=Number(fg?.data?.[0]?.value);if(Number.isFinite(fgv)){fundObj.fearGreed=fgv;fundObj.fearGreedLabel=fg.data[0].value_classification;fundObj.signals.push({key:"sentiment",value:fgv,bias:fgv<20?"extreme_fear":fgv>80?"extreme_greed":"neutral"});}
  const macroSeries=fundObj.raw.fred_macro?.series??[];for(const x of macroSeries){if(x.status==="available")fundObj.signals.push({key:"macro_"+String(x.id).toLowerCase(),value:x.value,observationDate:x.date,bias:x.id==="VIXCLS"?(x.value>=30?"risk_off":x.value<=15?"risk_on":"neutral"):"informational"});}
  const now=new Date().toISOString();
  const snapshots=fundRows.map(x=>({workspace_id:workspaceId,symbol,source_key:x.key,observed_at:x.observed_at,retrieved_at:now,status:x.status,payload:x.payload,metadata:{engine:"nexus-intelligence",version:"1.0.0"}}));
  const {error:snapError}=await ctx.supabaseAdmin.from("market_fundamental_snapshots").insert(snapshots);
  if(snapError)warnings.push("Fundamental snapshot persistence failed.");
  const result={symbol,primary_timeframe:"1h",horizon_hours:72,status:quality.fresh?"completed":"partial",data_quality:quality,technical,priceSeries:rows.slice(-72).map(x=>({time:x.openTime,price:x.close})),forecast:forecastData,strategy_results:strategies,fundamental:fundObj,warnings,refresh:refreshInfo,execution:{durationMs:Date.now()-started,feePerSidePct:FEE*100,slippagePerSidePct:SLIPPAGE*100,createdAt:now}};
  const {data:saved,error:saveError}=await ctx.supabaseAdmin.from("market_intelligence_runs").insert({workspace_id:workspaceId,symbol,primary_timeframe:"1h",horizon_hours:72,status:result.status,data_from:rows[0].openTime,data_to:last.closeTime,data_source:"Binance Spot OHLCV + Binance Futures + Alternative.me + FRED",data_quality:quality,technical,strategy_results:strategies,forecast:forecastData,fundamental:fundObj,warnings,price_series:result.priceSeries,created_by:user.id}).select("id").single();
  if(saveError)warnings.push("Analysis completed but could not be persisted.");
  return json({...result,runId:saved?.id??null});
}));
