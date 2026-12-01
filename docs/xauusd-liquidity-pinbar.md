# XAUUSD Liquidity Sweep + Pin Bar — Research Specification

## Scope
- Instrument: spot gold vs USD (XAUUSD), Dukascopy historical data.
- Execution timeframe: M5.
- Liquidity structure timeframe: H1.
- Research only. No live trading or broker connection.
- All timestamps are UTC. Preserve source, price side, download time and checksums.

## Initial deterministic rules (v0.2)
1. H1 liquidity pools are confirmed swing highs/lows using a 3-left / 3-right pivot. A pivot high or low is usable only after the final right-side H1 candle has closed; both sides use the same close-time convention to avoid look-ahead.
2. On M5, a bullish sweep requires price to trade below a confirmed H1 swing low by at least 0.12 × H1 ATR(14), then close back above that level. Bearish sweep is symmetric at an H1 swing high.
3. After the sweep, search up to three M5 bars for a rejection pin bar. Initial body/range cap is 35%; dominant wick/body ratio at least 2.0. Long requires bullish close; short requires bearish close. These are explicit initial assumptions and should be sensitivity-tested.
4. After the initial pin bar closes, wait for a second rejection candle within the next two M5 bars. Hammer and inverted-hammer wick geometry are both accepted; direction is confirmed by candle body (bullish for long, bearish for short).
5. Once confirmation closes, arm a stop entry just beyond the initial pin-bar close (initial offset $0.02). The entry must be triggered by a later bar, never by data from the confirmation bar itself.
6. Stop is beyond the initial pin-bar extreme plus $0.05. Reject trades with stop distance outside $0.10–$15.00.
7. Up to three separate legs target the next distinct confirmed H1 liquidity pools in the trade direction. Do not invent targets; skip a setup if no next pool exists.
8. BID/ASK execution: long entry on ASK and exit/stop/target on BID; short entry on BID and exit/stop/target on ASK. Add configurable slippage. If stop and target both occur inside the same OHLC bar, assume stop first (conservative).
9. One setup at a time; no overlapping new setup until the confirmation window closes. Time exit after 288 M5 bars (24 hours).

## Data
Preferred production research source: Dukascopy bid and ask OHLC/tick data. Dukascopy publishes XAUUSD M5/H1 history from 2003-05-05 UTC; downloader documentation: https://www.dukascopy-node.app/instrument/xauusd. The direct Dukascopy request from the Deepnote runtime returned HTTP 403 (CloudFront), so no Dukascopy data was ingested in the current pilot.

Pilot fallback: public GetData XAUUSD M5 and H1 GitHub samples, loaded from `getdata-finance/xauusd-5m-ohlcv-metals-historical-data` and `getdata-finance/xauusd-1h-ohlcv-metals-historical-data`. The sample quote side is unspecified and contains no separate bid/ask. The pilot therefore creates synthetic bid/ask around the reference OHLC using a fixed full spread assumption; this is exploratory only and must not be treated as broker-accurate execution.

## Validation plan
- Run a unit test suite on synthetic candles.
- Backtest at least 3–5 years where clean data is available.
- Chronological split: 60% development, 20% validation, 20% final untouched test.
- Walk-forward and parameter sensitivity; avoid selecting a single best parameter combination.
- Report win rate, profit factor, expectancy in R, net R, max drawdown in R, average win/loss, sample size, and results by year/session/volatility regime.
- Repeat with higher spread and slippage assumptions.
- Never claim the strategy works from an in-sample win rate alone.


## Corrected pilot v0.2 — preliminary, not a validated edge

Dataset: public GetData reference OHLC sample, 2026-03-26 02:30 UTC through 2026-09-25 20:40 UTC; 35,954 M5 bars and 3,006 H1 bars. The source does not identify bid/ask quote side. The pilot therefore creates synthetic BID/ASK around reference OHLC using a fixed full-spread assumption and is not broker-accurate.

The v0.2 run supersedes all v0.1 metrics. It includes the corrected H1 low-pivot availability timestamp, adverse opening-gap stop fills and slippage on time exits. Synthetic spread is USD 0.30 full spread; slippage is USD 0.02 per fill.

Baseline at USD 0.30 assumed full spread:
- 119 filled setups / 356 independent trade legs
- Leg-level win rate: 14.33%
- Profit factor: 0.7052
- Expectancy: -0.2565 R per leg
- Net result: -91.3244 R
- Maximum realized drawdown: -155.1890 R
- Setup-level win rate: 15.13%; average net result: -0.7674 R per setup
- Positive / negative setups: 18 / 101
- Exit mix: 15.73% target exits, 84.27% stop exits

### Spread sensitivity

Slippage remains USD 0.02 per fill.

| Assumed full spread | Filled setups | Legs | Win rate | Profit factor | Expectancy (R/leg) | Net R | Max drawdown (R) |
|---:|---:|---:|---:|---:|---:|---:|---:|
| $0.15 | 121 | 362 | 14.36% | 0.7135 | -0.2505 | -90.6825 | -156.9223 |
| $0.30 | 119 | 356 | 14.33% | 0.7052 | -0.2565 | -91.3244 | -155.1890 |
| $0.50 | 117 | 351 | 13.11% | 0.5841 | -0.3681 | -129.2121 | -157.8224 |

Interpretation: the tested rule set remains negative across all three spread assumptions. These results do not justify live trading. The sample covers only about six months, uses one unlabelled reference OHLC source, and does not model broker-specific bid/ask, commissions, swap, concurrent capital exposure or realistic account sizing. The drawdown is expressed in realized R, not account-equity percentage. Obtain at least 3–5 years of broker-specific BID/ASK data and use chronological out-of-sample and walk-forward validation before considering any demo execution.

## Implementation corrections in v0.2
- H1 swing highs and lows now become available at the same timestamp: the close of the final right-side confirmation candle. This fixes a one-hour look-ahead leak that previously affected swing lows.
- When a single M5 candle sweeps more than one eligible pool, the deepest penetration is selected deterministically.
- BID/ASK M5 frames are checked for identical timestamps and synchronized open/close quotes; high/low extrema are not compared directly because their intrabar timestamps can differ.
- Stop fills account for adverse opening gaps; time exits include configured slippage.
- CSV ingestion validates timestamps, numeric OHLC, duplicates, finite positive prices and candle geometry before the backtest starts.
- The strategy remains research-only. The pilot data is unlabelled reference OHLC with synthetic spread and cannot establish a broker-specific edge.
