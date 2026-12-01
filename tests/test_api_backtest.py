from __future__ import annotations

from datetime import UTC, datetime

import pytest
from pydantic import ValidationError

from nexus.api.main import BacktestCreateInput, StrategyLabCreateInput


def _payload() -> dict:
    t0 = datetime(2026, 1, 1, 0, 0, tzinfo=UTC)
    t1 = datetime(2026, 1, 1, 0, 5, tzinfo=UTC)
    t2 = datetime(2026, 1, 1, 0, 10, tzinfo=UTC)
    t3 = datetime(2026, 1, 1, 0, 15, tzinfo=UTC)
    return {
        "run": {
            "strategy_key": "xauusd_liquidity_pinbar_v1",
            "symbol": "XAUUSD",
            "entry_timeframe": "5m",
            "structure_timeframe": "1h",
            "data_source": "broker_csv_upload",
            "quote_basis": "bid_ask",
            "data_from": t0.isoformat(),
            "data_to": t3.isoformat(),
            "parameters": {},
            "metrics": {},
        },
        "trades": [
            {
                "setup_id": 1,
                "side": "long",
                "leg": 1,
                "signal_time": t0.isoformat(),
                "pinbar_time": t0.isoformat(),
                "confirmation_time": t1.isoformat(),
                "entry_time": t2.isoformat(),
                "exit_time": t3.isoformat(),
                "entry_price": 2300.0,
                "stop_price": 2298.0,
                "target_price": 2304.0,
                "exit_price": 2304.0,
                "result_r": 2.0,
                "result_price": 4.0,
                "exit_reason": "target",
                "sweep_level": 2299.0,
            }
        ],
    }


def test_backtest_api_payload_accepts_valid_bid_ask_ledger():
    result = BacktestCreateInput.model_validate(_payload())
    assert result.run.symbol == "XAUUSD"
    assert len(result.trades) == 1
    assert result.trades[0].leg == 1


def test_backtest_api_payload_rejects_naive_timestamps():
    payload = _payload()
    payload["run"]["data_from"] = "2026-01-01T00:00:00"
    with pytest.raises(ValidationError, match="timezone"):
        BacktestCreateInput.model_validate(payload)


def test_backtest_api_payload_rejects_out_of_order_trade_events():
    payload = _payload()
    payload["trades"][0]["entry_time"] = "2025-12-31T23:59:00+00:00"
    with pytest.raises(ValidationError, match="out of sequence"):
        BacktestCreateInput.model_validate(payload)


def test_backtest_api_payload_rejects_non_bid_ask_quote_basis():
    payload = _payload()
    payload["run"]["quote_basis"] = "synthetic_spread"
    with pytest.raises(ValidationError):
        BacktestCreateInput.model_validate(payload)


def _strategy_lab_payload() -> dict:
    t0 = datetime(2021, 1, 1, 0, 0, tzinfo=UTC)
    t1 = datetime(2021, 1, 1, 0, 5, tzinfo=UTC)
    t2 = datetime(2021, 1, 1, 0, 10, tzinfo=UTC)
    return {
        "run": {
            "strategy_key": "xauusd_adaptive_selector",
            "symbol": "XAUUSD",
            "entry_timeframe": "5m",
            "structure_timeframe": "1h",
            "data_source": "verified_public_archive",
            "quote_basis": "synthetic_spread",
            "data_from": t0.isoformat(),
            "data_to": t2.isoformat(),
            "parameters": {"full_spread": 0.30},
            "metrics": {"expectancy_r": -0.02},
        },
        "trades": [
            {
                "strategy_key": "momentum_expansion",
                "side": "long",
                "regime": "trend_up",
                "signal_time": t0.isoformat(),
                "entry_time": t1.isoformat(),
                "exit_time": t2.isoformat(),
                "entry_price": 2300.5,
                "stop_price": 2299.5,
                "target_price": 2302.5,
                "exit_price": 2299.5,
                "result_r": -1.0,
                "exit_reason": "stop",
            }
        ],
    }


def test_strategy_lab_payload_accepts_synthetic_spread_and_generic_trades():
    result = StrategyLabCreateInput.model_validate(_strategy_lab_payload())
    assert result.run.quote_basis == "synthetic_spread"
    assert result.trades[0].strategy_key == "momentum_expansion"


def test_strategy_lab_payload_rejects_naive_trade_timestamps():
    payload = _strategy_lab_payload()
    payload["trades"][0]["entry_time"] = "2021-01-01T00:05:00"
    with pytest.raises(ValidationError, match="timezone"):
        StrategyLabCreateInput.model_validate(payload)


def test_strategy_lab_payload_rejects_trade_before_signal():
    payload = _strategy_lab_payload()
    payload["trades"][0]["entry_time"] = "2020-12-31T23:59:00+00:00"
    with pytest.raises(ValidationError, match="out of sequence"):
        StrategyLabCreateInput.model_validate(payload)
