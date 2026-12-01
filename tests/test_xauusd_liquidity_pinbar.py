from __future__ import annotations

import pandas as pd
import pytest

from nexus.modules.research.xauusd_liquidity_pinbar import (
    StrategyConfig,
    _is_rejection_candle,
    calculate_metrics,
    run_backtest,
)


def test_rejection_candle_accepts_hammer_shape_and_direction():
    cfg = StrategyConfig()
    bullish_hammer = pd.Series(
        {"open": 2300.0, "high": 2302.0, "low": 2296.0, "close": 2301.5}
    )
    bearish_inverted = pd.Series(
        {"open": 2302.0, "high": 2308.0, "low": 2300.0, "close": 2300.5}
    )
    assert _is_rejection_candle(bullish_hammer, "long", cfg)
    assert _is_rejection_candle(bearish_inverted, "short", cfg)


def test_metrics_empty_are_explicit():
    result = calculate_metrics(pd.DataFrame())
    assert result["trade_legs"] == 0
    assert result["win_rate_pct"] is None


def test_rejects_naive_timestamps():
    idx = pd.date_range("2026-01-01", periods=30, freq="5min")
    frame = pd.DataFrame(
        {"open": 1.0, "high": 1.1, "low": 0.9, "close": 1.0}, index=idx
    )
    with pytest.raises(ValueError, match="timezone-aware UTC"):
        run_backtest(frame, frame, frame)


def test_backtest_requires_aligned_bid_ask():
    idx = pd.date_range("2026-01-01", periods=40, freq="5min", tz="UTC")
    bid = pd.DataFrame(
        {"open": 2300.0, "high": 2301.0, "low": 2299.0, "close": 2300.0}, index=idx
    )
    ask = bid.copy()
    ask.index = ask.index + pd.Timedelta(minutes=1)
    h1_idx = pd.date_range("2025-12-29", periods=40, freq="1h", tz="UTC")
    h1 = pd.DataFrame(
        {"open": 2300.0, "high": 2301.0, "low": 2299.0, "close": 2300.0},
        index=h1_idx,
    )
    with pytest.raises(ValueError, match="timestamps must align"):
        run_backtest(bid, ask, h1)


def test_synthetic_sweep_confirmation_and_target_execution():
    cfg = StrategyConfig(
        swing_left=3,
        swing_right=3,
        level_tolerance_atr=0.12,
        confirmation_bars=2,
        pinbar_max_wait_m5=3,
        entry_buffer_price=0.02,
        stop_buffer_price=0.05,
        min_stop_distance_price=0.10,
        max_stop_distance_price=15.0,
        legs=3,
        max_entry_wait_m5=6,
        slippage_price=0.02,
    )
    h1_idx = pd.date_range("2026-01-01", periods=40, freq="1h", tz="UTC")
    h1 = pd.DataFrame(
        {"open": 2300.0, "high": 2305.0, "low": 2295.0, "close": 2300.0},
        index=h1_idx,
    )
    h1.loc[h1_idx[10], "high"] = 2320.0  # confirmed buy-side liquidity target
    h1.loc[h1_idx[20], "low"] = 2280.0  # confirmed sell-side liquidity pool

    m5_idx = pd.date_range("2026-01-01", periods=40 * 12, freq="5min", tz="UTC")
    bid = pd.DataFrame(
        {"open": 2300.0, "high": 2302.0, "low": 2298.0, "close": 2300.0},
        index=m5_idx,
    )
    # At 24:00, sweep below the confirmed H1 low and close back above it.
    bid.loc[m5_idx[288], ["open", "high", "low", "close"]] = [
        2290.0,
        2293.0,
        2278.0,
        2292.0,
    ]
    # One bullish hammer confirmation candle, one bar after the initial pin bar.
    bid.loc[m5_idx[289], ["open", "high", "low", "close"]] = [
        2292.0,
        2294.0,
        2288.0,
        2293.0,
    ]
    # Entry and first liquidity target are both reached after confirmation.
    bid.loc[m5_idx[290], ["open", "high", "low", "close"]] = [
        2290.0,
        2321.0,
        2289.0,
        2300.0,
    ]
    ask = bid.copy()
    for col in ["open", "high", "low", "close"]:
        ask[col] = ask[col] + 0.30

    trades, metrics = run_backtest(bid, ask, h1, cfg)
    assert metrics["trade_legs"] == 1
    assert trades.iloc[0]["exit_reason"] == "target"
    assert trades.iloc[0]["result_r"] > 0


def test_drawdown_uses_chronological_exit_order():
    times = pd.date_range("2026-01-01", periods=3, freq="1h", tz="UTC")
    frame = pd.DataFrame(
        {
            "setup_id": [1, 2, 3],
            "result_r": [2.0, -1.0, -3.0],
            "exit_time": [times[1], times[0], times[2]],
            "exit_reason": ["target", "stop", "stop"],
        }
    )
    result = calculate_metrics(frame)
    assert result["max_drawdown_r"] == -3.0
    assert result["setup_win_rate_pct"] == pytest.approx(33.33, abs=0.01)


def test_h1_high_and_low_levels_are_available_only_after_confirming_candle_closes():
    from nexus.modules.research.xauusd_liquidity_pinbar import _confirmed_h1_levels

    idx = pd.date_range("2026-01-01", periods=5, freq="1h", tz="UTC")
    h1 = pd.DataFrame(
        {
            "open": [5, 6, 7, 6, 5],
            "high": [6, 7, 12, 8, 7],
            "low": [4, 3, 1, 2, 3],
            "close": [5, 6, 7, 6, 5],
        },
        index=idx,
    )
    levels = _confirmed_h1_levels(h1, StrategyConfig(swing_left=1, swing_right=1))
    pivot_levels = [x for x in levels if x["pivot_time"] == idx[2]]
    assert {x["kind"] for x in pivot_levels} == {"high", "low"}
    assert all(x["available_at"] == idx[4] for x in pivot_levels)


def test_backtest_rejects_crossed_bid_ask_quotes():
    idx = pd.date_range("2026-01-01", periods=20, freq="5min", tz="UTC")
    m5 = pd.DataFrame(
        {"open": 10.0, "high": 11.0, "low": 9.0, "close": 10.0}, index=idx
    )
    ask = m5 - 0.1
    h1_idx = pd.date_range("2025-12-30", periods=20, freq="1h", tz="UTC")
    h1 = pd.DataFrame(
        {"open": 10.0, "high": 11.0, "low": 9.0, "close": 10.0}, index=h1_idx
    )
    with pytest.raises(ValueError, match="ASK OHLC"):
        run_backtest(m5, ask, h1)


def test_strategy_config_rejects_more_than_three_legs():
    with pytest.raises(ValueError, match="legs"):
        StrategyConfig(legs=4)
