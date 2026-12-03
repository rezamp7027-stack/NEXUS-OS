import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis
} from "recharts";
import { nexusFetch, type Workspace } from "../../lib/backend";

type Candle = {
  symbol: string;
  open_time: string;
  close_time: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
  source_key: string;
  ingested_at: string;
};
type Asset = { symbol: string; candles: Candle[]; error?: string };

const WATCH = ["BTCUSDT", "ETHUSDT", "SOLUSDT"];

function price(value: number) {
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: value >= 1000 ? 2 : value >= 1 ? 4 : 8
  }).format(value);
}

export default function DashboardMarket({ workspace, lang }: { workspace: Workspace; lang: "fa" | "en" }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const fa = lang === "fa";

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    setAssets([]);
    setUpdatedAt(null);
    const results = await Promise.all(WATCH.map(async symbol => {
      try {
        const params = new URLSearchParams({ symbol, timeframe: "1h", limit: "48" });
        const candles = await nexusFetch<Candle[]>(
          `/workspaces/${workspace.id}/market-candles?${params.toString()}`,
          { signal }
        );
        return { symbol, candles };
      } catch (e) {
        if (signal?.aborted) throw e;
        return { symbol, candles: [], error: e instanceof Error ? e.message : "Request failed" };
      }
    }));
    if (signal?.aborted) return;
    setAssets(results);
    const timestamps = results.flatMap(x => x.candles.map(c => c.ingested_at).filter(Boolean));
    setUpdatedAt(timestamps.sort().at(-1) || null);
    if (results.every(x => x.error)) setError(fa ? "تاریخچه ذخیره‌شده بازار در دسترس نیست." : "Persisted market history is unavailable.");
    setLoading(false);
  }, [workspace.id, fa]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const btc = assets.find(x => x.symbol === "BTCUSDT")?.candles;
  const stale = !!updatedAt && Date.now() - Date.parse(updatedAt) > 30 * 60 * 1000;
  const chartData = useMemo(() => (btc ?? []).map(c => ({
    time: new Date(c.open_time).getTime(),
    label: new Date(c.open_time).toLocaleTimeString(fa ? "fa-IR" : "en-GB", { hour: "2-digit", minute: "2-digit" }),
    close: Number(c.close)
  })).filter(x => Number.isFinite(x.close)), [btc, fa]);

  return <section className="panel dashboard-market">
    <div className="panel-heading">
      <div><span className="eyebrow">{fa ? "MARKET INTELLIGENCE" : "MARKET INTELLIGENCE"}</span><h3>{fa ? "نمای بازار ذخیره‌شده" : "Persisted market snapshot"}</h3><p className="panel-copy">{fa ? "آخرین کندل‌های ذخیره‌شده در فضای کاری · تایم‌فریم یک‌ساعته" : "Latest workspace-persisted candles · 1-hour timeframe"}</p></div>
      <button className="icon-button" title={fa ? "به‌روزرسانی" : "Refresh"} onClick={() => void load()} disabled={loading}><RefreshCw size={16}/></button>
    </div>
    {loading ? <div className="loading-state">{fa ? "در حال دریافت داده بازار…" : "Loading market history…"}</div> :
      <div className="dashboard-market-grid">
        <div className="dashboard-market-assets">
          {assets.map(asset => {
            const first = asset.candles[0], last = asset.candles.at(-1);
            const change = first && last ? (Number(last.close) / Number(first.open) - 1) * 100 : null;
            const positive = change !== null && change >= 0;
            const Icon = positive ? TrendingUp : TrendingDown;
            return <article className="dashboard-asset" key={asset.symbol}>
              <div><b>{asset.symbol.replace("USDT", "")}</b><small>{asset.symbol}</small></div>
              <strong>{last ? price(Number(last.close)) : "—"}</strong>
              <span className={change === null ? "muted" : positive ? "positive" : "negative"}>{change === null ? (fa ? "تاریخچه موجود نیست" : "No persisted data") : <><Icon size={13}/>{positive ? "+" : ""}{change.toFixed(2)}%</>}</span>
            </article>;
          })}
        </div>
        <div className="dashboard-market-chart">
          <div className="chart-caption"><span>{fa ? "BTC / USDT · یک‌ساعته" : "BTC / USDT · 1H"}</span><small>{fa ? "تاریخچه ذخیره‌شده" : "Persisted OHLCV"}</small></div>
          {chartData.length ? <ResponsiveContainer width="100%" height={190}>
            <AreaChart data={chartData} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
              <defs><linearGradient id="nexusMarketFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#a855f7" stopOpacity={0.28}/><stop offset="95%" stopColor="#a855f7" stopOpacity={0}/></linearGradient></defs>
              <CartesianGrid stroke="#2a2036" strokeDasharray="3 4" vertical={false}/>
              <XAxis dataKey="label" tick={{ fill: "#8f849e", fontSize: 9 }} axisLine={false} tickLine={false} minTickGap={24}/>
              <YAxis orientation={fa ? "right" : "left"} tick={{ fill: "#8f849e", fontSize: 9 }} axisLine={false} tickLine={false} width={62} domain={["auto", "auto"]} tickFormatter={v => price(Number(v))}/>
              <Tooltip contentStyle={{ background: "#171320", border: "1px solid #3a2b4d", borderRadius: 8, color: "#f4f0fb", fontSize: 11 }} formatter={v => [price(Number(v)), "BTC"]} labelStyle={{ color: "#bba7d5" }}/>
              <Area type="monotone" dataKey="close" stroke="#a855f7" strokeWidth={2} fill="url(#nexusMarketFill)" isAnimationActive={false} dot={false} activeDot={{ r: 3, fill: "#c4a5ff" }}/>
            </AreaChart>
          </ResponsiveContainer> : <div className="empty-state">{fa ? "هنوز کندل ذخیره‌شده‌ای برای BTC وجود ندارد. ابتدا تاریخچه بازار را همگام‌سازی کنید." : "No persisted BTC candles yet. Run market history synchronization first."}</div>}
        </div>
      </div>}
    {error && <div className="feedback error">{error}</div>}
    <div className={stale?"market-data-foot is-stale":"market-data-foot"}><Activity size={13}/><span>{updatedAt ? (fa ? "آخرین ذخیره‌سازی: " : "Last persisted: ") + new Date(updatedAt).toLocaleString(fa ? "fa-IR" : "en-GB") : (fa ? "زمان ذخیره‌سازی در دسترس نیست" : "Persisted timestamp unavailable")}</span><span>{fa ? "منبع: Supabase" : "Source: Supabase"}</span>{stale&&<strong>{fa?"تاریخچه قدیمی‌تر از ۳۰ دقیقه":"Persisted history older than 30 minutes"}</strong>}</div>
  </section>;
}
