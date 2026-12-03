# NEXUS Intelligence Engine

## Runtime

- Supabase Edge Function: `nexus-intelligence` (JWT verification enabled).
- Browser entry: `/intelligence`.
- Persistence: `market_intelligence_runs` and `market_fundamental_snapshots`.
- Market candle source: Binance Spot public REST, with Bybit Spot fallback.
- Derivatives: Binance Futures public funding, open-interest history, global long/short account ratio and taker buy/sell ratio.
- Sentiment: Alternative.me Fear & Greed.\n- Macro: FRED public CSV export for 2Y/10Y Treasury yields, VIX, Fed total assets, overnight reverse repo and financial stress. FRED attribution is displayed in the UI.
- ETF flows and the macro release calendar are explicitly marked `not_configured` until a verified provider and credentials are configured. FRED daily/weekly macro observations are fetched separately from its public chart CSV export. The engine does not synthesize missing values.

## Refresh workflow

The Intelligence page offers two operations:

1. **Refresh data & analyze** fetches 1m, 5m, 30m and 1h OHLCV for the selected USDT spot pair, derives UTC-aligned 10m candles, upserts them through the existing atomic `nexus_upsert_market_candles` RPC, then runs the analysis.
2. **Analyze stored data** runs against persisted closed 1h candles without fetching new OHLCV.

The market synchronizer can also accept a bounded `symbols` array (up to 20). Without it, the existing configured universe is synchronized. Hourly history has been extended to 1,000 candles for research.

## Quant methodology

- Technical features: EMA 9/20/50/200, Wilder RSI(14), MACD(12,26,9), Bollinger(20,2), ATR(14), ADX proxy, stochastic(14), session VWAP and OBV.
- Strategies: EMA 20/50 crossover, RSI(14) reversal, MACD zero-cross, Bollinger re-entry, Donchian(20) breakout, Supertrend proxy, 12h momentum and VWAP deviation.
- Signals are evaluated at bar close; entries occur at the next bar open.
- Simulation uses 1x exposure, 0.05% fee and 0.02% slippage per side, 2 ATR stop, 3 ATR target and a 24-bar time stop. If stop and target are both touched in one bar, stop is assumed first. Concurrent positions per strategy are disallowed.
- Chronological 70/30 train / out-of-sample split. Metrics are shown separately; fewer than 10 OOS trades is flagged as a small sample.
- Risk profile reports ATR percentage, 2 ATR stop distance, 3 ATR target distance and a volatility band. These are descriptive risk metrics, not personalized sizing or trade instructions.\n- Forecast bands are historical forward-return quantiles conditioned on the current EMA regime. The observations overlap, so the resulting percentages are descriptive frequencies, not calibrated probabilities or guaranteed forecasts.

## Data quality and operational limits

- Only closed 1h candles enter the analysis.
- Fewer than 230 closed hourly candles is rejected.
- Freshness is measured against the latest candle close; older than 90 minutes is flagged stale.
- A failed refresh does not silently replace fresh data with fabricated values; if stored candles are stale, the run is marked partial and the warning is surfaced.
- Refresh is user-triggered from the authenticated UI. A scheduled background refresh requires a configured scheduler secret and has not been enabled by this change.
- Use only for research and risk analysis; not a trade execution engine or financial advice.

## Deployment

- Apply migrations in timestamp order under `database/migrations`.
- Deploy `nexus-market` and `nexus-intelligence` with their adjacent `deno.json`.
- Set `VITE_NEXUS_INTELLIGENCE_URL` only if using a non-default function URL.
