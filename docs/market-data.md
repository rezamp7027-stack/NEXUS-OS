# Live crypto market data

## Implemented market terminal

The GitHub Pages web client includes a live spot-market terminal in the Markets section.

- Primary public feed: Binance Spot REST + WebSocket.
- Secondary public feed: Bybit Spot REST + WebSocket, used when Binance history requests fail.
- Tracked USDT spot pairs: BTC, ETH, BNB, SOL, XRP, ADA, DOGE, TRX, TON, LINK, AVAX, DOT, LTC, BCH, XLM, NEAR, UNI, ETC, APT and ATOM.
- Timeframes: 1m, 5m, 10m, 30m and 1h.
- Historical candles: up to 1,000 source candles per chart request.
- Live candles: exchange kline WebSocket updates; the chart updates the current candle in place and appends a new candle when the interval rolls over.
- Technical display: candlesticks, volume histogram, optional EMA 20 / EMA 50 overlays, RSI 14 and MACD histogram value, 24-hour price change, high, low and quote volume.
- Chart engine: TradingView Lightweight Charts v5, loaded as an ES module from jsDelivr.
- Provider credentials: none required for these public market-data endpoints. No trading permissions or order execution are enabled.

## Timeframe construction

Binance and Bybit provide native 1m, 5m, 30m and 1h candles used by this terminal. Neither adapter assumes a native 10m interval. The 10m view is derived from 1m candles, grouped on UTC epoch-aligned 600-second boundaries. OHLCV aggregation uses the first open, maximum high, minimum low, last close and summed base/quote volume. The current 10m candle remains provisional until its bucket closes.

## Data quality and provenance

The terminal identifies the exchange provider used for the loaded history and displays the latest client receipt time. It does not merge prices from different exchanges into a synthetic candle. If Binance history is unavailable, the selected chart is loaded from Bybit instead; the provider label changes accordingly. Browser WebSocket reconnection is automatic.

Twenty crypto assets and two provider records (Binance primary, Bybit secondary) are registered in the current NEXUS workspace. Provider records are marked configured, not active, because this release does not run a persistent server-side market ingestion scheduler. The browser terminal obtains public live data directly and does not persist every tick or candle into PostgreSQL.

## Boundaries and production follow-up

- This release covers public spot USDT pairs, not futures, options, Iranian exchange prices, fiat FX, equities or commodities.
- Exchange availability, geofencing, CORS, network filtering, rate limits and public API policy can affect access from a user's network.
- Public exchange endpoints are not an entitlement to redistribute data commercially. Review each provider's terms and applicable market-data licensing before public commercial redistribution.
- The terminal is a market-data and charting interface, not an execution venue or investment signal. Live order execution remains disabled.
- Production ingestion still requires a server-side scheduler/worker, provider-specific monitoring, durable OHLCV storage, retry/dead-letter handling, freshness SLOs and independent data reconciliation.

## Official technical references

- Binance Spot WebSocket market streams: https://developers.binance.com/docs/binance-spot-api-docs/web-socket-streams
- Binance Spot REST API: https://developers.binance.com/docs/binance-spot-api-docs/rest-api
- Bybit V5 market kline: https://bybit-exchange.github.io/docs/v5/market/kline
- Bybit public WebSocket kline: https://bybit-exchange.github.io/docs/v5/websocket/public/kline
- TradingView Lightweight Charts: https://tradingview.github.io/lightweight-charts/
