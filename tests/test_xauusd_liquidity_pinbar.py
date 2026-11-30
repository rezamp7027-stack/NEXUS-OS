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
    bullish_hammer = pd.Series({"open": 2300.0, "high": 2302.0, "low": 2296.0, "close": 2301.5})
    bearish_inverted = pd.Series({"open": 2302.0, "high": 2308.0, "low": 2300.0, "close": 2300.5})
    assert _is_rejection_candle(bullish_hammer, "long", cfg)
    assert _is_rejection_candle(bearish_inverted, "short", cfg)


def test_metrics_empty_are_explicit():
    result = calculate_metrics(pd.DataFrame())
    assert result["trade_legs"] == 0
    assert result["win_rate_pct"] is None


def test_rejects_naive_timestamps():
    idx = pd.date_range("2026-01-01", periods=30, freq="5min")
    frame = pd.DataFrame({"open": 1.0, "high": 1.1, "low": 0.9, "close": 1.0}, index=idx)
    with pytest.raises(ValueError, match="timezone-aware UTC"):
        run_backtest(frame, frame, frame)


def test_backtest_requires_aligned_bid_ask():
    idx = pd.date_range("2026-01-01", periods=40, freq="5min", tz="UTC")
    bid = pd.DataFrame({"open": 2300.0, "high": 2301.0, "low": 2299.0, "close": 2300.0}, index=idx)
    ask = bid.copy()
    ask.index = ask.index + pd.Timedelta(minutes=1)
    h1_idx = pd.date_range("2025-12-29", periods=40, freq="1h", tz="UTC")
    h1 = pd.DataFrame({"open": 2300.0, "high": 2301.0, "low": 2299.0, "close": 2300.0}, index=h1_idx)
    with pytest.raises(ValueError, match="timestamps must align"):
        run_backtest(bid, ask, h1)
