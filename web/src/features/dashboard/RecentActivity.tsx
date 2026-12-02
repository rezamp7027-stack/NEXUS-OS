import { useEffect, useState } from "react";
import { Activity, AlertTriangle, Database, FlaskConical, LineChart } from "lucide-react";
import { nexusFetch, type Workspace } from "../../lib/backend";

type Row = Record<string, unknown>;
type Item = { id: string; kind: string; title: string; detail: string; status: string; at: string };

export default function RecentActivity({ workspace, lang }: { workspace: Workspace; lang: "fa" | "en" }) {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const fa = lang === "fa";

  useEffect(() => {
    const controller = new AbortController();
    setItems([]);
    setLoading(true);
    setError("");
    const base = `/workspaces/${workspace.id}/`;
    void Promise.allSettled([
      nexusFetch<Row[]>(base + "ingestion-runs", { signal: controller.signal }),
      nexusFetch<Row[]>(base + "strategy-lab-runs", { signal: controller.signal }),
      nexusFetch<Row[]>(base + "strategy-backtests", { signal: controller.signal }),
      nexusFetch<Row[]>(base + "alerts", { signal: controller.signal })
    ]).then(results => {
      if (controller.signal.aborted) return;
      const next: Item[] = [];
      const add = (result: PromiseSettledResult<Row[]>, kind: string, title: (row: Row) => string, detail: (row: Row) => string, at: (row: Row) => string) => {
        if (result.status !== "fulfilled") return;
        for (const row of result.value) {
          next.push({
            id: String(row.id ?? `${kind}-${next.length}`),
            kind,
            title: title(row),
            detail: detail(row),
            status: String(row.status ?? "—"),
            at: at(row)
          });
        }
      };
      add(results[0], "ingestion", () => fa ? "اجرای دریافت داده" : "Data ingestion", r => `${String(r.records_written ?? 0)} / ${String(r.records_seen ?? 0)} ${fa ? "رکورد" : "records"}`, r => String(r.started_at ?? r.created_at ?? ""));
      add(results[1], "strategy", r => String(r.strategy_key ?? "Strategy research"), r => `${String(r.symbol ?? "—")} · ${String(r.entry_timeframe ?? "—")} / ${String(r.structure_timeframe ?? "—")}`, r => String(r.created_at ?? ""));
      add(results[2], "backtest", r => String(r.strategy_key ?? "XAUUSD backtest"), r => `${String(r.symbol ?? "XAUUSD")} · ${String(r.entry_timeframe ?? "—")} / ${String(r.structure_timeframe ?? "—")}`, r => String(r.created_at ?? ""));
      add(results[3], "alert", r => String(r.title ?? "Alert"), r => String(r.severity ?? "info"), r => String(r.created_at ?? ""));
      next.sort((a,b) => Date.parse(b.at) - Date.parse(a.at));
      setItems(next.slice(0, 8));
      if (results.every(r => r.status === "rejected")) setError(fa ? "دریافت فعالیت‌های اخیر ناموفق بود." : "Recent activity could not be loaded.");
      setLoading(false);
    });
    return () => controller.abort();
  }, [workspace.id, fa]);

  const icon = (kind: string) => kind === "ingestion" ? Database : kind === "strategy" ? FlaskConical : kind === "backtest" ? LineChart : kind === "alert" ? AlertTriangle : Activity;
  return <section className="panel recent-activity">
    <div className="panel-heading"><div><span className="eyebrow">WORKSPACE TIMELINE</span><h3>{fa ? "فعالیت‌های اخیر" : "Recent activity"}</h3></div><Activity size={17}/></div>
    {loading ? <div className="loading-state">{fa ? "در حال دریافت فعالیت‌ها…" : "Loading activity…"}</div> :
      error ? <div className="feedback error">{error}</div> :
      items.length === 0 ? <div className="empty-state">{fa ? "فعالیتی برای این فضا ثبت نشده است." : "No workspace activity has been recorded."}</div> :
      <div className="activity-list">{items.map(item => {
        const Icon = icon(item.kind);
        return <article className="activity-item" key={item.id}>
          <div className="activity-icon"><Icon size={15}/></div>
          <div className="activity-main"><b>{item.title}</b><small>{item.detail}</small><time>{item.at ? new Date(item.at).toLocaleString(fa ? "fa-IR" : "en-GB") : "—"}</time></div>
          <span className={`activity-status status-${item.status.toLowerCase()}`}>{item.status}</span>
        </article>;
      })}</div>}
  </section>;
}
