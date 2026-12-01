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
