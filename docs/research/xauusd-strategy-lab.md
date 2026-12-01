# XAUUSD Strategy Lab — research record

## Scope and sample

- Instrument: XAUUSD.
- Execution bars: M5; regime context: last fully closed H1 candle.
- Sample: five complete calendar years, 2021-01-01 through 2025-12-31 UTC.
- Observed bars: 353,988 M5 rows; actual first/last rows: 2021-01-03 23:05 UTC to 2025-12-31 21:55 UTC.
- Dataset: public Dukascopy-derived archive, checksum verified in Deepnote.
- Quote limitation: the archive used here contains BID OHLC plus a spread field, not independently verified broker ASK OHLC. The lab therefore models ASK = BID + $0.30 full spread; slippage is $0.02 per side. Commission, financing/swap, broker-specific spread variation and market impact are not included.

## Candidate families

1. Trend pullback: EMA20/50/200 alignment, pullback to EMA20, RSI and H1 trend context.
2. Donchian breakout: 48-bar channel break with H1 regime, RSI and ADX filters.
3. Bollinger mean reversion: outer-band rejection, RSI extreme and low-ADX filter.
4. Intraday channel: 12-bar channel break in the 07:00–11:00 UTC window with ATR expansion.
5. Momentum expansion: 20-bar breakout with H1 trend, ADX and RSI confirmation.

All signals are formed at the M5 close and entered no earlier than the next bar open. Stop/target collisions within one OHLC bar are resolved conservatively as stop-first. Each candidate strategy is independently single-position; the selector permits only one portfolio position at a time.

## Adaptive selector

At each candidate entry time, the selector uses only shadow trades whose exits occurred strictly before that time. It evaluates a rolling 180-day history by strategy, side and H1 regime. Eligibility requires at least 12 prior trades, expectancy of at least +0.03R and profit factor of at least 1.05. A shrinkage/volatility penalty ranks eligible candidates. If none qualify, it stays flat. No future trade outcome is used to make a current selection.

## First full-sample benchmark (spread $0.30, slippage $0.02/side)

| Strategy | Trades | Win rate | Profit factor | Expectancy (R) | Net (R) |
|---|---:|---:|---:|---:|---:|
| Trend pullback | 7,539 | 30.02% | 0.8045 | -0.1375 | -1,036.73 |
| Donchian breakout | 4,090 | 28.31% | 0.8095 | -0.1370 | -560.53 |
| Bollinger mean reversion | 317 | 36.28% | 0.8984 | -0.0652 | -20.67 |
| Intraday channel | 3,425 | 27.97% | 0.7646 | -0.1709 | -585.50 |
| Momentum expansion | 3,088 | 28.59% | 0.8547 | -0.1030 | -317.99 |
| Adaptive selector | 1,122 | 30.21% | 0.9011 | -0.0689 | -77.32 |

The adaptive selector's 2025 result was +0.0147R expectancy and PF 1.0217 over 541 trades, but the full 2021–2025 result remained negative. This is not sufficient evidence of a tradable edge.

## Chronological parameter experiment

A predeclared small grid was ranked only on 2021–2023. 2024 was validation and 2025 was held out. The training winner was Bollinger mean reversion with 1.0 ATR stop and 3.5R target (181 training trades; +0.1286R expectancy; PF 1.1723). It failed validation (69 trades; -0.3035R; PF 0.6370) and the final test (66 trades; -0.3292R; PF 0.6081). This is a clear overfit signal.

Some parameter variants happened to show PF slightly above 1 in 2025 while having negative training and validation expectancy. They are not eligible for selection because choosing them would use the final holdout to select the model.

## Decision

**No strategy is approved for live execution.** None of the five fixed candidates had positive full-sample expectancy; the past-only selector was still negative overall; and the best in-sample parameter choice failed both later periods. The system should prefer no trade over forcing a selection.

## Deepnote artifacts

- `data/xauusd_strategy_lab_candidates_2021_2025.csv`
- `data/xauusd_strategy_lab_selected_2021_2025.csv`
- `data/xauusd_strategy_lab_selector_audit_2021_2025.csv`
- `data/xauusd_strategy_lab_report_2021_2025.json`
- `data/xauusd_strategy_lab_parameter_sweep_2021_2025.json`

These results are research estimates under the stated synthetic-spread execution model, not broker-verified fills or a promise of future performance.

## Spread sensitivity and segmentation

The in-sample Bollinger winner (1.0 ATR stop / 3.5R target) was rerun at three assumed full spreads:

| Full spread | 2021–2025 expectancy | PF | 2024 expectancy | 2025 expectancy |
|---:|---:|---:|---:|---:|
| $0.15 | +0.0093R | 1.0121 | -0.2463R | -0.1898R |
| $0.30 | -0.0644R | 0.9181 | -0.3136R | -0.3292R |
| $0.50 | -0.1319R | 0.8340 | -0.3171R | -0.3327R |

Even at the optimistic $0.15 spread, the 2024 and 2025 holdouts were negative. The full-sample near-flat result is not robust and does not overturn the failed out-of-sample test.

The best side/regime cells were small samples (for example, intraday-channel short/range had only 8 trades). Such slices are exploratory and must not be promoted as edges without larger independent holdouts and multiple-testing correction.
