import numpy as np
import pandas as pd
import pytest

from nexus.modules.research.xauusd_m1_online import (
    OnlineConfig,
    _bracket_outcome,
    build_features,
    run_online_backtest,
    validate_bid_ask,
)


def sample_bars(n=1200):
    rng = np.random.default_rng(42)
    index = pd.date_range("2024-01-02", periods=n, freq="min", tz="UTC")
    close = 2050 + np.cumsum(rng.normal(0.002, 0.22, n))
    open_ = np.r_[close[0], close[:-1]]
    high = np.maximum(open_, close) + rng.uniform(0.01, 0.16, n)
    low = np.minimum(open_, close) - rng.uniform(0.01, 0.16, n)
    frame = pd.DataFrame(index=index)
    for name, values in {
        "open": open_, "high": high, "low": low, "close": close
    }.items():
        frame[f"{name}_bid"] = values
        frame[f"{name}_ask"] = values + 0.04
    frame["open_ask"] = frame["open_bid"] + 0.04
    frame["high_ask"] = frame["high_bid"] + 0.04
    frame["low_ask"] = frame["low_bid"] + 0.04
    frame["close_ask"] = frame["close_bid"] + 0.04
    return frame


def test_bid_ask_validation_and_feature_causality():
    bars = sample_bars()
    checked = validate_bid_ask(bars)
    features, _ = build_features(checked)
    cutoff = 700
    altered = bars.copy()
    altered.iloc[cutoff + 1:, :] += 100
    altered_features, _ = build_features(altered)
    pd.testing.assert_frame_equal(
        features.iloc[:cutoff + 1],
        altered_features.iloc[:cutoff + 1],
        check_exact=False,
        atol=1e-10,
    )


def test_rejects_crossed_market():
    bars = sample_bars()
    for field in ("open", "high", "low", "close"):
        bars.loc[bars.index[10], f"{field}_ask"] = (
            bars.loc[bars.index[10], f"{field}_bid"] - 0.1
        )
    with pytest.raises(ValueError, match="Ask"):
        validate_bid_ask(bars)


def test_online_backtest_trains_on_matured_candles():
    bars = sample_bars()
    config = OnlineConfig(
        horizon_bars=5,
        warmup_bars=80,
        min_training_samples=25,
        probability_threshold=0.50,
        side_probability_margin=0.0,
        slippage_per_side=0.001,
        max_spread=0.5,
    )
    trades, predictions, audit = run_online_backtest(bars, config)
    metrics = audit["metrics"]
    assert metrics["training_samples"]["long"] > 25
    assert metrics["training_samples"]["short"] > 25
    assert not predictions.empty
    assert {"p_long", "p_short", "decision"}.issubset(predictions.columns)
    if not trades.empty:
        assert (pd.to_datetime(trades.entry_time) > pd.to_datetime(trades.signal_time)).all()
        assert trades.result_r.notna().all()
        ordered = trades.sort_values("signal_time")
        assert (ordered.entry_time.iloc[1:].reset_index(drop=True) >=
                ordered.exit_time.iloc[:-1].reset_index(drop=True)).all()



def test_rejects_wide_spread_at_next_open():
    bars = sample_bars(n=100)
    entry_i = 11
    bars.loc[bars.index[entry_i], "open_ask"] = (
        bars.loc[bars.index[entry_i], "open_bid"] + 1.25
    )
    arrays = {column: bars[column].to_numpy(dtype=float) for column in bars.columns}
    config = OnlineConfig(horizon_bars=5, max_spread=0.8)
    result = _bracket_outcome(
        arrays, bars.index.asi8, 0.5, 10, "long", config
    )
    assert result is None
