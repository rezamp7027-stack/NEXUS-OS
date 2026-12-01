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
Preferred production research source: Dukascopy bid and ask OHLC/tick data. Dukascopy publishes XAUUSD M5/H1 history from 2003-05-05 UTC; downloader documentation: https://www.dukascopy-node.app/instrument/xauusd. The direct Dukascopy request from the Deepnote runtime returned HTTP 403 (CloudFront), so no Dukascopy data was ingested in the current pilot.\n\nPilot fallback: public GetData XAUUSD M5 and H1 GitHub samples, loaded from `getdata-finance/xauusd-5m-ohlcv-metals-historical-data` and `getdata-finance/xauusd-1h-ohlcv-metals-historical-data`. The sample quote side is unspecified and contains no separate bid/ask. The pilot therefore creates synthetic bid/ask around the reference OHLC using a fixed full spread assumption; this is exploratory only and must not be treated as broker-accurate execution.

## Validation plan
- Run a unit test suite on synthetic candles.
- Backtest at least 3–5 years where clean data is available.
- Chronological split: 60% development, 20% validation, 20% final untouched test.
- Walk-forward and parameter sensitivity; avoid selecting a single best parameter combination.
- Report win rate, profit factor, expectancy in R, net R, max drawdown in R, average win/loss, sample size, and results by year/session/volatility regime.
- Repeat with higher spread and slippage assumptions.
- Never claim the strategy works from an in-sample win rate alone.


## Preliminary pilot result (not a validated edge)

Dataset: public GetData reference OHLC sample, 2026-03-26 through 2026-09-25 UTC; 35,954 M5 bars and 3,006 H1 bars. Quality checks found zero duplicate timestamps, zero missing OHLC rows and zero invalid OHLC bars. Session/weekend gaps remain and are not treated as missing trading bars.

Execution assumptions: fixed full spread USD 0.30, slippage USD 0.02 per fill, synthetic BID/ASK derived from unlabelled reference OHLC. Results are not broker-specific.

Baseline (119 filled setups, 356 trade legs):
- Leg-level win rate: 14.33%
- Profit factor: 0.7211
- Expectancy: -0.2374 R per leg
- Net: -84.5013 R
- Maximum drawdown: -149.8221 R (realized R, exit-time sorted)
- Setup-level win rate: 15.13%; average net result: -0.7101 R per setup
- Long legs: 203; average +0.0651 R, net +13.2111 R
- Short legs: 153; average -0.6386 R, net -97.7124 R

Interpretation: this initial specification is not profitable on the available pilot sample under the stated assumptions. The short side is the main negative contributor. The six-month, single-source, unlabelled-quote sample is too short and too weak for a final performance claim. Do not enable live trading. Next gates: obtain multi-year broker-appropriate bid/ask data, test spread/slippage sensitivity, add chronological out-of-sample and walk-forward splits, and re-check long/short behavior without selecting parameters on the final holdout.


### Spread sensitivity

The same rule set was re-run with different synthetic full-spread assumptions (USD per ounce); slippage remained USD 0.02 per fill.

| Assumed full spread | Filled setups | Legs | Win rate | Profit factor | Expectancy (R/leg) | Net R | Max drawdown (R) |
|---:|---:|---:|---:|---:|---:|---:|---:|
| $0.15 | 121 | 362 | 14.36% | 0.7298 | -0.2309 | -83.5913 | -151.7029 |
| $0.30 | 119 | 356 | 14.33% | 0.7211 | -0.2374 | -84.5013 | -149.8221 |
| $0.50 | 117 | 351 | 13.11% | 0.5989 | -0.3463 | -121.5356 | -152.2588 |

The negative expectancy persists across all three spread assumptions. Maximum drawdown is calculated from realized R grouped and ordered by exit timestamp; it is not an account-equity percentage and does not model concurrent open exposure. This is a robustness warning, not proof of the strategy's long-run behavior.


Chronological drawdown correction: the initial pilot output accumulated leg results in insertion order. The metric was corrected to group realized R by exit timestamp and sort chronologically. The corrected baseline drawdown is -149.8221R (not the earlier -152.8457R). Win rate, profit factor, expectancy and net R are unchanged.


## Implementation corrections in v0.2
- H1 swing highs and lows now become available at the same timestamp: the close of the final right-side confirmation candle. This fixes a one-hour look-ahead leak that previously affected swing lows.
- When a single M5 candle sweeps more than one eligible pool, the deepest penetration is selected deterministically.
- BID/ASK frames are checked for aligned timestamps and non-crossed corresponding OHLC quotes.
- Stop fills account for adverse opening gaps; time exits include configured slippage.
- CSV ingestion validates timestamps, numeric OHLC, duplicates, finite positive prices and candle geometry before the backtest starts.
- The strategy remains research-only. The pilot data is unlabelled reference OHLC with synthetic spread and cannot establish a broker-specific edge.
