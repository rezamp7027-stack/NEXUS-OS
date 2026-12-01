"""Research-only XAUUSD M5 liquidity-sweep / pin-bar backtester.

All timestamps must be UTC. Input candles are separate Dukascopy BID and ASK OHLC
frames indexed by candle-open time. No broker execution or live order placement.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Literal

import numpy as np
import pandas as pd

Side = Literal["long", "short"]


@dataclass(frozen=True)
class StrategyConfig:
    swing_left: int = 3
    swing_right: int = 3
    liquidity_lookback_h1: int = 240
    max_level_age_h1: int = 240
    level_tolerance_atr: float = 0.12
    pinbar_max_wait_m5: int = 3
    max_entry_wait_m5: int = 6
    confirmation_bars: int = 2
    wick_body_ratio: float = 2.0
    opposite_wick_body_max: float = 1.25
    max_body_range_ratio: float = 0.35
    stop_buffer_price: float = 0.05
    entry_buffer_price: float = 0.02
    min_stop_distance_price: float = 0.10
    max_stop_distance_price: float = 15.0
    legs: int = 3
    max_holding_bars: int = 288
    # Retained as experiment metadata; execution uses the supplied BID/ASK frames.
    spread_fallback_price: float = 0.30
    slippage_price: float = 0.02

    def __post_init__(self) -> None:
        if self.swing_left < 1 or self.swing_right < 1:
            raise ValueError("swing_left and swing_right must be positive")
        if self.confirmation_bars not in (1, 2):
            raise ValueError("confirmation_bars must be 1 or 2")
        if not 1 <= self.legs <= 3:
            raise ValueError("legs must be between 1 and 3")
        if self.max_entry_wait_m5 < 1 or self.max_holding_bars < 1:
            raise ValueError("entry wait and holding periods must be positive")
        if self.max_level_age_h1 < 1:
            raise ValueError("max_level_age_h1 must be positive")
        if (
            self.min_stop_distance_price <= 0
            or self.max_stop_distance_price < self.min_stop_distance_price
        ):
            raise ValueError("stop-distance limits are invalid")
        if self.level_tolerance_atr <= 0 or self.wick_body_ratio <= 0:
            raise ValueError("ATR tolerance and wick/body ratio must be positive")
        if (
            self.slippage_price < 0
            or self.entry_buffer_price < 0
            or self.stop_buffer_price < 0
        ):
            raise ValueError("buffers and slippage cannot be negative")


@dataclass
class Trade:
    setup_id: int
    side: Side
    leg: int
    signal_time: pd.Timestamp
    entry_time: pd.Timestamp
    exit_time: pd.Timestamp
    entry: float
    stop: float
    target: float
    exit: float
    result_r: float
    result_price: float
    exit_reason: str
    sweep_level: float
    pinbar_time: pd.Timestamp
    confirmation_time: pd.Timestamp


def _validate_ohlc(frame: pd.DataFrame, name: str) -> pd.DataFrame:
    required = ("open", "high", "low", "close")
    missing = set(required) - set(frame.columns)
    if missing:
        raise ValueError(f"{name} missing OHLC columns: {sorted(missing)}")
    if frame.empty:
        raise ValueError(f"{name} contains no candles")
    out = frame.copy()
    if not isinstance(out.index, pd.DatetimeIndex):
        raise TypeError(f"{name} index must be a DatetimeIndex")
    if out.index.tz is None:
        raise ValueError(f"{name} index must be timezone-aware UTC")
    out.index = out.index.tz_convert("UTC")
    out = out.sort_index()
    if out.index.has_duplicates:
        raise ValueError(f"{name} contains duplicate candle timestamps")
    for column in required:
        out[column] = pd.to_numeric(out[column], errors="coerce")
    values = out[list(required)].to_numpy(dtype=float)
    if not np.isfinite(values).all():
        raise ValueError(f"{name} contains missing or non-finite OHLC values")
    if (out["high"] < out.loc[:, ["open", "close", "low"]].max(axis=1)).any():
        raise ValueError(f"{name} has invalid highs")
    if (out["low"] > out.loc[:, ["open", "close", "high"]].min(axis=1)).any():
        raise ValueError(f"{name} has invalid lows")
    if (out[list(required)] <= 0).any().any():
        raise ValueError(f"{name} prices must be positive")
    return out


def _atr(frame: pd.DataFrame, period: int = 14) -> pd.Series:
    previous_close = frame["close"].shift(1)
    true_range = pd.concat(
        [
            frame["high"] - frame["low"],
            (frame["high"] - previous_close).abs(),
            (frame["low"] - previous_close).abs(),
        ],
        axis=1,
    ).max(axis=1)
    return true_range.rolling(period, min_periods=period).mean()


def _is_rejection_candle(row: pd.Series, side: Side, cfg: StrategyConfig) -> bool:
    o, h, low, c = (float(row[k]) for k in ("open", "high", "low", "close"))
    span = h - low
    if span <= 0:
        return False
    body = max(abs(c - o), span * 0.02)
    upper = h - max(o, c)
    lower = min(o, c) - low
    body_ratio = abs(c - o) / span
    if body_ratio > cfg.max_body_range_ratio:
        return False
    if side == "long":
        # Hammer or inverted hammer are both accepted as shapes; bullish close is required.
        shape_ok = (
            lower >= cfg.wick_body_ratio * body or upper >= cfg.wick_body_ratio * body
        )
        return (
            shape_ok
            and c > o
            and upper <= max(cfg.opposite_wick_body_max * body, span * 0.55)
        )
    shape_ok = (
        upper >= cfg.wick_body_ratio * body or lower >= cfg.wick_body_ratio * body
    )
    return (
        shape_ok
        and c < o
        and lower <= max(cfg.opposite_wick_body_max * body, span * 0.55)
    )


def _confirmed_h1_levels(h1: pd.DataFrame, cfg: StrategyConfig) -> list[dict]:
    """Return pivot levels only after right-side confirmation has closed."""
    left, right = cfg.swing_left, cfg.swing_right
    highs = h1["high"].to_numpy(dtype=float)
    lows = h1["low"].to_numpy(dtype=float)
    times = h1.index
    levels: list[dict] = []
    for pivot in range(left, len(h1) - right):
        window_h = highs[pivot - left : pivot + right + 1]
        window_l = lows[pivot - left : pivot + right + 1]
        confirmed_at = pivot + right
        if highs[pivot] >= window_h.max() and (window_h == highs[pivot]).sum() == 1:
            levels.append(
                {
                    "kind": "high",
                    "price": float(highs[pivot]),
                    "pivot_time": times[pivot],
                    "available_at": times[confirmed_at] + pd.Timedelta(hours=1),
                }
            )
        if lows[pivot] <= window_l.min() and (window_l == lows[pivot]).sum() == 1:
            levels.append(
                {
                    "kind": "low",
                    "price": float(lows[pivot]),
                    "pivot_time": times[pivot],
                    "available_at": times[confirmed_at] + pd.Timedelta(hours=1),
                }
            )
    return levels


def _next_targets(
    levels: list[dict],
    side: Side,
    entry: float,
    now: pd.Timestamp,
    max_age: pd.Timedelta,
    legs: int,
) -> list[float]:
    kind = "high" if side == "long" else "low"
    candidates = [
        x
        for x in levels
        if x["kind"] == kind
        and x["available_at"] <= now
        and now - x["pivot_time"] <= max_age
        and (x["price"] > entry if side == "long" else x["price"] < entry)
    ]
    candidates.sort(key=lambda x: x["price"], reverse=(side == "short"))
    # Remove nearby duplicate levels to avoid assigning multiple legs to one pool.
    unique: list[float] = []
    for item in candidates:
        price = float(item["price"])
        if not unique or all(abs(price - p) > 0.10 for p in unique):
            unique.append(price)
        if len(unique) >= legs:
            break
    return unique


def _simulate_leg(
    bid: pd.DataFrame,
    ask: pd.DataFrame,
    side: Side,
    start_i: int,
    entry_trigger: float,
    stop: float,
    target: float,
    cfg: StrategyConfig,
    setup_id: int,
    leg: int,
    signal_time: pd.Timestamp,
    pinbar_time: pd.Timestamp,
    confirmation_time: pd.Timestamp,
    sweep_level: float,
) -> Trade | None:
    for j in range(start_i, min(len(bid), start_i + cfg.max_entry_wait_m5)):
        bt, at = bid.iloc[j], ask.iloc[j]
        time = bid.index[j]
        if side == "long":
            # Buy at ASK; protective stop and target execute on BID.
            if float(at["high"]) >= entry_trigger:
                entry = max(entry_trigger, float(at["open"])) + cfg.slippage_price
                if float(bt["low"]) <= stop:
                    exit_price, reason = (
                        min(stop, float(bt["open"])) - cfg.slippage_price,
                        "stop_same_bar",
                    )
                    exit_time = time
                elif float(bt["high"]) >= target:
                    exit_price, reason = target - cfg.slippage_price, "target"
                    exit_time = time
                else:
                    exit_price = float("nan")
                    reason = ""
                    exit_time = time
                if reason:
                    actual_risk = entry - stop
                    result = (
                        (exit_price - entry) / actual_risk if actual_risk > 0 else 0.0
                    )
                    return Trade(
                        setup_id,
                        side,
                        leg,
                        signal_time,
                        time,
                        exit_time,
                        entry,
                        stop,
                        target,
                        exit_price,
                        result,
                        exit_price - entry,
                        reason,
                        sweep_level,
                        pinbar_time,
                        confirmation_time,
                    )
                for k in range(j + 1, min(len(bid), j + cfg.max_holding_bars)):
                    b, a = bid.iloc[k], ask.iloc[k]
                    if float(b["low"]) <= stop:
                        exit_price, reason = (
                            min(stop, float(b["open"])) - cfg.slippage_price,
                            "stop",
                        )
                    elif float(b["high"]) >= target:
                        exit_price, reason = target - cfg.slippage_price, "target"
                    elif k == min(len(bid) - 1, j + cfg.max_holding_bars - 1):
                        exit_price, reason = (
                            float(b["close"]) - cfg.slippage_price,
                            "time_exit",
                        )
                    else:
                        continue
                    actual_risk = entry - stop
                    result = (
                        (exit_price - entry) / actual_risk if actual_risk > 0 else 0.0
                    )
                    return Trade(
                        setup_id,
                        side,
                        leg,
                        signal_time,
                        time,
                        bid.index[k],
                        entry,
                        stop,
                        target,
                        exit_price,
                        result,
                        exit_price - entry,
                        reason,
                        sweep_level,
                        pinbar_time,
                        confirmation_time,
                    )
                return None
        else:
            # Sell at BID; protective stop and target execute on ASK.
            if float(bt["low"]) <= entry_trigger:
                entry = min(entry_trigger, float(bt["open"])) - cfg.slippage_price
                if float(at["high"]) >= stop:
                    exit_price, reason = (
                        max(stop, float(at["open"])) + cfg.slippage_price,
                        "stop_same_bar",
                    )
                    exit_time = time
                elif float(at["low"]) <= target:
                    exit_price, reason = target + cfg.slippage_price, "target"
                    exit_time = time
                else:
                    reason = ""
                    exit_price = float("nan")
                    exit_time = time
                if reason:
                    actual_risk = stop - entry
                    result = (
                        (entry - exit_price) / actual_risk if actual_risk > 0 else 0.0
                    )
                    return Trade(
                        setup_id,
                        side,
                        leg,
                        signal_time,
                        time,
                        exit_time,
                        entry,
                        stop,
                        target,
                        exit_price,
                        result,
                        entry - exit_price,
                        reason,
                        sweep_level,
                        pinbar_time,
                        confirmation_time,
                    )
                for k in range(j + 1, min(len(bid), j + cfg.max_holding_bars)):
                    b, a = bid.iloc[k], ask.iloc[k]
                    if float(a["high"]) >= stop:
                        exit_price, reason = (
                            max(stop, float(a["open"])) + cfg.slippage_price,
                            "stop",
                        )
                    elif float(a["low"]) <= target:
                        exit_price, reason = target + cfg.slippage_price, "target"
                    elif k == min(len(bid) - 1, j + cfg.max_holding_bars - 1):
                        exit_price, reason = (
                            float(a["close"]) + cfg.slippage_price,
                            "time_exit",
                        )
                    else:
                        continue
                    actual_risk = stop - entry
                    result = (
                        (entry - exit_price) / actual_risk if actual_risk > 0 else 0.0
                    )
                    return Trade(
                        setup_id,
                        side,
                        leg,
                        signal_time,
                        time,
                        bid.index[k],
                        entry,
                        stop,
                        target,
                        exit_price,
                        result,
                        entry - exit_price,
                        reason,
                        sweep_level,
                        pinbar_time,
                        confirmation_time,
                    )
                return None
    return None


def run_backtest(
    bid_m5: pd.DataFrame,
    ask_m5: pd.DataFrame,
    bid_h1: pd.DataFrame,
    config: StrategyConfig | None = None,
) -> tuple[pd.DataFrame, dict]:
    """Run conservative multi-leg backtest; each leg targets the next H1 liquidity pool."""
    cfg = config or StrategyConfig()
    bid = _validate_ohlc(bid_m5, "bid_m5")
    ask = _validate_ohlc(ask_m5, "ask_m5")
    h1 = _validate_ohlc(bid_h1, "bid_h1")
    if not bid.index.equals(ask.index):
        raise ValueError("BID and ASK M5 timestamps must align exactly")
    quote_columns = ["open", "close"]
    if (ask[quote_columns] < bid[quote_columns]).any().any():
        raise ValueError("ASK OHLC cannot be below corresponding BID OHLC")
    if cfg.legs < 1 or cfg.legs > 3:
        raise ValueError("legs must be between 1 and 3")
    levels = sorted(_confirmed_h1_levels(h1, cfg), key=lambda x: x["available_at"])
    atr_h1 = _atr(h1)
    level_start = 0
    level_end = 0
    trades: list[Trade] = []
    setup_id = 0
    last_signal_index = -1
    max_age = pd.Timedelta(hours=cfg.max_level_age_h1)

    for i in range(1, len(bid) - cfg.confirmation_bars - 2):
        if i <= last_signal_index:
            continue
        now = bid.index[i]
        # Only levels confirmed before the current M5 bar began are eligible.
        while level_end < len(levels) and levels[level_end]["available_at"] <= now:
            level_end += 1
        while (
            level_start < level_end
            and now - levels[level_start]["pivot_time"] > max_age
        ):
            level_start += 1
        available = levels[level_start:level_end]
        if not available:
            continue
        current = bid.iloc[i]
        # ATR value from the latest fully closed H1 candle at/before this M5 time.
        h1_pos = h1.index.searchsorted(now - pd.Timedelta(hours=1), side="right") - 1
        if h1_pos < 14:
            continue
        atr_value = float(atr_h1.iloc[h1_pos])
        if pd.isna(atr_value) or atr_value <= 0:
            continue
        tolerance = max(0.01, atr_value * cfg.level_tolerance_atr)
        sweep_candidates: list[tuple[float, Side, float]] = []
        for lvl in available:
            if now - lvl["pivot_time"] > max_age:
                continue
            price = float(lvl["price"])
            if (
                lvl["kind"] == "low"
                and float(current["low"]) < price - tolerance
                and float(current["close"]) > price
            ):
                sweep_candidates.append((price - float(current["low"]), "long", price))
            elif (
                lvl["kind"] == "high"
                and float(current["high"]) > price + tolerance
                and float(current["close"]) < price
            ):
                sweep_candidates.append(
                    (float(current["high"]) - price, "short", price)
                )
        if not sweep_candidates:
            continue

        # Prefer the greatest penetration when one candle sweeps multiple pools.
        _, side, sweep_level = max(sweep_candidates, key=lambda item: item[0])
        pin_i = None
        for p in range(i, min(len(bid), i + cfg.pinbar_max_wait_m5)):
            if _is_rejection_candle(bid.iloc[p], side, cfg):
                pin_i = p
                break
        if pin_i is None:
            continue
        conf_i = None
        for c in range(pin_i + 1, min(len(bid), pin_i + 1 + cfg.confirmation_bars)):
            if _is_rejection_candle(bid.iloc[c], side, cfg):
                conf_i = c
                break
        if conf_i is None:
            continue

        pin = bid.iloc[pin_i]
        entry_trigger = (
            float(pin["close"]) + cfg.entry_buffer_price
            if side == "long"
            else float(pin["close"]) - cfg.entry_buffer_price
        )
        stop = (
            float(pin["low"]) - cfg.stop_buffer_price
            if side == "long"
            else float(pin["high"]) + cfg.stop_buffer_price
        )
        risk = entry_trigger - stop if side == "long" else stop - entry_trigger
        if risk < cfg.min_stop_distance_price or risk > cfg.max_stop_distance_price:
            continue
        confirmation_time = bid.index[conf_i]
        target_levels = [
            x
            for x in levels
            if x["available_at"] <= confirmation_time
            and confirmation_time - x["pivot_time"] <= max_age
        ]
        targets = _next_targets(
            target_levels, side, entry_trigger, confirmation_time, max_age, cfg.legs
        )
        # Require at least one real next liquidity pool; never fabricate a target.
        if not targets:
            continue
        setup_id += 1
        entry_search_start = conf_i + 1
        for leg, target in enumerate(targets, start=1):
            if (target - entry_trigger) * (1 if side == "long" else -1) <= 0:
                continue
            trade = _simulate_leg(
                bid,
                ask,
                side,
                entry_search_start,
                entry_trigger,
                stop,
                target,
                cfg,
                setup_id,
                leg,
                now,
                bid.index[pin_i],
                bid.index[conf_i],
                sweep_level,
            )
            if trade is not None:
                trades.append(trade)
        last_signal_index = conf_i

    frame = pd.DataFrame([asdict(t) for t in trades])
    metrics = calculate_metrics(frame)
    metrics["config"] = asdict(cfg)
    metrics["data"] = {
        "m5_bars": len(bid),
        "h1_bars": len(h1),
        "from_utc": bid.index.min().isoformat() if len(bid) else None,
        "to_utc": bid.index.max().isoformat() if len(bid) else None,
        "source": "Caller-supplied BID/ASK OHLC; broker-specific fills not guaranteed",
    }
    return frame, metrics


def calculate_metrics(trades: pd.DataFrame) -> dict:
    if trades.empty:
        return {
            "trade_legs": 0,
            "setups": 0,
            "win_rate_pct": None,
            "profit_factor": None,
            "expectancy_r": None,
            "net_r": 0.0,
            "max_drawdown_r": 0.0,
            "avg_win_r": None,
            "avg_loss_r": None,
            "setup_win_rate_pct": None,
            "avg_net_r_per_setup": None,
            "positive_setups": 0,
            "negative_setups": 0,
        }

    r = trades["result_r"].astype(float)
    wins = r[r > 0]
    losses = r[r < 0]
    gross_win = float(wins.sum())
    gross_loss = abs(float(losses.sum()))

    # Realized equity is accumulated in exit-time order, grouping simultaneous exits.
    chronological = trades.assign(
        _exit_time=pd.to_datetime(trades["exit_time"], utc=True)
    )
    equity = chronological.groupby("_exit_time")["result_r"].sum().sort_index().cumsum()
    peak = equity.cummax().clip(lower=0)
    drawdown = equity - peak

    setup_r = trades.groupby("setup_id")["result_r"].sum()
    setup_count = len(setup_r)

    return {
        "trade_legs": len(trades),
        "setups": int(trades["setup_id"].nunique()),
        "win_rate_pct": round(float((r > 0).mean() * 100), 2),
        "profit_factor": round(gross_win / gross_loss, 4) if gross_loss else None,
        "expectancy_r": round(float(r.mean()), 4),
        "net_r": round(float(r.sum()), 4),
        "max_drawdown_r": round(float(drawdown.min()), 4),
        "avg_win_r": round(float(wins.mean()), 4) if len(wins) else None,
        "avg_loss_r": round(float(losses.mean()), 4) if len(losses) else None,
        "setup_win_rate_pct": round(float((setup_r > 0).mean() * 100), 2),
        "avg_net_r_per_setup": round(float(setup_r.mean()), 4) if setup_count else None,
        "positive_setups": int((setup_r > 0).sum()),
        "negative_setups": int((setup_r < 0).sum()),
        "target_exit_pct": round(
            float((trades["exit_reason"] == "target").mean() * 100), 2
        ),
        "stop_exit_pct": round(
            float(trades["exit_reason"].str.startswith("stop").mean() * 100), 2
        ),
    }
