const SYMBOLS = [
  ["BTCUSDT","Bitcoin","بیت‌کوین"],["ETHUSDT","Ethereum","اتریوم"],["BNBUSDT","BNB","بایننس کوین"],
  ["SOLUSDT","Solana","سولانا"],["XRPUSDT","XRP","ریپل"],["ADAUSDT","Cardano","کاردانو"],
  ["DOGEUSDT","Dogecoin","دوج‌کوین"],["TRXUSDT","TRON","ترون"],["TONUSDT","Toncoin","تون"],
  ["LINKUSDT","Chainlink","چین‌لینک"],["AVAXUSDT","Avalanche","آوالانچ"],["DOTUSDT","Polkadot","پولکادات"],
  ["LTCUSDT","Litecoin","لایت‌کوین"],["BCHUSDT","Bitcoin Cash","بیت‌کوین کش"],["XLMUSDT","Stellar","استلار"],
  ["NEARUSDT","NEAR Protocol","نیر"],["UNIUSDT","Uniswap","یونی‌سواپ"],["ETCUSDT","Ethereum Classic","اتریوم کلاسیک"],
  ["APTUSDT","Aptos","آپتوس"],["ATOMUSDT","Cosmos","کازماس"]
];
export const SUPPORTED_SYMBOLS = SYMBOLS.map(item => item[0]);
const INTERVALS = [{key:"1m",label:"1m",native:"1m"},{key:"5m",label:"5m",native:"5m"},{key:"10m",label:"10m",native:"5m"},{key:"30m",label:"30m",native:"30m"},{key:"1h",label:"1h",native:"1h"}];
const BINANCE_HOSTS = ["https://data-api.binance.vision","https://api.binance.com","https://api1.binance.com","https://api2.binance.com","https://api3.binance.com"];
const BINANCE_WS_HOSTS = ["wss://data-stream.binance.vision:443/ws/","wss://stream.binance.com:9443/ws/","wss://stream.binance.com:443/ws/"];
let binanceWsHostIndex = 0;
let chartLibraryPromise;
let activeCleanup = null;

export function aggregateCandles(input, periodSeconds = 600) {
  const sorted = [...input].filter(c => Number.isFinite(c.time) && Number.isFinite(c.open) && Number.isFinite(c.high) && Number.isFinite(c.low) && Number.isFinite(c.close)).sort((a,b)=>a.time-b.time);
  const output = [];
  for (const candle of sorted) {
    const bucket = Math.floor(candle.time / periodSeconds) * periodSeconds;
    let last = output[output.length - 1];
    if (!last || last.time !== bucket) {
      output.push({time:bucket,open:candle.open,high:candle.high,low:candle.low,close:candle.close,volume:Number(candle.volume)||0,quoteVolume:Number(candle.quoteVolume)||0});
    } else {
      last.high = Math.max(last.high,candle.high);
      last.low = Math.min(last.low,candle.low);
      last.close = candle.close;
      last.volume += Number(candle.volume)||0;
      last.quoteVolume += Number(candle.quoteVolume)||0;
    }
  }
  return output;
}
export function calculateEMA(values, period) {
  if (!Array.isArray(values) || !Number.isInteger(period) || period < 1) return [];
  const alpha = 2 / (period + 1), result = [];
  let previous = null;
  values.forEach((value,index) => {
    if (!Number.isFinite(value)) return;
    previous = previous === null ? value : value * alpha + previous * (1-alpha);
    if (index >= period-1) result.push(previous);
  });
  return result;
}
export function calculateRSI(closes, period = 14) {
  if (closes.length <= period) return null;
  let gains = 0, losses = 0;
  for (let i=1;i<=period;i++) { const d=closes[i]-closes[i-1]; if(d>0) gains+=d; else losses-=d; }
  let avgGain=gains/period, avgLoss=losses/period;
  for(let i=period+1;i<closes.length;i++){const d=closes[i]-closes[i-1];avgGain=(avgGain*(period-1)+Math.max(d,0))/period;avgLoss=(avgLoss*(period-1)+Math.max(-d,0))/period;}
  if(avgGain===0 && avgLoss===0) return 50;
  if(avgLoss===0) return 100;
  if(avgGain===0) return 0;
  return 100-(100/(1+avgGain/avgLoss));
}
function binanceCandle(row) {
  return {time:Math.floor(Number(row[0])/1000),open:Number(row[1]),high:Number(row[2]),low:Number(row[3]),close:Number(row[4]),volume:Number(row[5]),quoteVolume:Number(row[7]),trades:Number(row[8])};
}
function bybitCandle(row) {
  return {time:Math.floor(Number(row[0])/1000),open:Number(row[1]),high:Number(row[2]),low:Number(row[3]),close:Number(row[4]),volume:Number(row[5]),quoteVolume:Number(row[6])};
}
async function requestJson(url, timeout = 12000) {
  const controller = new AbortController(), timer = setTimeout(()=>controller.abort(),timeout);
  try { const response=await fetch(url,{cache:"no-store",signal:controller.signal}); if(!response.ok) throw new Error("HTTP "+response.status); return await response.json(); }
  finally { clearTimeout(timer); }
}
async function binanceRequest(path) {
  let lastError;
  for (const host of BINANCE_HOSTS) {
    try { return await requestJson(host+path); } catch(error) { lastError=error; }
  }
  throw lastError || new Error("Binance market data unavailable");
}
async function loadHistory(symbol, interval) {
  const sourceInterval = interval==="10m" ? "5m" : interval;
  try {
    const rows=await binanceRequest("/api/v3/klines?symbol="+encodeURIComponent(symbol)+"&interval="+sourceInterval+"&limit=1000");
    if(!Array.isArray(rows)||!rows.length) throw new Error("Empty Binance kline response");
    const base=rows.map(binanceCandle);
    return {candles:interval==="10m"?aggregateCandles(base,600):base,baseCandles:base,provider:"Binance Spot"};
  } catch (binanceError) {
    const map={"1m":"1","5m":"5","10m":"5","30m":"30","1h":"60"};
    const payload=await requestJson("https://api.bybit.com/v5/market/kline?category=spot&symbol="+encodeURIComponent(symbol)+"&interval="+map[interval]+"&limit=1000");
    if(payload.retCode!==0||!Array.isArray(payload.result?.list)||!payload.result.list.length) throw new Error("Binance and Bybit market data are unavailable");
    const base=payload.result.list.slice().reverse().map(bybitCandle);
    return {candles:interval==="10m"?aggregateCandles(base,600):base,baseCandles:base,provider:"Bybit Spot"};
  }
}
async function loadTickers() {
  const symbols=SYMBOLS.map(x=>x[0]);
  try {
    const rows=await binanceRequest("/api/v3/ticker/24hr?symbols="+encodeURIComponent(JSON.stringify(symbols)));
    return new Map(rows.map(x=>[x.symbol,{price:Number(x.lastPrice),change:Number(x.priceChangePercent),high:Number(x.highPrice),low:Number(x.lowPrice),quoteVolume:Number(x.quoteVolume)}]));
  } catch {
    const payload=await requestJson("https://api.bybit.com/v5/market/tickers?category=spot");
    const wanted=new Set(symbols);
    return new Map((payload.result?.list||[]).filter(x=>wanted.has(x.symbol)).map(x=>[x.symbol,{price:Number(x.lastPrice),change:Number(x.price24hPcnt)*100,high:Number(x.highPrice24h),low:Number(x.lowPrice24h),quoteVolume:Number(x.turnover24h)}]));
  }
}
function formatPrice(value) {
  if(!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(undefined,{maximumFractionDigits:value>=1000?2:value>=1?4:8}).format(value);
}
function formatVolume(value) {
  if(!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(undefined,{notation:"compact",maximumFractionDigits:2}).format(value);
}
function chartTime(candle) {
  return {time:candle.time,open:candle.open,high:candle.high,low:candle.low,close:candle.close};
}
function emaPoints(candles,period) {
  const closes=candles.map(x=>x.close),values=calculateEMA(closes,period),start=period-1;
  return values.map((value,index)=>({time:candles[start+index].time,value}));
}
function calcMacd(closes) {
  if(closes.length<35) return null;
  const fast=calculateEMA(closes,12),slow=calculateEMA(closes,26);
  const offset=26-12,macd=slow.map((v,i)=>fast[i+offset]-v),signal=calculateEMA(macd,9);
  return macd.length&&signal.length?macd[macd.length-1]-signal[signal.length-1]:null;
}
function escapeText(value) {
  return String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}
export function mountMarketTerminal(root, options = {}) {
  if(activeCleanup) activeCleanup();
  const lang=options.lang==="en"?"en":"fa", fa=lang==="fa";
  let symbol=SUPPORTED_SYMBOLS.includes(options.initialSymbol)?options.initialSymbol:"BTCUSDT", interval="5m", provider="Binance Spot", providerLabel="Binance Spot", candles=[], rawCandles=[], chart=null,candleSeries=null,volumeSeries=null,ema20Series=null,ema50Series=null;
  let socket=null,reconnectTimer=null,tickerTimer=null,socketPingTimer=null,resizeObserver=null,disposed=false,showEma20=true,showEma50=true,loading=false;
  const text=fa?{title:"بازار زنده رمزارز",desc:"داده مستقیم بازار نقدی، کندل‌های تاریخی و جریان زنده قیمت",symbol:"نماد معاملاتی",interval:"تایم‌فریم",price:"آخرین قیمت",change:"تغییر ۲۴ ساعته",high:"بیشترین ۲۴ساعت",low:"کمترین ۲۴ساعت",volume:"حجم ۲۴ساعته",chart:"نمودار تکنیکال",watch:"فهرست بازار",source:"منبع داده",connecting:"در حال اتصال",live:"داده زنده",offline:"اتصال قطع است",loading:"در حال دریافت کندل‌ها…",error:"دریافت داده بازار ناموفق بود",retry:"تلاش مجدد",ema20:"EMA 20",ema50:"EMA 50",rsi:"RSI 14",macd:"MACD Histogram",open:"باز",highLabel:"بیشینه",lowLabel:"کمینه",close:"بسته",vol:"حجم",spot:"بازار نقدی · USDT",sync:"همگام‌سازی تاریخچه کل بازار",syncing:"در حال دریافت و ذخیره تاریخچه بازار…",synced:"کندل‌ها ذخیره شدند",noPersistedHistory:"تاریخچه‌ای برای این نماد بازگردانده نشد",syncFailed:"همگام‌سازی ناموفق بود",marketNote:"کندل ۱۰ دقیقه‌ای از تجمیع دو کندل پنج‌دقیقه‌ای ساخته می‌شود.",watchHint:"برای تغییر نماد انتخاب کنید",updated:"زمان آخرین کندل",noData:"داده‌ای موجود نیست"}:{title:"Live Crypto Markets",desc:"Direct spot-market data, historical candles and live price stream",symbol:"Trading pair",interval:"Timeframe",price:"Last price",change:"24h change",high:"24h high",low:"24h low",volume:"24h volume",chart:"Technical chart",watch:"Market watch",source:"Data source",connecting:"Connecting",live:"Live data",offline:"Connection lost",loading:"Loading candles…",error:"Market data request failed",retry:"Retry",ema20:"EMA 20",ema50:"EMA 50",rsi:"RSI 14",macd:"MACD Histogram",open:"Open",highLabel:"High",lowLabel:"Low",close:"Close",vol:"Volume",spot:"Spot market · USDT",sync:"Sync full market history",syncing:"Fetching and storing market history…",synced:"Candles persisted",noPersistedHistory:"No persisted history returned for this pair",syncFailed:"Market sync failed",marketNote:"The 10-minute candle is aggregated from two 5-minute candles.",watchHint:"Select a pair to switch the chart",updated:"Last candle",noData:"No data available"};
  root.innerHTML='<section class="market-terminal" dir="'+(fa?"rtl":"ltr")+'">'+
    '<div class="market-terminal-head"><div><span class="market-kicker">NEXUS / DIGITAL ASSETS</span><h2>'+text.title+'</h2><p>'+text.desc+'</p></div><div class="market-feed-state" id="mkt-feed-state"><i></i><span>'+text.connecting+'</span></div></div>'+
    '<div class="market-controls">'+(options.canSync?'<button type="button" class="btn btn-primary" id="mkt-sync">'+text.sync+'</button>':'')+'<label>'+text.symbol+'<select id="mkt-symbol">'+SYMBOLS.map(x=>'<option value="'+x[0]+'">'+x[0].replace("USDT"," / USDT")+' · '+(fa?x[2]:x[1])+'</option>').join("")+'</select></label><div class="market-timeframes"><span>'+text.interval+'</span>'+INTERVALS.map(x=>'<button type="button" data-mkt-interval="'+x.key+'" class="'+(x.key===interval?"active":"")+'">'+x.label+'</button>').join("")+'</div><div class="market-source"><small>'+text.source+'</small><b id="mkt-provider">—</b></div></div>'+
    '<div class="market-stats"><article><small>'+text.price+'</small><strong id="mkt-price">—</strong><span id="mkt-change">—</span></article><article><small>'+text.high+'</small><strong id="mkt-high">—</strong></article><article><small>'+text.low+'</small><strong id="mkt-low">—</strong></article><article><small>'+text.volume+'</small><strong id="mkt-volume">—</strong></article></div>'+
    '<div class="market-chart-panel"><div class="market-chart-head"><div><h3>'+text.chart+'</h3><span id="mkt-ohlc">'+text.open+': —　'+text.highLabel+': —　'+text.lowLabel+': —　'+text.close+': —</span></div><div class="market-indicators"><button type="button" data-mkt-ema="20" class="selected">'+text.ema20+'</button><button type="button" data-mkt-ema="50" class="selected">'+text.ema50+'</button></div></div><div id="mkt-chart" class="market-chart"></div><div class="market-chart-foot"><span id="mkt-chart-status">'+text.loading+'</span><span>'+text.marketNote+'</span><a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">TradingView Lightweight Charts</a></div></div>'+
    '<div class="market-indicator-grid"><article><small>'+text.rsi+'</small><strong id="mkt-rsi">—</strong></article><article><small>'+text.macd+'</small><strong id="mkt-macd">—</strong></article><article><small>'+text.updated+'</small><strong id="mkt-updated">—</strong></article></div>'+
    '<div class="market-watch-panel"><div class="market-watch-head"><div><h3>'+text.watch+'</h3><p>'+text.watchHint+'</p></div><span>'+text.spot+'</span></div><div class="market-watch-grid" id="mkt-watch">'+SYMBOLS.map(x=>'<button type="button" class="market-watch-item '+(x[0]===symbol?"active":"")+'" data-mkt-symbol="'+x[0]+'"><b>'+x[0].replace("USDT","")+'</b><small>'+ (fa?x[2]:x[1])+'</small><strong>—</strong><em>—</em></button>').join("")+'</div></div>'+
  '</section>';
  const $=id=>root.querySelector("#"+id);
  $("mkt-symbol").value=symbol;
  if($("mkt-sync"))$("mkt-sync").onclick=async()=>{const button=$("mkt-sync"),status=$("mkt-chart-status");button.disabled=true;button.textContent=text.syncing;status.textContent=text.syncing;try{const result=await options.onSync?.(symbol,interval);if(!result)throw new Error("Sync handler unavailable");if(Array.isArray(result.history)&&result.history.length){const stored=result.history.map(x=>({time:Math.floor(Date.parse(x.open_time)/1000),open:Number(x.open),high:Number(x.high),low:Number(x.low),close:Number(x.close),volume:Number(x.volume),quoteVolume:Number(x.quote_volume)}));$("mkt-provider").textContent="Supabase · "+(result.history.at(-1).source_key||"persisted");setChartData(stored);}const succeeded=Number(result.symbols_succeeded||0),requested=Number(result.symbols_requested||0),failures=Array.isArray(result.failures)?result.failures:[];status.textContent=(result.history?.length?text.synced:text.noPersistedHistory)+": "+Number(result.candles_upserted||0).toLocaleString()+" · "+succeeded+"/"+requested+" symbols";if(result.status!=="succeeded")status.textContent+=" · "+(fa?"ناموفق: ":"Failed: ")+failures.map(x=>x.symbol).join(", ");}catch(error){status.textContent=text.syncFailed+": "+escapeText(error.message||"");}finally{button.disabled=false;button.textContent=text.sync;}};
  function setFeed(ok,label) { const el=$("mkt-feed-state"); if(!el)return; el.classList.toggle("is-live",!!ok);el.classList.toggle("is-offline",!ok);el.querySelector("span").textContent=label; }
  function updateTickerUI(tickers) {
    const item=tickers.get(symbol); if(item){$("mkt-price").textContent=formatPrice(item.price);$("mkt-change").textContent=(item.change>=0?"+":"")+item.change.toFixed(2)+"%";$("mkt-change").className=item.change>=0?"positive":"negative";$("mkt-high").textContent=formatPrice(item.high);$("mkt-low").textContent=formatPrice(item.low);$("mkt-volume").textContent=formatVolume(item.quoteVolume);}
    for(const node of root.querySelectorAll("[data-mkt-symbol]")) {
      const row=tickers.get(node.dataset.mktSymbol); if(!row)continue;
      node.querySelector("strong").textContent=formatPrice(row.price);
      node.querySelector("em").textContent=(row.change>=0?"+":"")+row.change.toFixed(2)+"%";
      node.querySelector("em").className=row.change>=0?"positive":"negative";
    }
  }
  function updateTechnical(c) {
    const closes=c.map(x=>x.close),last=c[c.length-1]; if(!last)return;
    $("mkt-price").textContent=formatPrice(last.close);
    $("mkt-ohlc").textContent=text.open+": "+formatPrice(last.open)+"　"+text.highLabel+": "+formatPrice(last.high)+"　"+text.lowLabel+": "+formatPrice(last.low)+"　"+text.close+": "+formatPrice(last.close);
    const rsi=calculateRSI(closes,14),macd=calcMacd(closes);
    $("mkt-rsi").textContent=rsi===null?"—":rsi.toFixed(2);
    $("mkt-macd").textContent=macd===null?"—":macd.toFixed(6);
    $("mkt-updated").textContent=new Date(last.time*1000).toLocaleString(fa?"fa-IR":"en-GB");
  }
  async function ensureChart() {
    if(chart)return;
    if(!chartLibraryPromise) chartLibraryPromise=import("lightweight-charts").catch(error=>{chartLibraryPromise=null;throw error;});
    const lib=await chartLibraryPromise;
    if(disposed)return;
    const host=$("mkt-chart");
    chart=lib.createChart(host,{autoSize:true,layout:{background:{type:lib.ColorType.Solid,color:"#120e1a"},textColor:"#c4b5d7",fontFamily:"Manrope, Vazirmatn, sans-serif"},grid:{vertLines:{color:"#2a2036"},horzLines:{color:"#2a2036"}},rightPriceScale:{borderColor:"#3a2b4d",scaleMargins:{top:0.08,bottom:0.26}},timeScale:{borderColor:"#3a2b4d",timeVisible:true,secondsVisible:false},crosshair:{mode:lib.CrosshairMode.Normal}});
    candleSeries=chart.addSeries(lib.CandlestickSeries,{upColor:"#34d399",downColor:"#fb7185",borderUpColor:"#34d399",borderDownColor:"#fb7185",wickUpColor:"#34d399",wickDownColor:"#fb7185",priceLineVisible:true});
    volumeSeries=chart.addSeries(lib.HistogramSeries,{priceFormat:{type:"volume"},priceScaleId:"volume",lastValueVisible:false,priceLineVisible:false});
    chart.priceScale("volume").applyOptions({scaleMargins:{top:0.82,bottom:0}});
    ema20Series=chart.addSeries(lib.LineSeries,{color:"#fbbf24",lineWidth:2,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});
    ema50Series=chart.addSeries(lib.LineSeries,{color:"#a78bfa",lineWidth:2,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});
    chart.subscribeCrosshairMove(param=>{
      if(!param?.time||!param.seriesData)return;
      const bar=param.seriesData.get(candleSeries); if(!bar)return;
      $("mkt-ohlc").textContent=text.open+": "+formatPrice(bar.open)+"　"+text.highLabel+": "+formatPrice(bar.high)+"　"+text.lowLabel+": "+formatPrice(bar.low)+"　"+text.close+": "+formatPrice(bar.close);
    });
    if(typeof ResizeObserver!=="undefined"){resizeObserver=new ResizeObserver(()=>chart?.applyOptions({width:host.clientWidth}));resizeObserver.observe(host);}
  }
  function setChartData(data) {
    candles=data;
    candleSeries.setData(data.map(chartTime));
    volumeSeries.setData(data.map(x=>({time:x.time,value:x.volume,color:x.close>=x.open?"rgba(52,211,153,.28)":"rgba(251,113,133,.28)"})));
    ema20Series.setData(emaPoints(data,20));ema50Series.setData(emaPoints(data,50));
    ema20Series.applyOptions({visible:showEma20});ema50Series.applyOptions({visible:showEma50});
    chart.timeScale().fitContent();updateTechnical(data);
  }
  function upsertCandle(candle) {
    if(!candle||![candle.time,candle.open,candle.high,candle.low,candle.close].every(Number.isFinite))return;
    if(interval==="10m"){
      const i=rawCandles.findIndex(x=>x.time===candle.time);
      if(i>=0)rawCandles[i]=candle;else rawCandles.push(candle);
      rawCandles=rawCandles.slice(-1200);
      const grouped=aggregateCandles(rawCandles,600);
      const next=grouped[grouped.length-1];if(!next)return;
      const last=candles[candles.length-1];
      if(!last||next.time>last.time){candles.push(next);candles=candles.slice(-1000);candleSeries.update(chartTime(next));volumeSeries.update({time:next.time,value:next.volume,color:next.close>=next.open?"rgba(52,211,153,.28)":"rgba(251,113,133,.28)"});}
      else if(next.time===last.time){candles[candles.length-1]=next;candleSeries.update(chartTime(next));volumeSeries.update({time:next.time,value:next.volume,color:next.close>=next.open?"rgba(52,211,153,.28)":"rgba(251,113,133,.28)"});}
    } else {
      const last=candles[candles.length-1];
      if(!last||candle.time>last.time){candles.push(candle);candles=candles.slice(-1000);candleSeries.update(chartTime(candle));volumeSeries.update({time:candle.time,value:candle.volume,color:candle.close>=candle.open?"rgba(52,211,153,.28)":"rgba(251,113,133,.28)"});}
      else if(candle.time===last.time){candles[candles.length-1]=candle;candleSeries.update(chartTime(candle));volumeSeries.update({time:candle.time,value:candle.volume,color:candle.close>=candle.open?"rgba(52,211,153,.28)":"rgba(251,113,133,.28)"});}
    }
    const last=candles[candles.length-1];if(last){updateTechnical(candles);$("mkt-price").textContent=formatPrice(last.close);}
    if(candles.length>20) {ema20Series.setData(emaPoints(candles,20));ema50Series.setData(emaPoints(candles,50));}
  }
  function stopSocket() {
    if(reconnectTimer)clearTimeout(reconnectTimer);reconnectTimer=null;
    if(socketPingTimer)clearInterval(socketPingTimer);socketPingTimer=null;
    if(socket){socket.onclose=null;try{socket.close();}catch{}socket=null;}
  }
  function connectSocket() {
    stopSocket();if(disposed)return;
    const baseInterval=interval==="10m"?"5m":interval;
    const bybitMap={"1m":"1","5m":"5","30m":"30","1h":"60"};
    const onMessage=event=>{
      try{
        const msg=JSON.parse(event.data);
        if(provider==="Binance Spot"&&msg.k){const k=msg.k;upsertCandle({time:Math.floor(k.t/1000),open:Number(k.o),high:Number(k.h),low:Number(k.l),close:Number(k.c),volume:Number(k.v),quoteVolume:Number(k.q)});}
        if(provider==="Bybit Spot"&&Array.isArray(msg.data)){for(const k of msg.data){upsertCandle({time:Math.floor(Number(k.start)/1000),open:Number(k.open),high:Number(k.high),low:Number(k.low),close:Number(k.close),volume:Number(k.volume),quoteVolume:Number(k.turnover)});}}
      }catch{}
    };
    try{
      if(provider==="Bybit Spot"){
        socket=new WebSocket("wss://stream.bybit.com/v5/public/spot");
        socket.onopen=()=>{setFeed(true,text.live);socket.send(JSON.stringify({op:"subscribe",args:["kline."+bybitMap[baseInterval]+"."+symbol]}));socketPingTimer=setInterval(()=>{if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify({op:"ping"}));},20000);};
      } else {
        socket=new WebSocket(BINANCE_WS_HOSTS[binanceWsHostIndex%BINANCE_WS_HOSTS.length]+symbol.toLowerCase()+"@kline_"+baseInterval);
        socket.onopen=()=>{binanceWsHostIndex=0;setFeed(true,text.live);};
      }
      socket.onmessage=onMessage;
      socket.onerror=()=>setFeed(false,text.offline);
      socket.onclose=()=>{if(socketPingTimer)clearInterval(socketPingTimer);socketPingTimer=null;if(!disposed){if(provider==="Binance Spot")binanceWsHostIndex=(binanceWsHostIndex+1)%BINANCE_WS_HOSTS.length;setFeed(false,text.offline);reconnectTimer=setTimeout(connectSocket,4500);}};
    }catch{setFeed(false,text.offline);reconnectTimer=setTimeout(connectSocket,5000);}
  }
  async function loadChart() {
    loading=true;stopSocket();setFeed(false,text.loading);$("mkt-chart-status").textContent=text.loading;
    const exchangeRequest=loadHistory(symbol,interval);
    const persistedRequest=options.loadPersisted?options.loadPersisted(symbol,interval).catch(()=>[]):Promise.resolve([]);
    const [exchangeResult,persistedResult]=await Promise.allSettled([exchangeRequest,persistedRequest]);
    if(disposed)return;
    const persistedRows=persistedResult.status==="fulfilled"&&Array.isArray(persistedResult.value)?persistedResult.value:[];
    const persisted=persistedRows.map(row=>({time:Math.floor(Date.parse(row.open_time)/1000),open:Number(row.open),high:Number(row.high),low:Number(row.low),close:Number(row.close),volume:Number(row.volume),quoteVolume:Number(row.quote_volume)})).filter(c=>Number.isFinite(c.time)&&[c.open,c.high,c.low,c.close].every(Number.isFinite));
    const exchangeAvailable=exchangeResult.status==="fulfilled";
    let data;
    if(exchangeAvailable)data=exchangeResult.value;
    else if(persisted.length)data={candles:persisted,baseCandles:[],provider:"Binance Spot"};
    else {
      loading=false;setFeed(false,text.offline);$("mkt-chart-status").innerHTML=escapeText(text.error)+" · <button type=\"button\" id=\"mkt-retry\">"+escapeText(text.retry)+"</button>";
      $("mkt-retry").onclick=loadChart;
      return;
    }
    provider=data.provider;
    rawCandles=data.baseCandles;
    const merged=new Map();
    for(const candle of persisted)merged.set(candle.time,candle);
    for(const candle of data.candles)merged.set(candle.time,candle);
    const combined=[...merged.values()].sort((a,b)=>a.time-b.time);
    providerLabel=persisted.length?(exchangeAvailable?"Supabase history + "+provider+" REST":"Supabase persisted · exchange unavailable"):provider;
    try{await ensureChart();}catch(error){
      if(disposed)return;loading=false;setFeed(false,text.offline);$("mkt-chart-status").textContent=text.error+": "+escapeText(error.message||"");
      return;
    }
    if(disposed)return;
    $("mkt-provider").textContent=providerLabel;
    setChartData(combined);
    $("mkt-chart-status").textContent=combined.length+" candles · "+providerLabel;
    if(exchangeAvailable)connectSocket();else setFeed(false,text.offline);
    loading=false;
  }
  async function refreshTickers() {
    try { const map=await loadTickers();if(disposed)return;updateTickerUI(map); }
    catch { if(!disposed && !$("mkt-price").textContent.trim()) $("mkt-price").textContent="—"; }
  }
  $("mkt-symbol").onchange=e=>{symbol=e.target.value;root.querySelectorAll("[data-mkt-symbol]").forEach(n=>n.classList.toggle("active",n.dataset.mktSymbol===symbol));loadChart();};
  root.querySelectorAll("[data-mkt-symbol]").forEach(node=>node.onclick=()=>{symbol=node.dataset.mktSymbol;$("mkt-symbol").value=symbol;root.querySelectorAll("[data-mkt-symbol]").forEach(n=>n.classList.toggle("active",n.dataset.mktSymbol===symbol));loadChart();});
  root.querySelectorAll("[data-mkt-interval]").forEach(node=>node.onclick=()=>{interval=node.dataset.mktInterval;root.querySelectorAll("[data-mkt-interval]").forEach(n=>n.classList.toggle("active",n===node));loadChart();});
  root.querySelectorAll("[data-mkt-ema]").forEach(node=>node.onclick=()=>{const p=node.dataset.mktEma;if(p==="20")showEma20=!showEma20;else showEma50=!showEma50;node.classList.toggle("selected",p==="20"?showEma20:showEma50);if(ema20Series)ema20Series.applyOptions({visible:showEma20});if(ema50Series)ema50Series.applyOptions({visible:showEma50});});
  tickerTimer=setInterval(refreshTickers,25000);
  refreshTickers();loadChart();
  activeCleanup=()=>{
    disposed=true;stopSocket();if(tickerTimer)clearInterval(tickerTimer);if(resizeObserver)resizeObserver.disconnect();if(chart){chart.remove();chart=null;}activeCleanup=null;
  };
  return activeCleanup;
}

export function unmountMarketTerminal(){if(activeCleanup)activeCleanup();}
