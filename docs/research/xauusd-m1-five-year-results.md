# XAUUSD M1 Five-Year Research Results

## Data

- Source: Dukascopy XAUUSD one-minute BID and ASK OHLC.
- Window: 2021-12-01 00:00 UTC through 2026-11-30 23:58 UTC.
- Matched rows: 1,772,541.
- BID rows: 1,772,541; ASK rows: 1,772,542.
- Median close spread: USD 0.407.
- 95th percentile close spread: USD 0.800.
- Maximum observed close spread: USD 14.74.
- Timestamp gaps over one minute: 1,645; over 15 minutes: 1,293.
- The replay uses actual BID/ASK sides, drops flat zero-volume candles at ingestion, rejects entry spreads above USD 0.80, and invalidates bracket samples crossing gaps above 15 minutes.

Dukascopy is a reference OTC feed. It is not a substitute for the intended broker's exact quote stream, spread schedule, commissions, latency, or fills.

## Baseline online learner

The baseline uses candle anatomy, returns, EMA gaps, RSI, ATR/volatility, spread, and UTC time features. It updates long and short logistic models sequentially after each ten-candle bracket outcome has fully matured.

Fixed assumptions:
- 10-candle maximum holding horizon
- Stop: 1.2 × ATR(14)
- Target: 1.5R
- Slippage: USD 0.02 per side
- Maximum entry spread: USD 0.80
- Probability threshold: 0.58
- Minimum long/short score separation: 0.04
- Stop-first resolution when stop and target are both touched within one candle
- One simulated open position at a time

Results:
- Training updates: 3,341,250 (1,670,625 per side)
- Executed simulated positions: 7,579
- Win rate: 32.392%
- Profit factor: 0.6222
- Expectancy: -0.24817R per trade
- Net result: -1,880.9176R
- Maximum drawdown: -1,891.6617R

Yearly profit factor was below 1.0 in every year: 2021 0.6212; 2022 0.5599; 2023 0.5788; 2024 0.6253; 2025 0.6440; 2026 0.6912.

The selected-trade mean model score was 0.6414 while the realized win rate was 0.3239. The selected-trade Brier score was 0.3231. The model's ranking/calibration is not reliable enough for deployment.

## Failed higher-timeframe feature experiment

A second experiment added long EMA slope, ADX, Bollinger and Donchian features, ATR regime, and completed M5/M15/H1 trend context. It preserved causal alignment, but performed worse:
- Executed simulated positions: 120,860
- Win rate: 26.445%
- Profit factor: 0.4480
- Expectancy: -0.40090R
- Net result: -48,452.9379R
- Maximum drawdown: -48,457.0037R
- Selected-trade mean score: 0.7466; realized win rate: 0.2645; Brier score: 0.4394

This experiment is intentionally not merged into the production research module. Its pull request was closed without merging.

## Decision

Neither experiment demonstrates a tradable positive edge. Do not activate live trading, increase leverage, or treat the model scores as calibrated probabilities. The correct current system decision is NO_TRADE.

Further research should test genuinely different hypotheses (e.g. event/volatility filters, market-structure triggers, and broker-specific execution data) with parameters selected only on earlier chronological periods and a final untouched period. Any new candidate must pass positive out-of-sample expectancy, profit factor above 1.10, stable year/side/regime performance, drawdown limits, calibration, spread/slippage sensitivity, and forward paper trading before live use.

These are historical research results, not a guarantee of future performance.
