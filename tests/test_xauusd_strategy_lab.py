import numpy as np
import pandas as pd

from nexus.modules.research.xauusd_strategy_lab import (
    LabConfig,
    calculate_metrics,
    run_strategy_benchmark,
    select_past_only,
)


def test_metrics_empty_and_nonempty():
    assert calculate_metrics(pd.DataFrame())["trades"] == 0
    frame = pd.DataFrame(
        {
            "result_r": [2.0, -1.0],
            "exit_time": pd.to_datetime(["2025-01-02", "2025-01-03"], utc=True),
        }
    )
    assert calculate_metrics(frame)["expectancy_r"] == 0.5
    assert calculate_metrics(frame)["profit_factor"] == 2.0


def test_benchmark_generates_only_known_strategies():
    idx = pd.date_range("2021-01-01", periods=4000, freq="5min", tz="UTC")
    rng = np.random.default_rng(42)
    close = 1900 + np.cumsum(rng.normal(0, 0.8, len(idx)))
    open_ = np.r_[close[0], close[:-1]]
    high = np.maximum(open_, close) + rng.uniform(0.05, 0.8, len(idx))
    low = np.minimum(open_, close) - rng.uniform(0.05, 0.8, len(idx))
    frame = pd.DataFrame(
        {"open": open_, "high": high, "low": low, "close": close}, index=idx
    )
    _, trades, summary = run_strategy_benchmark(frame, LabConfig())
    assert set(summary.strategy) == {
        "trend_pullback",
        "donchian_breakout",
        "bb_mean_reversion",
        "intraday_channel",
        "momentum_expansion",
    }
    assert set(trades.strategy.unique()).issubset(set(summary.strategy))


def test_selector_never_selects_without_minimum_history():
    rows = []
    for i in range(5):
        rows.append(
            {
                "strategy": "a",
                "side": "long",
                "regime": "trend_up",
                "entry_time": pd.Timestamp("2025-01-01", tz="UTC")
                + pd.Timedelta(days=i),
                "exit_time": pd.Timestamp("2025-01-01", tz="UTC")
                + pd.Timedelta(days=i, hours=1),
                "result_r": 1.0,
            }
        )
    selected, audit = select_past_only(
        pd.DataFrame(rows), LabConfig(selector_min_trades=12)
    )
    assert selected.empty
    assert audit.empty
