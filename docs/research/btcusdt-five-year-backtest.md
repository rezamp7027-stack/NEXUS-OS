# BTCUSDT USD-M perpetual — five-year M1/M5 backtest

**Decision: NO TRADE.** The tested NEXUS liquidity/structure/regime rules did not demonstrate positive expectancy on BTCUSDT. The result remains negative on the chronological holdout, including an optimistic maker-like fee/slippage scenario.

## Scope and data

- Instrument: Binance USD-M BTCUSDT perpetual
- Window: 2021-10-01 00:00 UTC to 2026-09-30 23:59 UTC
- Resolution: 1-minute source candles; secondary 5-minute execution test
- Source: `ismatsamadov/binance-usdt-archive`, Binance Vision-derived data
- M1 bars: 2,629,440
- Funding records in the test window: 5,478
- Missing minutes: 0
- Gaps over one minute: 0
- OHLC integrity violations: 0
- Duplicate timestamps after deduplication: 0
- Zero-volume rows: 308
- BTC buy-and-hold price return over the same window: +90.79%

**License:** the source dataset is CC BY-NC-SA 4.0 and is restricted to non-commercial research. Do not redistribute it or embed it in a commercial NEXUS product. The backtest code is separate from the dataset.

## Execution and cost assumptions

- Next-bar open entry
- M1 stop: 1.0 × ATR; target: 1.8R; max holding period: 30 minutes
- M5 baseline: 1.0 × ATR; target: 1.8R; max holding period: 30 minutes (6 M5 bars)
- Stop-first resolution when stop and target both fall within one OHLC candle
- Taker fee assumption: 5 bps per side
- Slippage assumption: 2 bps per side
- Historical funding charged/credited at funding timestamps crossed by an open position
- No liquidation or margin engine; no tick/order-book queue simulation

The funding effect was small on average for these short-duration trades. The dominant costs were taker fees and slippage, particularly on M1 where median stop distance was only about 6–8 bps.

## M1 results — full five years

| Strategy | Trades | Win rate | Profit factor | Expectancy |
|---|---:|---:|---:|---:|
| Regime Ensemble | 35,587 | 18.133% | 0.0576 | -2.15847R |
| Liquidity Sweep | 40,762 | 15.249% | 0.0382 | -2.48547R |
| Failed Breakout | 96,586 | 14.579% | 0.0352 | -2.65022R |
| Range Reversion | 73,934 | 13.432% | 0.0284 | -2.72382R |
| Trend Pullback | 59,527 | 14.343% | 0.0318 | -2.90659R |
| Breakout | 56,397 | 12.462% | 0.0246 | -3.31691R |

All six strategies lost money. Regime Ensemble was only the least bad; it is not profitable.

### M1 holdout — 2025-01-01 to 2026-09-30

| Strategy | Trades | Win rate | Profit factor | Expectancy |
|---|---:|---:|---:|---:|
| Regime Ensemble | 12,165 | 15.134% | 0.0412 | -2.42414R |
| Liquidity Sweep | 13,354 | 12.625% | 0.0268 | -2.73540R |
| Failed Breakout | 33,902 | 11.934% | 0.0248 | -2.89375R |
| Range Reversion | 26,477 | 10.058% | 0.0178 | -3.06706R |
| Trend Pullback | 21,074 | 10.999% | 0.0200 | -3.30690R |
| Breakout | 20,482 | 10.131% | 0.0171 | -3.62705R |

The holdout is worse than the full-period aggregate for every strategy.

## M1 edge versus costs

| Strategy | Gross expectancy | Fee cost | Funding effect | Net expectancy |
|---|---:|---:|---:|---:|
| Regime Ensemble | -0.571R | 1.588R | ~0.000R | -2.158R |
| Liquidity Sweep | -0.641R | 1.844R | ~0.000R | -2.485R |
| Failed Breakout | -0.684R | 1.966R | ~0.000R | -2.650R |
| Range Reversion | -0.719R | 2.005R | ~0.000R | -2.724R |
| Trend Pullback | -0.734R | 2.173R | ~0.000R | -2.907R |
| Breakout | -0.864R | 2.453R | ~0.000R | -3.317R |

Two separate failures are present:

1. **The gross signal is already negative** before fees.
2. **The M1 stop distance is too small relative to round-trip costs.** Median risk distance was about 6–8 bps, while the assumed round-trip taker fee alone is 10 bps, before slippage.

Approximately 73–78% of M1 trades stopped out. The funding contribution was negligible on average; funding is not the reason the system failed.

## M5 results — same five-year data

The M5 test aggregates the M1 source candles into five-minute bars, enters on the next M5 bar, and keeps the maximum holding period at 30 minutes.

| Strategy | Trades | Win rate | Profit factor | Expectancy |
|---|---:|---:|---:|---:|
| Regime Ensemble | 8,108 | 27.245% | 0.2285 | -0.80008R |
| Range Reversion | 13,160 | 26.292% | 0.1884 | -0.94000R |
| Liquidity Sweep | 4,968 | 24.457% | 0.1580 | -1.02200R |
| Trend Pullback | 15,426 | 25.464% | 0.1737 | -1.02797R |
| Failed Breakout | 19,999 | 25.466% | 0.1683 | -1.03611R |
| Breakout | 10,076 | 25.973% | 0.2020 | -1.05548R |

M5 reduced the cost burden relative to the stop distance, but all six strategies remained negative.

### M5 gross edge versus fees

| Strategy | Gross expectancy | Fee cost | Funding effect | Net expectancy |
|---|---:|---:|---:|---:|
| Regime Ensemble | -0.239R | 0.561R | ~0.000R | -0.800R |
| Range Reversion | -0.268R | 0.672R | ~0.000R | -0.940R |
| Liquidity Sweep | -0.289R | 0.733R | ~0.000R | -1.022R |
| Trend Pullback | -0.272R | 0.755R | ~0.000R | -1.028R |
| Failed Breakout | -0.294R | 0.742R | ~0.000R | -1.036R |
| Breakout | -0.322R | 0.733R | ~0.000R | -1.055R |

M5 has a smaller fee burden than M1, but gross expectancy is still negative before fees.

### M5 holdout — 2025-01-01 to 2026-09-30

| Strategy | Trades | Win rate | Profit factor | Expectancy |
|---|---:|---:|---:|---:|
| Regime Ensemble | 2,801 | 26.455% | 0.2045 | -0.89128R |
| Range Reversion | 4,951 | 25.389% | 0.1598 | -1.03105R |
| Breakout | 3,806 | 25.407% | 0.1759 | -1.13308R |
| Trend Pullback | 5,198 | 25.048% | 0.1541 | -1.11162R |
| Liquidity Sweep | 1,786 | 23.684% | 0.1409 | -1.12769R |
| Failed Breakout | 7,490 | 23.965% | 0.1437 | -1.14996R |

Regime Ensemble remained the best relative candidate, but still returned **PF 0.2045** and **-0.89128R expectancy**. Every strategy remained negative on holdout.

## M5 parameter search — train only, then untouched holdout

A limited grid was tested on Regime Ensemble only:

- Stop: 1.0, 1.5, 2.0 ATR
- Reward/risk: 1.5, 2.0, 2.5
- Maximum hold: 30 or 60 minutes

All 18 tested parameter combinations had negative training expectancy. The best training configuration was 2.0 ATR stop, 2.5R target, 60-minute maximum hold:

- Training: 4,556 trades, 31.958% win rate, PF 0.4244, expectancy -0.36219R
- Untouched holdout: 2,406 trades, 29.717% win rate, PF 0.3516, expectancy -0.47146R

The best configuration selected from training still failed on holdout. The grid did not produce a profitable candidate.

### Optimistic execution stress

For that same training-selected M5 configuration, even an optimistic assumption of 2 bps fee per side and 0.5 bps slippage per side remained negative:

- Training: PF 0.7370, expectancy -0.12441R
- Holdout: PF 0.6586, expectancy -0.18154R

This is not a realistic guaranteed maker fill; it is an optimistic sensitivity bound. Even under that bound, the strategy did not cross into positive expectancy.

## Model and data limitations

This is a fixed-rule OHLCV research adaptation, not a fully validated order-flow liquidity engine:

- EQH/EQL are approximated by proximity to rolling highs/lows; they are not yet clustered confirmed swing pivots with touch-count, freshness and sweep-state tracking.
- Internal/external liquidity uses rolling 20/120-bar extremes, not a full confirmed market-structure graph.
- Sweep and failed-breakout events are candle-based proxies; displacement, acceptance/rejection duration, inducement and tick-level sequencing are not modelled.
- The regime classifier uses ATR ratio and ADX. It does not yet include a richer 24/7 crypto regime/session model.
- The current feature set does not consume open interest, liquidation data, order-book depth or a full taker-buy/sell imbalance stream.
- OHLCV execution cannot reconstruct queue position, market impact, latency, partial fills or liquidation price paths.

These gaps mean the negative result rejects this implementation and parameter family, not every possible liquidity strategy on BTC or every crypto market.

## Final assessment

**BTCUSDT does not pass this NEXUS strategy test.** The original XAUUSD M1 liquidity/regime rules did not transfer to BTC on M1 or M5.

- M1 is especially unsuitable for this version because the ATR stop is narrower than the round-trip cost burden.
- M5 improves the cost-to-risk ratio but the underlying gross edge remains negative.
- A training-only parameter search did not produce a positive holdout result.
- No strategy meets even a basic PF > 1.0 / positive expectancy requirement; none is remotely close to the proposed PF > 1.2 acceptance threshold.

**Action:** keep the BTC branch research-only and set the decision engine to NO TRADE for this strategy family. Do not connect it to live execution. A next research iteration should not merely widen stops; it should redesign the signal hypothesis and execution model around crypto-specific order flow, volume/taker imbalance, funding/OI context, and session-independent 24/7 regimes, then retest with a fresh untouched holdout.

## Reproducible artifacts

- Engine: `experiments/btcusdt_m1_futures_backtest.py`
- M1 report: `data/btcusdt_um_1m_5y/report.json`
- M1 trades: `data/btcusdt_um_1m_5y/trades.parquet`
- M1 strategy summary: `data/btcusdt_um_1m_5y/summary.csv`
- M1 holdout: `data/btcusdt_um_1m_5y/holdout_2025_2026.csv`
- M1 yearly and regime breakdowns: `yearly.csv`, `regimes.csv`
- M5 summary and holdout: `m5_summary.csv`, `m5_holdout.csv`
- M5 training grid and selected holdout: `m5_ensemble_train_grid.json`, `m5_ensemble_selected_holdout.json`
- M5 optimistic cost sensitivity: `m5_ensemble_cost_sensitivity.json`
