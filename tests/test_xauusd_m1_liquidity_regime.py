import numpy as np
import pandas as pd

from nexus.modules.research.xauusd_m1_liquidity_regime import (
    LiquidityConfig, STRATEGIES, build_liquidity_features,
    backtest_liquidity_strategy,
)


def sample_bars(n=1800):
    idx = pd.date_range("2025-01-01", periods=n, freq="min", tz="UTC")
    rng = np.random.default_rng(7)
    close = 2600 + np.cumsum(rng.normal(0, 0.18, n))
    op = np.r_[close[0], close[:-1]]
    high = np.maximum(op, close) + rng.uniform(0.02, 0.12, n)
    low = np.minimum(op, close) - rng.uniform(0.02, 0.12, n)
    spread = 0.12
    data = {}
    for side, shift in (("bid", -spread/2), ("ask", spread/2)):
        for name, arr in (("open",op),("high",high),("low",low),("close",close)):
            data[f"{name}_{side}"] = arr + shift
    return pd.DataFrame(data,index=idx)


def test_features_are_causal_and_have_expected_columns():
    bars = sample_bars()
    cfg = LiquidityConfig()
    full = build_liquidity_features(bars,cfg)
    cut = build_liquidity_features(bars.iloc[:1200],cfg)
    cols = ["int_high","ext_low","eqh","eql","int_sweep_high","int_sweep_low",
            "m5_bias","m15_bias","h1_bias","regime","sig_ensemble"]
    assert set(cols).issubset(full.columns)
    pd.testing.assert_series_equal(full.loc[cut.index,"int_high"],cut["int_high"])
    pd.testing.assert_series_equal(full.loc[cut.index,"m5_bias"],cut["m5_bias"])


def test_all_strategies_run_and_costs_are_nonnegative():
    bars = sample_bars()
    cfg = LiquidityConfig(max_spread=0.8)
    features = build_liquidity_features(bars,cfg)
    for strategy in STRATEGIES:
        trades = backtest_liquidity_strategy(bars,features,strategy,cfg)
        assert isinstance(trades,pd.DataFrame)
        if not trades.empty:
            assert set(trades.side).issubset({"long","short"})
            assert (trades.spread >= 0).all()
            assert np.isfinite(trades.result_r).all()
            assert (trades.entry_time > trades.signal_time).all()
