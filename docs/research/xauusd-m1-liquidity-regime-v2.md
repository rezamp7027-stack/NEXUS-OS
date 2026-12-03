# XAUUSD M1 Liquidity / Regime Engine v2

Status: experimental research only; not approved for live execution.

## Hypotheses
- Internal liquidity: prior 20-bar highs/lows.
- External liquidity: prior 120-bar highs/lows.
- Equal-high/low retests: current extremes within 0.12 ATR of the prior 60-bar extreme. This is a rolling-extreme approximation, not a fully clustered swing-point algorithm.
- Sweep: price penetrates a prior pool and closes back through it.
- Failed breakout: price trades beyond the prior internal range and closes back inside.
- Regimes: trend/range from ADX; high/low volatility from fast/slow true-range ratio.
- M5/M15/H1 context: completed resampled candles only; M1 is used for entry decisions.

## Independently tested strategies
1. Liquidity sweep reversal
2. Failed breakout reversal
3. Trend pullback
4. Range reversion
5. Breakout continuation
6. Regime-conditioned ensemble

## Execution assumptions
- Separate BID/ASK OHLC input.
- Signal at M1 close; simulated entry at next M1 open.
- Long entries use ASK and long exits use BID; short entries use BID and short exits use ASK.
- Fixed per-side slippage and spread cap.
- If stop and target are both touched in one candle, stop is assumed first.
- Fixed ATR stop and R-multiple target; fixed maximum holding horizon.
- No commissions, latency, partial fills, market impact or broker-specific execution model are included yet.

## Validation protocol
- Compare each strategy independently and by year, side and regime.
- Do not select the best strategy on aggregate five-year results alone.
- Use chronological train/validation/test splits and a final untouched holdout after hypotheses and parameters are frozen.
- Run spread/slippage sensitivity and confidence intervals.
- Require positive net expectancy and stable out-of-sample results; PF > 1.20 is a development gate, not a guarantee.
- Paper trade before any live deployment.

## Known limitations
- Equal-high/low detection is currently a retest of a rolling extreme, not a robust pivot-cluster implementation.
- Regime labels are rule-based and mutually exclusive; transition states and news/event shocks need separate treatment.
- Current model compares fixed parameter settings; stop/target calibration and position sizing need a separate validation layer.
- No online learning is trained from these new strategy results yet. This engine first produces auditable candidate trades and regime breakdowns.
- This module is isolated on a research branch and does not replace the production/default engine.


## First five-year M1 run (2021-12-01 to 2026-11-30)

The first six fixed-rule strategies all lost after BID/ASK execution and $0.02/side slippage. Best aggregate candidate was the regime ensemble: 37,499 trades, 16.358% wins, PF 0.3222, expectancy -0.60885R, net -22,831.114R. It is not a viable strategy. The previous online baseline remains less negative (PF 0.6222, expectancy -0.24817R).

The dominant failure mode was stop frequency: 31,330/37,499 ensemble trades hit the stop; stop exits averaged -1.0747R, while target exits averaged +1.7811R. Every calendar year remained negative. The new rules therefore failed the acceptance gate and must not replace the baseline.

A prequential meta-selector was added as a second experiment. It estimates each strategy/side/regime's mean R and lower confidence bound using only outcomes whose exit time is earlier than the current decision. It chooses at most one position globally and otherwise returns NO_TRADE. Its full five-year selector result must be inspected before any promotion.


## Prequential decision-selector result

The second experiment scored 357,848 candidate trades by strategy/side/regime using only outcomes with exit_time <= the candidate entry_time. It required at least 40 matured observations and a lower confidence bound above +0.02R. The selector passed its synthetic positive-edge sanity test, but on the five-year market candidates it selected **zero trades**: no strategy/side/regime bucket demonstrated a sufficiently positive historical lower-bound estimate. This is a valid NO_TRADE result, not a profitable strategy.

## Comparison and decision

| Engine | Trades | PF | Expectancy |
|---|---:|---:|---:|
| Existing online baseline | 7,579 | 0.6222 | -0.24817R |
| Best fixed-rule candidate (regime ensemble) | 37,499 | 0.3222 | -0.60885R |
| Prequential meta-selector | 0 | N/A | N/A (NO_TRADE) |

Conclusion: the liquidity/regime feature expansion did not improve returns. The meta-selector correctly abstained because none of the tested strategy/side/regime buckets cleared the edge threshold. Keep the existing baseline unchanged; do not merge this research branch as a production strategy. Further work should focus on correcting signal definitions and modeling execution costs before exploring more parameters.
