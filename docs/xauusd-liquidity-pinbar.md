# XAUUSD Liquidity Sweep + Pin Bar — Research Specification

## Scope
- Instrument: spot gold vs USD (XAUUSD), Dukascopy historical data.
- Execution timeframe: M5.
- Liquidity structure timeframe: H1.
- Research only. No live trading or broker connection.
- All timestamps are UTC. Preserve source, price side, download time and checksums.

## Initial deterministic rules (v0.1)
1. H1 liquidity pools are confirmed swing highs/lows using a 3-left / 3-right pivot. A pivot is usable only after all three right-side H1 candles have closed; this avoids look-ahead.
2. On M5, a bullish sweep requires price to trade below a confirmed H1 swing low by at least 0.12 × H1 ATR(14), then close back above that level. Bearish sweep is symmetric at an H1 swing high.
3. After the sweep, search up to three M5 bars for a rejection pin bar. Initial body/range cap is 35%; dominant wick/body ratio at least 2.0. Long requires bullish close; short requires bearish close. These are explicit initial assumptions and should be sensitivity-tested.
4. After the initial pin bar closes, wait for a second rejection candle within the next two M5 bars. Hammer and inverted-hammer wick geometry are both accepted; direction is confirmed by candle body (bullish for long, bearish for short).
5. Once confirmation closes, arm a stop entry just beyond the initial pin-bar close (initial offset $0.02). The entry must be triggered by a later bar, never by data from the confirmation bar itself.
6. Stop is beyond the initial pin-bar extreme plus $0.05. Reject trades with stop distance outside $0.10–$15.00.
7. Up to three separate legs target the next distinct confirmed H1 liquidity pools in the trade direction. Do not invent targets; skip a setup if no next pool exists.
8. BID/ASK execution: long entry on ASK and exit/stop/target on BID; short entry on BID and exit/stop/target on ASK. Add configurable slippage. If stop and target both occur inside the same OHLC bar, assume stop first (conservative).
9. One setup at a time; no overlapping new setup until the confirmation window closes. Time exit after 288 M5 bars (24 hours).

## Data
Use Dukascopy bid and ask OHLC files. Download M5 and H1 separately, align timestamps, check duplicates/gaps, market closure intervals, impossible OHLC, and bid/ask inversion. Do not mix broker feeds without recording the source. Dukascopy has published XAUUSD M5/H1 history from 2003-05-05 UTC. The downloader command is documented at https://www.dukascopy-node.app/instrument/xauusd.

## Validation plan
- Run a unit test suite on synthetic candles.
- Backtest at least 3–5 years where clean data is available.
- Chronological split: 60% development, 20% validation, 20% final untouched test.
- Walk-forward and parameter sensitivity; avoid selecting a single best parameter combination.
- Report win rate, profit factor, expectancy in R, net R, max drawdown in R, average win/loss, sample size, and results by year/session/volatility regime.
- Repeat with higher spread and slippage assumptions.
- Never claim the strategy works from an in-sample win rate alone.
