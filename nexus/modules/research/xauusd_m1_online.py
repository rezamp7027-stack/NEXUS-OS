"""Causal online-learning engine for XAUUSD M1 bid/ask candles.

Research-only. Learns from each completed candle after its forward bracket outcome
has matured. Every prediction is prequential: model updates use only labels whose
full outcome window has already closed. No orders are sent.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass
from math import exp
from typing import Any

import numpy as np
import pandas as pd


@dataclass(frozen=True)
class OnlineConfig:
    horizon_bars: int = 10
    warmup_bars: int = 300
    min_training_samples: int = 500
    learning_rate: float = 0.015
    l2: float = 0.0005
    stop_atr: float = 1.2
    reward_risk: float = 1.5
    probability_threshold: float = 0.58
    side_probability_margin: float = 0.04
    slippage_per_side: float = 0.02
    max_spread: float = 0.80
    max_risk_atr: float = 3.0
    max_gap_minutes: int = 15


FEATURE_NAMES = (
    "ret_1", "ret_2", "ret_3", "ret_5", "ret_10", "ret_20",
    "ema_8_gap", "ema_21_gap", "ema_55_gap", "rsi_7", "rsi_14",
    "atr_pct", "range_atr", "body_ratio", "upper_wick_ratio",
    "lower_wick_ratio", "close_location", "volatility_10",
    "volatility_30", "spread_atr", "spread_pct", "hour_sin",
    "hour_cos", "weekday_sin", "weekday_cos", "ema_100_gap",
    "ema_200_gap", "ema_200_slope", "adx_14", "bb_zscore",
    "bb_width", "atr_ratio_14_100", "donchian_high_gap",
    "donchian_low_gap", "m5_trend_gap", "m15_trend_gap",
    "h1_trend_gap",
)


def validate_bid_ask(frame: pd.DataFrame) -> pd.DataFrame:
    required = [
        f"{field}_{side}"
        for side in ("bid", "ask")
        for field in ("open", "high", "low", "close")
    ]
    if not isinstance(frame.index, pd.DatetimeIndex) or frame.index.tz is None:
        raise ValueError("M1 index must be timezone-aware")
    missing = sorted(set(required) - set(frame.columns))
    if missing:
        raise ValueError(f"Missing bid/ask columns: {missing}")
    out = frame[required].copy().sort_index()
    out.index = out.index.tz_convert("UTC")
    if out.index.has_duplicates or not out.index.is_monotonic_increasing:
        raise ValueError("M1 timestamps must be unique and increasing")
    if out.isna().any().any() or not np.isfinite(out.to_numpy()).all():
        raise ValueError("M1 contains missing or non-finite prices")
    for side in ("bid", "ask"):
        o, h, lo, c = (out[f"{x}_{side}"] for x in ("open", "high", "low", "close"))
        if ((h < pd.concat([o, c, lo], axis=1).max(axis=1)) |
            (lo > pd.concat([o, c, h], axis=1).min(axis=1))).any():
            raise ValueError(f"Invalid {side} OHLC")
        if (out[[f"{x}_{side}" for x in ("open", "high", "low", "close")]] <= 0).any().any():
            raise ValueError("Prices must be positive")
    for field in ("open", "high", "low", "close"):
        if (out[f"{field}_ask"] < out[f"{field}_bid"]).any():
            raise ValueError("Ask must be greater than or equal to bid")
    return out


def _rsi(close: pd.Series, period: int) -> pd.Series:
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / period, adjust=False, min_periods=period).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / period, adjust=False, min_periods=period).mean()
    rs = gain / loss.replace(0, np.nan)
    return (100 - 100 / (1 + rs)).fillna(50)


def build_features(bars: pd.DataFrame) -> tuple[pd.DataFrame, pd.Series]:
    """Build features using only current and past completed bars."""
    x = validate_bid_ask(bars)
    mid = (x.close_bid + x.close_ask) / 2
    high = (x.high_bid + x.high_ask) / 2
    low = (x.low_bid + x.low_ask) / 2
    opn = (x.open_bid + x.open_ask) / 2
    tr = pd.concat(
        [high - low, (high - mid.shift()).abs(), (low - mid.shift()).abs()], axis=1
    ).max(axis=1)
    atr = tr.ewm(alpha=1 / 14, adjust=False, min_periods=30).mean()
    f = pd.DataFrame(index=x.index)
    for n in (1, 2, 3, 5, 10, 20):
        f[f"ret_{n}"] = mid.pct_change(n) * 100
    for n in (8, 21, 55, 100, 200):
        ema = mid.ewm(span=n, adjust=False, min_periods=n).mean()
        f[f"ema_{n}_gap"] = (mid - ema) / atr
    ema_200 = mid.ewm(span=200, adjust=False, min_periods=200).mean()
    f["ema_200_slope"] = (ema_200 - ema_200.shift(20)) / atr
    f["rsi_7"] = (_rsi(mid, 7) - 50) / 50
    f["rsi_14"] = (_rsi(mid, 14) - 50) / 50
    f["atr_pct"] = atr / mid * 100
    candle_range = (high - low).replace(0, np.nan)
    f["range_atr"] = (high - low) / atr
    f["body_ratio"] = (mid - opn) / candle_range
    f["upper_wick_ratio"] = (high - pd.concat([mid, opn], axis=1).max(axis=1)) / candle_range
    f["lower_wick_ratio"] = (pd.concat([mid, opn], axis=1).min(axis=1) - low) / candle_range
    f["close_location"] = (mid - low) / candle_range
    logret = np.log(mid).diff()
    f["volatility_10"] = logret.rolling(10, min_periods=10).std() * 100
    f["volatility_30"] = logret.rolling(30, min_periods=30).std() * 100
    atr_slow = tr.ewm(alpha=1 / 100, adjust=False, min_periods=100).mean()
    f["atr_ratio_14_100"] = atr / atr_slow
    bb_mean = mid.rolling(20, min_periods=20).mean()
    bb_std = mid.rolling(20, min_periods=20).std()
    f["bb_zscore"] = (mid - bb_mean) / bb_std.replace(0, np.nan)
    f["bb_width"] = 4 * bb_std / atr
    donchian_high = high.rolling(20, min_periods=20).max()
    donchian_low = low.rolling(20, min_periods=20).min()
    f["donchian_high_gap"] = (donchian_high - mid) / atr
    f["donchian_low_gap"] = (mid - donchian_low) / atr
    up_move = high.diff()
    down_move = -low.diff()
    plus_dm = up_move.where((up_move > down_move) & (up_move > 0), 0.0)
    minus_dm = down_move.where((down_move > up_move) & (down_move > 0), 0.0)
    plus_di = 100 * plus_dm.ewm(alpha=1 / 14, adjust=False).mean() / atr
    minus_di = 100 * minus_dm.ewm(alpha=1 / 14, adjust=False).mean() / atr
    dx = 100 * (plus_di - minus_di).abs() / (plus_di + minus_di).replace(0, np.nan)
    f["adx_14"] = dx.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean() / 100
    for minutes, name in ((5, "m5"), (15, "m15"), (60, "h1")):
        closed_tf = mid.resample(
            f"{minutes}min", label="right", closed="left"
        ).last()
        fast_tf = closed_tf.ewm(span=3, adjust=False, min_periods=3).mean()
        slow_tf = closed_tf.ewm(span=8, adjust=False, min_periods=8).mean()
        trend_tf = (fast_tf - slow_tf).reindex(x.index, method="ffill")
        f[f"{name}_trend_gap"] = trend_tf / atr
    spread = x.close_ask - x.close_bid
    f["spread_atr"] = spread / atr
    f["spread_pct"] = spread / mid * 100
    minute_of_day = x.index.hour * 60 + x.index.minute
    f["hour_sin"] = np.sin(2 * np.pi * minute_of_day / 1440)
    f["hour_cos"] = np.cos(2 * np.pi * minute_of_day / 1440)
    f["weekday_sin"] = np.sin(2 * np.pi * x.index.dayofweek / 7)
    f["weekday_cos"] = np.cos(2 * np.pi * x.index.dayofweek / 7)
    f = f.replace([np.inf, -np.inf], np.nan)
    f = f.clip(lower=-20, upper=20)
    f["atr"] = atr
    f["spread"] = spread
    return f, atr


class OnlineLogistic:
    """Small dependency-free SGD logistic model with bounded gradients."""

    def __init__(self, n_features: int, learning_rate: float, l2: float):
        self.weights = np.zeros(n_features, dtype=float)
        self.bias = 0.0
        self.learning_rate = learning_rate
        self.l2 = l2
        self.samples = 0

    def predict_proba(self, x: np.ndarray) -> float:
        z = float(np.dot(self.weights, x) + self.bias)
        z = float(np.clip(z, -30, 30))
        return 1.0 / (1.0 + exp(-z))

    def partial_fit(self, x: np.ndarray, y: int) -> None:
        p = self.predict_proba(x)
        error = p - float(y)
        rate = self.learning_rate / (1.0 + self.samples / 25000.0) ** 0.25
        grad = np.clip(error * x + self.l2 * self.weights, -5, 5)
        self.weights -= rate * grad
        self.bias -= rate * float(np.clip(error, -1, 1))
        self.samples += 1

    def state_dict(self) -> dict[str, Any]:
        return {
            "weights": self.weights.tolist(), "bias": self.bias,
            "learning_rate": self.learning_rate, "l2": self.l2,
            "samples": self.samples,
        }

    @classmethod
    def from_state_dict(cls, state: dict[str, Any]) -> OnlineLogistic:
        model = cls(len(state["weights"]), float(state["learning_rate"]), float(state["l2"]))
        model.weights = np.asarray(state["weights"], dtype=float)
        model.bias = float(state["bias"])
        model.samples = int(state["samples"])
        return model


def _bracket_outcome(
    arrays: dict[str, np.ndarray],
    timestamps_ns: np.ndarray,
    atr_value: float,
    signal_i: int,
    side: str,
    cfg: OnlineConfig,
) -> dict[str, Any] | None:
    """Resolve a hypothetical bracket using only the next H complete candles."""
    entry_i = signal_i + 1
    end_i = signal_i + cfg.horizon_bars
    if end_i >= len(arrays["open_bid"]) or not np.isfinite(atr_value) or atr_value <= 0:
        return None
    if end_i - entry_i + 1 != cfg.horizon_bars:
        return None
    max_gap_ns = cfg.max_gap_minutes * 60 * 1_000_000_000
    if np.diff(timestamps_ns[entry_i : end_i + 1]).max(initial=0) > max_gap_ns:
        return None
    entry_spread = arrays["open_ask"][entry_i] - arrays["open_bid"][entry_i]
    if not np.isfinite(entry_spread) or entry_spread > cfg.max_spread:
        return None
    if side == "long":
        entry = float(arrays["open_ask"][entry_i] + cfg.slippage_per_side)
        stop = entry - cfg.stop_atr * atr_value
        risk = entry - stop
        target = entry + cfg.reward_risk * risk
    else:
        entry = float(arrays["open_bid"][entry_i] - cfg.slippage_per_side)
        stop = entry + cfg.stop_atr * atr_value
        risk = stop - entry
        target = entry - cfg.reward_risk * risk
    if risk <= 0 or risk > cfg.max_risk_atr * atr_value:
        return None
    exit_price, reason, exit_i = None, "time_exit", end_i
    for j in range(entry_i, end_i + 1):
        if side == "long":
            stop_hit = arrays["low_bid"][j] <= stop
            target_hit = arrays["high_bid"][j] >= target
            if stop_hit:
                exit_i = j
                exit_price = min(stop, arrays["open_bid"][j]) - cfg.slippage_per_side
                reason = "stop"
                break
            if target_hit:
                exit_i = j
                exit_price = max(target, arrays["open_bid"][j]) - cfg.slippage_per_side
                reason = "target"
                break
        else:
            stop_hit = arrays["high_ask"][j] >= stop
            target_hit = arrays["low_ask"][j] <= target
            if stop_hit:
                exit_i = j
                exit_price = max(stop, arrays["open_ask"][j]) + cfg.slippage_per_side
                reason = "stop"
                break
            if target_hit:
                exit_i = j
                exit_price = min(target, arrays["open_ask"][j]) + cfg.slippage_per_side
                reason = "target"
                break
    if exit_price is None:
        exit_price = (
            float(arrays["close_bid"][end_i] - cfg.slippage_per_side)
            if side == "long"
            else float(arrays["close_ask"][end_i] + cfg.slippage_per_side)
        )
    result_r = (
        (exit_price - entry) / risk
        if side == "long"
        else (entry - exit_price) / risk
    )
    return {
        "side": side, "entry_i": entry_i, "exit_i": exit_i,
        "entry": entry, "stop": stop, "target": target,
        "exit": exit_price, "result_r": float(result_r),
        "exit_reason": reason, "label": int(result_r > 0),
    }


def calculate_metrics(trades: pd.DataFrame) -> dict[str, Any]:
    if trades.empty:
        return {"trades": 0, "win_rate_pct": None, "profit_factor": None,
                "expectancy_r": None, "net_r": 0.0, "max_drawdown_r": 0.0}
    t = trades.sort_values("exit_time")
    r = t.result_r.astype(float)
    wins, losses = r[r > 0], r[r < 0]
    equity = r.cumsum()
    drawdown = equity - equity.cummax().clip(lower=0)
    return {
        "trades": int(len(t)),
        "win_rate_pct": round(float((r > 0).mean() * 100), 3),
        "profit_factor": round(float(wins.sum() / abs(losses.sum())), 4) if len(losses) else None,
        "expectancy_r": round(float(r.mean()), 5),
        "net_r": round(float(r.sum()), 4),
        "max_drawdown_r": round(float(drawdown.min()), 4),
        "avg_win_r": round(float(wins.mean()), 4) if len(wins) else None,
        "avg_loss_r": round(float(losses.mean()), 4) if len(losses) else None,
    }


def run_online_backtest(
    bid_ask_bars: pd.DataFrame, config: OnlineConfig | None = None
) -> tuple[pd.DataFrame, pd.DataFrame, dict[str, Any]]:
    """Prequential M1 simulation; model learns from every matured candle outcome."""
    cfg = config or OnlineConfig()
    x = validate_bid_ask(bid_ask_bars)
    features, atr = build_features(x)
    matrix = features[list(FEATURE_NAMES)].to_numpy(dtype=float)
    atr_array = atr.to_numpy(dtype=float)
    spread_array = features["spread"].to_numpy(dtype=float)
    arrays = {column: x[column].to_numpy(dtype=float) for column in x.columns}
    timestamps_ns = x.index.asi8
    long_model = OnlineLogistic(len(FEATURE_NAMES), cfg.learning_rate, cfg.l2)
    short_model = OnlineLogistic(len(FEATURE_NAMES), cfg.learning_rate, cfg.l2)
    predictions: list[dict[str, Any]] = []
    trades: list[dict[str, Any]] = []
    training_log: list[dict[str, Any]] = []
    no_trade_count = 0
    blocked_by_open_position = 0
    blocked_by_entry_spread = 0
    active_until = -1
    warmup = max(cfg.warmup_bars, 100)
    last_trainable_sample = None
    for i in range(warmup, len(x)):
        # Train on the sample whose full forward outcome just became observable.
        mature_i = i - cfg.horizon_bars
        if mature_i >= warmup and np.isfinite(matrix[mature_i]).all():
            mature_atr = float(atr_array[mature_i])
            for side, model in (("long", long_model), ("short", short_model)):
                outcome = _bracket_outcome(arrays, timestamps_ns, mature_atr, mature_i, side, cfg)
                if outcome is not None:
                    model.partial_fit(matrix[mature_i], outcome["label"])
                    last_trainable_sample = mature_i
                    if model.samples % 1000 == 0:
                        training_log.append({
                            "trained_at": x.index[i], "sample_time": x.index[mature_i],
                            "side": side, "label": outcome["label"],
                            "result_r": outcome["result_r"], "samples": model.samples,
                        })
        # The final H bars can update the learner, but cannot create a trade whose
        # complete forward execution window is absent from the historical dataset.
        if i >= len(x) - cfg.horizon_bars - 1:
            continue
        if not np.isfinite(matrix[i]).all() or not np.isfinite(atr_array[i]):
            continue
        if (spread_array[i] > cfg.max_spread or
            atr_array[i] <= 0 or
            long_model.samples < cfg.min_training_samples or
            short_model.samples < cfg.min_training_samples):
            continue
        p_long = long_model.predict_proba(matrix[i])
        p_short = short_model.predict_proba(matrix[i])
        side = None
        best_p = max(p_long, p_short)
        if (
            best_p >= cfg.probability_threshold
            and abs(p_long - p_short) >= cfg.side_probability_margin
        ):
            side = "long" if p_long > p_short else "short"
        if side is None:
            no_trade_count += 1
            continue
        entry_i = i + 1
        atr_now = float(atr_array[i])
        if side == "long":
            planned_entry = float(arrays["open_ask"][entry_i] + cfg.slippage_per_side)
            planned_stop = planned_entry - cfg.stop_atr * atr_now
            planned_target = planned_entry + cfg.reward_risk * (planned_entry - planned_stop)
        else:
            planned_entry = float(arrays["open_bid"][entry_i] - cfg.slippage_per_side)
            planned_stop = planned_entry + cfg.stop_atr * atr_now
            planned_target = planned_entry - cfg.reward_risk * (planned_stop - planned_entry)
        entry_spread = float(
            arrays["open_ask"][entry_i] - arrays["open_bid"][entry_i]
        )
        overlap_blocked = i <= active_until
        spread_blocked = entry_spread > cfg.max_spread
        entry_allowed = not overlap_blocked and not spread_blocked
        if overlap_blocked:
            action = "SKIP_OVERLAP"
        elif spread_blocked:
            action = "SKIP_WIDE_SPREAD"
        else:
            action = "OPEN_LONG" if side == "long" else "OPEN_SHORT"
        predictions.append({
            "signal_time": x.index[i], "p_long": p_long, "p_short": p_short,
            "decision": side, "action": action,
            "entry_allowed": entry_allowed, "entry": planned_entry,
            "entry_spread": entry_spread,
            "stop": planned_stop, "target": planned_target,
            "risk_price": abs(planned_entry - planned_stop),
            "expected_probability": max(p_long, p_short),
            "long_samples": long_model.samples, "short_samples": short_model.samples,
        })
        if overlap_blocked:
            blocked_by_open_position += 1
            continue
        if spread_blocked:
            blocked_by_entry_spread += 1
            continue
        outcome = _bracket_outcome(arrays, timestamps_ns, atr_now, i, side, cfg)
        if outcome is None:
            continue
        active_until = outcome["exit_i"]
        trades.append({
            "signal_time": x.index[i], "entry_time": x.index[outcome["entry_i"]],
            "exit_time": x.index[outcome["exit_i"]], "side": side,
            "p_long": p_long, "p_short": p_short,
            "entry": outcome["entry"], "stop": outcome["stop"],
            "target": outcome["target"], "exit": outcome["exit"],
            "result_r": outcome["result_r"], "exit_reason": outcome["exit_reason"],
            "model_samples": long_model.samples + short_model.samples,
        })
    trade_frame = pd.DataFrame(trades)
    prediction_frame = pd.DataFrame(predictions)
    metrics = {
        "config": asdict(cfg),
        "data": {
            "bars": int(len(x)), "from_utc": str(x.index.min()),
            "to_utc": str(x.index.max()), "quote_basis": "Dukascopy bid and ask OHLC",
        },
        "training_samples": {
            "long": long_model.samples, "short": short_model.samples,
            "total": long_model.samples + short_model.samples,
        },
        "signal_candidates": int(len(prediction_frame)),
        "no_trade_candles": int(no_trade_count),
        "blocked_by_open_position": int(blocked_by_open_position),
        "blocked_by_entry_spread": int(blocked_by_entry_spread),
        "evaluated_candles": int(no_trade_count + len(prediction_frame)),
        "no_trade_rate_pct": (
            round(float(no_trade_count / max(1, no_trade_count + len(prediction_frame)) * 100), 2)
        ),
        "performance": calculate_metrics(trade_frame),
    }
    model_state = {
        "model_version": "xauusd_m1_online_v1",
        "feature_names": list(FEATURE_NAMES),
        "config": asdict(cfg),
        "last_trained_sample_time": (
            str(x.index[last_trainable_sample]) if last_trainable_sample is not None else None
        ),
        "last_seen_candle_time": str(x.index[-1]),
        "long_model": long_model.state_dict(),
        "short_model": short_model.state_dict(),
    }
    return trade_frame, prediction_frame, {
        "metrics": metrics, "training_log": pd.DataFrame(training_log),
        "model_state": model_state,
    }
