import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { messages, type Language } from "../../lib/i18n";
import { MARKET_URL, nexusFetch, type Workspace } from "../../lib/backend";
import { mountMarketTerminal, unmountMarketTerminal, SUPPORTED_SYMBOLS } from "../../../market.js";

type Row = Record<string, unknown>;

function PageHeader({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <div className="page-header"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div></div>;
}

export default function MarketsPage({ lang, workspace, role }: { lang: Language; workspace: Workspace; role: string }) {
  const root = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const workspaceId = workspace.id;
  const requestedSymbol = new URLSearchParams(location.search).get("symbol")?.toUpperCase();
  const initialSymbol = requestedSymbol && SUPPORTED_SYMBOLS.includes(requestedSymbol) ? requestedSymbol : undefined;
  const unsupportedSymbol = Boolean(requestedSymbol && !initialSymbol);

  useEffect(() => {
    if (!root.current) return;
    mountMarketTerminal(root.current, {
      lang,
      initialSymbol,
      loadPersisted: async (symbol = "BTCUSDT", timeframe = "5m") => {
        const params = new URLSearchParams({ symbol, timeframe, limit: "500" });
        return nexusFetch<Row[]>(`/workspaces/${workspaceId}/market-candles?${params.toString()}`);
      },
      canSync: ["owner", "admin", "analyst"].includes(role),
      onSync: async (symbol = "BTCUSDT", timeframe = "5m") => {
        const sync = await nexusFetch<Row>("", { method: "POST", body: JSON.stringify({ workspace_id: workspaceId }) }, MARKET_URL);
        const params = new URLSearchParams({ symbol, timeframe, limit: "500" });
        const history = await nexusFetch<Row[]>(`/workspaces/${workspaceId}/market-candles?${params.toString()}`);
        return { ...sync, history };
      }
    });
    return () => unmountMarketTerminal();
  }, [lang, workspaceId, role, initialSymbol]);

  return <>
    <PageHeader
      eyebrow="MARKET INTELLIGENCE / 02"
      title={messages[lang].markets}
      description={lang === "fa" ? "REST و WebSocket صرافی‌ها · بایننس منبع اصلی · بای‌بیت جایگزین · تاریخچه OHLCV ذخیره‌شده" : "Exchange REST + WebSocket · Binance primary · Bybit fallback · Persisted OHLCV history"}
    />
    {unsupportedSymbol && <div className="error-banner">{lang === "fa" ? "این جفت‌ارز در فهرست بازارهای پشتیبانی‌شده نیست." : "This pair is not in the configured supported market universe."}</div>}
    <div className="legacy-market-host" ref={root}/>
  </>;
}
