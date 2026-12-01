# XAUUSD M1 Online Learning Lab

## Scope

This is a research-only, event-driven online learner for XAUUSD on one-minute candles. It consumes separate BID and ASK OHLC candles in UTC. It does not submit broker orders and does not promise profitability.

## Data

Use Dukascopy XAUUSD M1 BID and ASK feeds. Merge both sides by timestamp using an inner join. Do not synthesize ASK from BID, resample M5 into M1, or fill missing candles with interpolated prices. Audit gaps, duplicates, crossed quotes, OHLC validity, and observed spread before replay.

Dukascopy's OTC feed is a reference feed; a broker's XAUUSD CFD quote, commission, financing, execution latency, and slippage may differ.

## Online learning contract

At the close of candle t:

1. Build features only from candles at or before t.
2. Mature the training example from t - H only after all H forward candles have closed.
3. Label long and short hypothetical bracket outcomes independently using actual ASK entry / BID exit for longs and BID entry / ASK exit for shorts.
4. Update each online logistic model with one partial_fit step per matured candle and side.
5. Score the just-closed candle and produce a candidate for the next candle's open.
6. Permit only one simulated open position at a time; overlapping candidates are marked SKIP_OVERLAP.

This is prequential learning: a sample's outcome is never used to predict that same sample. No shuffled train/test split is used.

## Features

Returns over 1, 2, 3, 5, 10 and 20 minutes; EMA gaps and long EMA slope normalized by ATR; RSI(7/14); ADX; Bollinger z-score and width; Donchian channel distances; ATR regime ratio; candle range/body/wicks/close location; rolling volatility; observed spread relative to ATR and price; UTC time-of-day and weekday cycles; and completed M5/M15/H1 trend context. Higher-timeframe features are aligned only after the corresponding higher-timeframe candle has fully closed.

## Fixed initial execution assumptions

- Forward label / maximum holding horizon: 10 M1 candles
- Stop: 1.2 × ATR(14)
- Target: 1.5R
- Slippage: $0.02 per side
- Maximum observed spread filter: $0.80
- Probability threshold: 0.58
- Minimum long-vs-short score separation: 0.04
- Same-candle stop/target ambiguity: stop is assumed first (conservative)
- Gaps greater than 15 minutes invalidate a bracket sample

These are predeclared research parameters, not optimized claims. If the spread filter rejects a large fraction of a user's broker conditions, that must be reported rather than silently relaxed.

## Outputs

run_online_backtest returns:
- simulated positions with entry, stop, target, exit, R-multiple and exit reason;
- candidate position plans with long/short model scores, proposed entry/stop/target, risk distance and OPEN_LONG, OPEN_SHORT or SKIP_OVERLAP;
- a compact training audit sampled every 1,000 updates;
- aggregate and year-by-year performance metrics.

The model scores are raw logistic probabilities and must be calibration-tested on untouched chronological data before being interpreted as true probabilities.

## Acceptance gates before any live use

Require, at minimum:
- complete BID/ASK coverage and a documented gap/spread audit;
- positive net expectancy after observed spread and conservative slippage;
- profit factor above 1.10 in the final chronological test, not just in-sample;
- positive expectancy in multiple calendar years and across long/short sides;
- tolerable maximum drawdown and adequate trade count;
- calibration and sensitivity checks across realistic spread/slippage regimes;
- forward paper trading on the intended broker feed.

If these gates fail, the correct output is NO_TRADE, not a forced recommendation. Never represent a backtest as a guarantee of future returns.
