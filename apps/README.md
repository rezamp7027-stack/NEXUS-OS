# NEXUS OS Command Center

## Local run

```bash
pip install -r apps/requirements.txt
streamlit run apps/command_center.py
```

The bilingual Streamlit app has demo and authenticated workspace modes. The hosted Deepnote copy is synchronized with `apps/command_center.py`.

## XAUUSD Strategy Lab

The Strategy Lab is a research/backtest tool only. It does not submit broker orders.

Required CSV uploads:
1. XAUUSD BID M5 candles
2. XAUUSD ASK M5 candles
3. XAUUSD BID H1 candles

Each CSV requires `timestamp,open,high,low,close`. Timestamp values with an explicit offset are converted to UTC; naive timestamps are interpreted as UTC. BID M5 and ASK M5 timestamps must align exactly. OHLC values must be finite, positive and geometrically valid. Each upload is limited to 50 MB.

The engine uses H1 confirmed swing liquidity levels, M5 sweep/pin-bar/confirmation logic, up to three independent target legs, bid/ask-aware fills, configurable slippage and stop-first handling for ambiguous same-candle exits.

Completed runs are held in session state until the user saves them. Saving is available to workspace owners, admins and analysts. Run metadata and trade legs are persisted atomically in Supabase through `create_strategy_backtest`.

## Limitations

- No live order routing, broker API, position sizing, concurrent exposure model, commission or swap model.
- The current six-month public reference OHLC pilot has no quote-side metadata and uses synthetic spread; it is not broker-accurate.
- Current combined strategy expectancy is negative on that pilot. Do not use the result for live trading.
- Multi-year broker-specific BID/ASK history and chronological out-of-sample/walk-forward validation are required before any demo-trading decision.
