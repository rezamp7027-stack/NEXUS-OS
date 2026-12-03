import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, BrainCircuit, Database, RefreshCw, ShieldCheck } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { INTELLIGENCE_URL, nexusFetch, type Workspace } from "../../lib/backend";
import type { Language } from "../../lib/i18n";

type AnyRow = Record<string, unknown>;
type Analysis = {
  id?: string; runId?: string | null; symbol: string; status: string; created_at?: string;
  data_quality: AnyRow; technical: AnyRow; priceSeries?: {time:string;price:number}[];
  price_series?: {time:string;price:number}[]; forecast: AnyRow; strategy_results: AnyRow[];
  fundamental: AnyRow; warnings: string[]; refresh?: AnyRow; execution?: AnyRow;
};
type Props = { lang: Language; workspace: Workspace; role: string };
const SYMBOLS = ["BTCUSDT","ETHUSDT","BNBUSDT","SOLUSDT","XRPUSDT","ADAUSDT","DOGEUSDT","TRXUSDT","TONUSDT","LINKUSDT","AVAXUSDT","DOTUSDT","LTCUSDT","BCHUSDT","XLMUSDT","NEARUSDT","UNIUSDT","ETCUSDT","APTUSDT","ATOMUSDT"];
const asRecord=(v:unknown):AnyRow=>typeof v==="object"&&v!==null&&!Array.isArray(v)?v as AnyRow:{};
const asRecords=(v:unknown):AnyRow[]=>Array.isArray(v)?v.map(asRecord):[];
const asNumber=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?v:0;
const money = (v: unknown) => typeof v==="number"&&Number.isFinite(v) ? "$"+v.toLocaleString("en-US",{maximumFractionDigits:2}) : "—";
const pct = (v: unknown) => typeof v==="number"&&Number.isFinite(v) ? (v>0?"+":"")+v.toFixed(2)+"%" : "—";
const num = (v: unknown,d=2) => typeof v==="number"&&Number.isFinite(v)?v.toFixed(d):"—";
const date = (v: unknown) => typeof v==="string"&&v ? new Date(v).toLocaleString() : "—";

function Stat({label,value,detail,negative}:{label:string;value:string;detail?:string;negative?:boolean}) {
  return <article className="intel-stat"><span>{label}</span><strong className={negative?"negative":""}>{value}</strong>{detail&&<small>{detail}</small>}</article>;
}
function Metric({label,value}:{label:string;value:unknown}) {
  return <div className="intel-metric"><small>{label}</small><b>{typeof value==="number"?num(value,2):value===null||value===undefined?"—":String(value)}</b></div>;
}
export default function IntelligencePage({lang,workspace,role}:Props) {
  const fa=lang==="fa",canRun=["owner","admin","analyst"].includes(role);
  const [symbol,setSymbol]=useState("BTCUSDT"),[result,setResult]=useState<Analysis|null>(null);
  const [history,setHistory]=useState<Analysis[]>([]),[selectedRun,setSelectedRun]=useState("");
  const [busy,setBusy]=useState(false),[historyBusy,setHistoryBusy]=useState(false),[error,setError]=useState("");
  const t=useMemo(()=>({
    title:fa?"موتور هوشمندی و پیش‌بینی":"Intelligence & Forecast Engine",
    sub:fa?"تحلیل کمی، بک‌تست خارج از نمونه، مشتقات و سناریوهای بازار در یک محیط عملیاتی.":"Quant research, out-of-sample backtests, derivatives and market scenarios in one operational workspace.",
    run:fa?"به‌روزرسانی داده و تحلیل":"Refresh data & analyze",
    cached:fa?"تحلیل داده ذخیره‌شده":"Analyze stored data",
    running:fa?"در حال دریافت داده و محاسبه…":"Fetching data and calculating…",
    symbol:fa?"دارایی":"Asset",history:fa?"تاریخچه تحلیل":"Analysis history",refresh:fa?"تازه‌سازی":"Refresh",
    price:fa?"قیمت آخرین کندل":"Latest closed price",change:fa?"تازگی داده":"Data freshness",
    candles:fa?"کندل‌های یک‌ساعته":"Hourly candles",regime:fa?"رژیم بازار":"Market regime",
    chart:fa?"رفتار ۷۲ ساعت اخیر":"Last 72 hours",technical:fa?"وضعیت تکنیکال":"Technical state",
    forecast:fa?"توزیع سناریوهای تاریخی":"Historical scenario distribution",
    strategies:fa?"عملکرد استراتژی‌ها":"Strategy performance",
    fundamentals:fa?"فاندامنتال و مشتقات":"Fundamentals & derivatives",
    supports:fa?"حمایت‌ها":"Supports",resistances:fa?"مقاومت‌ها":"Resistances",
    loading:fa?"در حال بارگذاری…":"Loading…",noResult:fa?"برای شروع، دریافت داده و تحلیل را اجرا کن.":"Run refresh and analysis to populate this workspace.",
    stale:fa?"داده قدیمی است":"Stale data",fresh:fa?"داده تازه است":"Fresh data",
    outSample:fa?"خارج از نمونه":"Out of sample",sample:fa?"تعداد معاملات":"Trades",
    win:fa?"نرخ برد":"Win rate",profit:fa?"Profit factor":"Profit factor",
    drawdown:fa?"افت سرمایه":"Max drawdown",return:fa?"بازده خالص":"Net return",
    expectancy:fa?"امید ریاضی":"Expectancy",status:fa?"وضعیت منبع":"Source status",
    available:fa?"در دسترس":"Available",unavailable:fa?"ناموفق":"Unavailable",
    notConfigured:fa?"پیکربندی نشده":"Not configured",
    warnings:fa?"هشدارهای کیفیت و محدودیت‌ها":"Quality warnings",
    cost:fa?"مدل هزینه: کارمزد و اسلیپیج دوطرفه؛ اهرم ۱×.":"Cost model: round-trip fees and slippage; 1× leverage.",
    noHistory:fa?"هنوز تحلیلی ذخیره نشده است.":"No saved analysis runs yet.",
    noData:fa?"داده‌ای برای نمایش وجود ندارد.":"No data available to display.",
    noPermission:fa?"نقش فضای کاری اجازه اجرای تحلیل را نمی‌دهد.":"Your workspace role cannot run analysis.",
    probability:fa?"احتمال تاریخی رشد":"Historical probability of positive return",
    median:fa?"میانه بازده":"Median return",range:fa?"بازه صدکی ۱۰ تا ۹۰":"10th–90th percentile range",
    latest:fa?"آخرین اجرا":"Latest run",duration:fa?"زمان اجرا":"Execution time",risk:fa?"پروفایل ریسک نوسان":"Volatility risk profile",
    up:fa?"صعودی":"Bullish",down:fa?"نزولی":"Bearish",neutral:fa?"خنثی":"Neutral"
  }),[fa]);
  const loadHistory=useCallback(async()=>{
    setHistoryBusy(true);
    try{const rows=await nexusFetch<Analysis[]>("/history?workspace_id="+encodeURIComponent(workspace.id),{},INTELLIGENCE_URL);setHistory(rows);if(rows[0]){setResult(current=>current??{...rows[0],priceSeries:rows[0].priceSeries??rows[0].price_series??[]});setSelectedRun(current=>current||rows[0].id||rows[0].runId||"");}}
    catch(e){setError(e instanceof Error?e.message:"History request failed");}
    finally{setHistoryBusy(false);}
  },[workspace.id]);
  useEffect(()=>{void loadHistory();},[loadHistory]);
  const run=async(refresh:boolean)=>{
    if(!canRun){setError(t.noPermission);return;}
    setBusy(true);setError("");
    try{
      const data=await nexusFetch<Analysis>("/analyze",{method:"POST",body:JSON.stringify({workspace_id:workspace.id,symbol,refresh})},INTELLIGENCE_URL);
      setResult({...data,priceSeries:data.priceSeries??data.price_series??[]});setSelectedRun(data.runId??"");await loadHistory();
    }catch(e){setError(e instanceof Error?e.message:"Analysis failed");}
    finally{setBusy(false);}
  };
  const openHistory=(id:string)=>{
    setSelectedRun(id);const row=history.find(x=>x.runId===id||(x as AnyRow).id===id);
    if(row)setResult({...row,runId:id,priceSeries:row.priceSeries??row.price_series??[]});
  };
  const forecast=asRecord(result?.forecast),risk=asRecord(forecast.riskProfile),horizons=asRecord(forecast.horizons),h24=asRecord(horizons["24h"]),h72=asRecord(horizons["72h"]),bands=asRecord(forecast.scenarioBands),band24=asRecord(bands["24h"]),band72=asRecord(bands["72h"]);
  const technical=asRecord(result?.technical),ind=asRecord(technical.indicators),fund=asRecord(result?.fundamental);
  const strategies=asRecords(result?.strategy_results);
  const sourceRows=asRecords(fund.sources);
  const signals=asRecords(fund.signals);
  const priceSeries=result?.priceSeries??[];
  const sr=asRecord(forecast.supportResistance);
  const support=Array.isArray(sr.supports)?sr.supports as number[]:[];
  const resistance=Array.isArray(sr.resistances)?sr.resistances as number[]:[];
  const quality=asRecord(result?.data_quality);
  const technicalSignals=Array.isArray(technical.signals)?technical.signals.filter((x):x is string=>typeof x==="string"):[];
  const providerNames=Object.keys(asRecord(quality.providerCounts)).join(", ")||"—";
  const technicalMetrics:Array<[string,unknown]>=[["EMA 9",ind.ema9],["EMA 20",ind.ema20],["EMA 50",ind.ema50],["EMA 200",ind.ema200],["RSI 14",ind.rsi14],["MACD histogram",ind.macdHistogram],["ATR 14",ind.atr14],["ADX 14",ind.adx14],["Stochastic",ind.stochastic14],["Session VWAP",ind.vwapUtcSession]];
  return <div className="page-wrap intelligence-page">
    <div className="page-header"><div><span className="eyebrow">NEXUS OS / QUANT INTELLIGENCE</span><h1>{t.title}</h1><p>{t.sub}</p></div><div className="intel-actions"><button className="button secondary" onClick={()=>void loadHistory()} disabled={historyBusy}><RefreshCw size={14}/>{t.refresh}</button></div></div>
    <section className="panel intel-control">
      <div className="intel-control-fields"><label>{t.symbol}<select value={symbol} onChange={e=>setSymbol(e.target.value)}>{SYMBOLS.map(s=><option key={s}>{s}</option>)}</select></label><label>{t.history}<select value={selectedRun} onChange={e=>openHistory(e.target.value)}><option value="">{fa?"آخرین اجرای جدید":"Latest / current run"}</option>{history.map(x=><option key={x.id??x.runId??""} value={x.id??x.runId??""}>{x.symbol} · {date(x.created_at)}</option>)}</select></label></div>
      <div className="intel-control-buttons"><button className="button primary" onClick={()=>void run(true)} disabled={busy||!canRun}><RefreshCw size={15}/>{busy?t.running:t.run}</button><button className="button secondary" onClick={()=>void run(false)} disabled={busy||!canRun}><Activity size={15}/>{t.cached}</button></div>
      {!canRun&&<p className="intel-muted">{t.noPermission}</p>}
    </section>
    {error&&<div className="error-banner"><AlertTriangle size={15}/>{error}</div>}
    {!result&&!busy&&<div className="empty-state intel-empty"><BrainCircuit size={28}/><p>{t.noResult}</p></div>}
    {busy&&!result&&<div className="loading-state">{t.running}</div>}
    {result&&<>
      <section className="intel-stat-grid">
        <Stat label={t.price} value={money(technical.price)} detail={date(technical.openTime)}/>
        <Stat label={t.change} value={quality.fresh?t.fresh:t.stale} detail={Math.round(asNumber(quality.ageMinutes))+" min"} negative={!quality.fresh}/>
        <Stat label={t.candles} value={String(quality.candles??0)} detail={date(quality.lastClosedCandle)}/>
        <Stat label={t.regime} value={String(technical.regime??"—").toUpperCase()} detail={result.status.toUpperCase()} negative={technical.regime==="bear"}/>
      </section>
      {!quality.fresh&&<div className="intel-warning"><AlertTriangle size={15}/>{t.stale}: {Math.round(asNumber(quality.ageMinutes))} minutes. Refresh before relying on the forecast.</div>}
      <section className="panel intel-chart-panel"><div className="panel-heading"><div><span className="eyebrow">{result.symbol} / MARKET STRUCTURE</span><h3>{result.symbol} · {t.chart}</h3></div><span className="status-tag">{date(result.execution?.createdAt??result.created_at)}</span></div>
        {priceSeries.length>2?<div className="intel-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={priceSeries} margin={{top:8,right:12,left:0,bottom:0}}><CartesianGrid stroke="#2c2238" strokeDasharray="3 3"/><XAxis dataKey="time" tickFormatter={v=>new Date(v).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} minTickGap={35} stroke="#8d829c"/><YAxis domain={["auto","auto"]} tickFormatter={v=>Number(v).toLocaleString("en-US",{notation:"compact"})} width={65} stroke="#8d829c"/><Tooltip labelFormatter={v=>date(v)} formatter={v=>money(Number(v))} contentStyle={{background:"#171320",border:"1px solid #39264e",borderRadius:8}}/><Line type="monotone" dataKey="price" stroke="#a78bfa" strokeWidth={2} dot={false} isAnimationActive={false}/></LineChart></ResponsiveContainer></div>:<div className="empty-state">{t.noData}</div>}
        <div className="intel-levels"><div><b>{t.supports}</b><span>{support.length?support.map((x:number)=>money(x)).join(" · "):"—"}</span></div><div><b>{t.resistances}</b><span>{resistance.length?resistance.map((x:number)=>money(x)).join(" · "):"—"}</span></div></div>
      </section>
      <section className="intel-two-col">
        <article className="panel"><div className="panel-heading"><div><span className="eyebrow">INDICATORS / 1H</span><h3>{t.technical}</h3></div><Activity size={17}/></div><div className="intel-metric-grid">{technicalMetrics.map(([k,v])=><Metric key={k} label={k} value={typeof v==="number"&&k.startsWith("EMA")?money(v):v}/>) }</div><div className="intel-chip-row">{technicalSignals.map(s=><span className="intel-chip" key={s}>{s}</span>)}</div></article>
        <article className="panel"><div className="panel-heading"><div><span className="eyebrow">SCENARIO MODEL / 24H · 72H</span><h3>{t.forecast}</h3></div><BrainCircuit size={17}/></div>
          {[{key:"24h",h:h24,b:band24},{key:"72h",h:h72,b:band72}].map(({key,h,b})=><div className="intel-forecast" key={key}><div className="intel-forecast-head"><b>{key}</b><span>{t.probability}: {pct(h.probabilityUpPct)}</span></div><div className="intel-band"><strong>{money(b.low)}</strong><span>{t.range}</span><strong>{money(b.high)}</strong></div><div className="intel-forecast-foot"><span>{t.median}: {pct(asRecord(h.returnPct).median)}</span><span>{String(h.samples??0)} {t.sample}</span></div></div>)}
          <div className="intel-risk-strip"><div><small>ATR 14</small><b>{pct(risk.atrPct)}</b></div><div><small>2 ATR stop distance</small><b>{pct(risk.twoAtrStopDistancePct)}</b></div><div><small>3 ATR target distance</small><b>{pct(risk.threeAtrTargetDistancePct)}</b></div><div><small>Volatility</small><b>{String(risk.volatilityBand??"—").toUpperCase()}</b></div></div>
          <p className="intel-muted">Historical regime-conditioned forward returns. Overlapping samples; not a calibrated probability forecast.</p>
          <p className="intel-muted">{String(risk.note??"")}</p>
        </article>
      </section>
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">WALK-FORWARD / COST-AWARE</span><h3>{t.strategies}</h3></div><ShieldCheck size={17}/></div><p className="intel-muted">{t.cost} {fa?"۷۰٪ آموزش زمانی / ۳۰٪ ارزیابی خارج از نمونه.":"Chronological 70% train / 30% out-of-sample validation."}</p>
        <div className="intel-strategy-grid">{strategies.map(s=>{const oos=asRecord(s.outOfSample),validation=String(s.validation??"");return <article className="intel-strategy-card" key={String(s.strategy)}><div className="intel-strategy-head"><b>{String(s.strategy??"Strategy")}</b><span className={validation==="usable_sample"?"intel-chip positive":"intel-chip"}>{validation.replaceAll("_"," ")}</span></div><div className="intel-strategy-stats"><Metric label={t.return} value={oos.netReturnPct===null?"—":pct(oos.netReturnPct)}/><Metric label={t.win} value={oos.winRate===null?"—":pct(oos.winRate)}/><Metric label={t.sample} value={oos.totalTrades??0}/><Metric label={t.profit} value={num(oos.profitFactor,2)}/><Metric label={t.drawdown} value={pct(oos.maxDrawdownPct)}/><Metric label={t.expectancy} value={pct(oos.expectancyPct)}/></div></article>;})}</div>
      </section>
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">DERIVATIVES / SENTIMENT / MACRO</span><h3>{t.fundamentals}</h3></div><Database size={17}/></div>
        <div className="intel-fundamental-grid">{signals.map(s=>{const key=String(s.key??"source");return <article className="intel-fundamental-card" key={key}><small>{key.replaceAll("_"," ")}</small><b>{typeof s.value==="number"?num(s.value,5):String(s.value)}</b><span>{String(s.bias??"—").replaceAll("_"," ")}</span></article>;})}</div>
        <div className="intel-source-list">{sourceRows.map(s=>{const source=String(s.source??"source"),status=String(s.status??"unavailable");return <div key={source}><span>{source.replaceAll("_"," ")}</span><span className={"intel-source-status "+status}>{status==="available"?t.available:status==="not_configured"?t.notConfigured:t.unavailable}</span></div>;})}</div>
        <p className="intel-muted">{fa?"داده‌های نرخ بهره و نوسان بازار از FRED دریافت می‌شوند. جریان ETF و تقویم انتشار داده‌های کلان تا زمان اتصال ارائه‌دهنده معتبر، پیکربندی‌نشده باقی می‌مانند.":"FRED macro series (2Y/10Y Treasury yields, VIX, Fed assets, reverse repo and financial stress) are fetched from its public CSV export. ETF flows and the macro release calendar remain unconfigured until a verified provider is connected; no synthetic values are invented."}</p>
        <p className="intel-muted">This product uses FRED data and is not endorsed or certified by the Federal Reserve Bank of St. Louis.</p>
      </section>
      {(result.warnings??[]).length>0&&<section className="panel"><div className="panel-heading"><h3>{t.warnings}</h3><AlertTriangle size={17}/></div><ul className="intel-warning-list">{result.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></section>}
      <p className="intel-footnote">{t.latest}: {date(result.execution?.createdAt??result.created_at)} · {t.duration}: {String(result.execution?.durationMs??"—")} ms · Data provider: {providerNames}</p>    </>}
  </div>;
}
