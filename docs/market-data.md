# Market data architecture and operations

## Coverage

The Markets page supports 20 USDT spot pairs:

BTC, ETH, BNB, SOL, XRP, ADA, DOGE, TRX, TON, LINK, AVAX, DOT, LTC, BCH, XLM, NEAR, UNI, ETC, APT and ATOM.

Supported chart intervals: 1m, 5m, 10m, 30m and 1h. Binance native intervals are used for 1m, 5m, 30m and 1h. The 10m interval is derived from UTC-aligned 5m candles using first open, maximum high, minimum low, last close and summed volume/turnover. It is not labelled as a native exchange interval.

## Providers and provenance

- Primary: Binance Spot public REST and kline WebSocket.
- Fallback: Bybit Spot V5 REST and public kline WebSocket.
- Historical fetch uses up to 500 candles for each native interval and asset.
- Browser chart history remains live via WebSocket; 24h ticker snapshots refresh every 25 seconds.
- The provider used for historical chart candles is displayed. Historical bars are never averaged across exchanges.
- Binance's market-data-only endpoints are used as the first REST host where available; additional official REST hosts are fallback endpoints.
- Provider timestamps are UTC. Each persisted candle records provider key, ingestion timestamp, closed/provisional status and endpoint metadata.

## Durable OHLCV storage

Migration 20261202111534_market_candles_ohlcv_storage adds public.market_candles, keyed by workspace, symbol, timeframe and candle open time. It stores OHLC, base volume, quote turnover, trade count, close time, provider, closed state and metadata.

- RLS is enabled. Authenticated workspace members can read their workspace candles.
- Direct browser INSERT/UPDATE is denied.
- The nexus_upsert_market_candles RPC is executable only by service_role.
- The authenticated nexus-market Edge Function checks the caller's workspace membership and role before using its server-only client to call the RPC.
- Upserts are idempotent on the candle key, so re-syncing updates provisional candles and does not create duplicates.
- Each per-symbol batch creates an ingestion_runs record linked to the NEXUS multi-exchange sync source and updates the registered Binance/Bybit source status.
- The authenticated nexus-api exposes GET /workspaces/{workspace_id}/market-candles?symbol=BTCUSDT&timeframe=5m&limit=500; the route checks membership and RLS remains active.

## Full-universe history sync

Users with owner, admin or analyst role can select "Sync full market history" in the Markets page. The function fetches the four native intervals for all 20 assets, derives the 10m series from the 5m response, and persists the data in per-symbol atomic upsert batches.

A complete sync requests up to 500 candles for 1m, 30m and 1h, up to 1,000 5m candles as the source for up to 500 derived 10m candles: approximately 3,000 rows per asset, or up to 60,000 rows across 20 assets before overlap/upsert. Unsupported pairs, exchange rate limits, regional network restrictions and provider outages are returned as per-symbol failures; partial results are not reported as full success.

After sync, the selected chart is refreshed from persisted Supabase history while the live WebSocket remains connected to the active exchange feed.

## Runtime boundaries

The live chart streams while a user has the Markets page open. Full-universe historical synchronization is user-triggered; a scheduled server-side refresh while all users are offline has not yet been enabled. A cron schedule requires a separately secured server-to-server credential and operational monitoring. Do not mark the data source as continuously current when the browser is closed.

This release covers crypto spot USDT pairs only. It does not cover futures, options, FX, equities, indices, commodities, Iranian exchange prices or order execution. Public API access does not itself grant commercial redistribution rights. Review exchange terms and data licensing before commercial redistribution.

## Verification and release gates

- Schema migration applied to the NEXUS-OS Supabase project.
- RLS and grants verified: authenticated SELECT allowed; authenticated INSERT and RPC execution denied; service_role RPC execution allowed.
- Transactional RPC smoke-tested using a rolled-back sample candle.
- nexus-market deployed with JWT verification enabled.
- nexus-api redeployed with the workspace-scoped candle history route.
- GitHub CI type-checks the new Edge Function; Pages workflow runs browser regression tests and deploys changes under web/.
- Remaining release gates: execute a real authenticated full-universe sync from the deployed site; verify external REST/WebSocket connectivity from the user's network; review sync logs and partial-failure behavior; add a secured scheduled refresh; configure monitoring and licensing.

## Official references

- Binance Spot market-data-only endpoints: https://developers.binance.me/en/docs/products/spot/faqs/market_data_only
- Binance Spot WebSocket market streams: https://developers.binance.info/en/docs/catalog/core-trading-spot-trading/api/ws-streams/~
- Bybit V5 public kline stream: https://bybit-exchange.github.io/docs/v5/websocket/public/kline
- Bybit public WebSocket connection and heartbeat: https://bybit-exchange.github.io/docs/v5/ws/connect
- Supabase Edge Functions: https://supabase.com/docs/guides/functions
- Supabase Cron: https://supabase.com/docs/guides/cron
- TradingView Lightweight Charts: https://tradingview.github.io/lightweight-charts/
