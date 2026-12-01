"""XAUUSD strategy research lab.

Research-only event-driven backtester and past-only strategy selector.
Input is BID OHLC; ASK is modeled as BID + configured full spread because the
public archive does not provide independently verified broker ASK candles.
All timestamps must be timezone-aware UTC.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np
import pandas as pd


@dataclass(frozen=True)
class LabConfig:
    full_spread: float = 0.30
    slippage_per_side: float = 0.02
    atr_period: int = 14
    max_holding_bars: int = 72
    selector_lookback_days: int = 180
    selector_min_trades: int = 12
    selector_min_expectancy_r: float = 0.03
    selector_min_profit_factor: float = 1.05


STRATEGIES = {
    "trend_pullback": {"stop_atr": 1.4, "rr": 2.0},
    "donchian_breakout": {"stop_atr": 1.6, "rr": 2.2},
    "bb_mean_reversion": {"stop_atr": 1.25, "rr": 1.6},
    "intraday_channel": {"stop_atr": 1.5, "rr": 2.0},
    "momentum_expansion": {"stop_atr": 1.8, "rr": 2.5},
}


def validate_ohlc(frame: pd.DataFrame) -> pd.DataFrame:
    required = ["open", "high", "low", "close"]
    if not isinstance(frame.index, pd.DatetimeIndex) or frame.index.tz is None:
        raise ValueError("OHLC index must be timezone-aware")
    out = frame[required].copy().sort_index()
    out.index = out.index.tz_convert("UTC")
    if out.index.has_duplicates or not out.index.is_monotonic_increasing:
        raise ValueError("OHLC timestamps must be unique and increasing")
    if out.isna().any().any() or not np.isfinite(out.to_numpy()).all():
        raise ValueError("OHLC contains missing/non-finite values")
    if (out.high < out[["open", "close", "low"]].max(axis=1)).any():
        raise ValueError("Invalid high")
    if (out.low > out[["open", "close", "high"]].min(axis=1)).any():
        raise ValueError("Invalid low")
    if (out <= 0).any().any():
        raise ValueError("Prices must be positive")
    return out


def _features(bid: pd.DataFrame, atr_period: int) -> pd.DataFrame:
    f = bid.copy()
    c, h, lo = f.close, f.high, f.low
    f["ema20"] = c.ewm(span=20, adjust=False, min_periods=20).mean()
    f["ema50"] = c.ewm(span=50, adjust=False, min_periods=50).mean()
    f["ema200"] = c.ewm(span=200, adjust=False, min_periods=200).mean()
    prev = c.shift(1)
    tr = pd.concat([h - lo, (h - prev).abs(), (lo - prev).abs()], axis=1).max(axis=1)
    f["atr"] = tr.ewm(alpha=1 / atr_period, adjust=False, min_periods=atr_period).mean()
    delta = c.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    rs = gain / loss.replace(0, np.nan)
    f["rsi"] = 100 - 100 / (1 + rs)
    up = h.diff()
    down = -lo.diff()
    plus_dm = up.where((up > down) & (up > 0), 0.0)
    minus_dm = down.where((down > up) & (down > 0), 0.0)
    atr_smooth = tr.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    plus_di = (
        100
        * plus_dm.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
        / atr_smooth
    )
    minus_di = (
        100
        * minus_dm.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
        / atr_smooth
    )
    dx = 100 * (plus_di - minus_di).abs() / (plus_di + minus_di).replace(0, np.nan)
    f["adx"] = dx.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    mid = c.rolling(20, min_periods=20).mean()
    std = c.rolling(20, min_periods=20).std(ddof=0)
    f["bb_mid"], f["bb_upper"], f["bb_lower"] = mid, mid + 2 * std, mid - 2 * std
    f["donchian_high_48"] = h.rolling(48, min_periods=48).max().shift(1)
    f["donchian_low_48"] = lo.rolling(48, min_periods=48).min().shift(1)
    f["channel_high_12"] = h.rolling(12, min_periods=12).max().shift(1)
    f["channel_low_12"] = lo.rolling(12, min_periods=12).min().shift(1)
    f["donchian_high_20"] = h.rolling(20, min_periods=20).max().shift(1)
    f["donchian_low_20"] = lo.rolling(20, min_periods=20).min().shift(1)
    # Regime is based on the last fully closed H1 candle, never the active H1 bar.
    h1 = (
        bid.resample("1h", label="left", closed="left")
        .agg({"open": "first", "high": "max", "low": "min", "close": "last"})
        .dropna()
    )
    h1_close = h1.close.shift(1)
    h1_fast = h1_close.ewm(span=50, adjust=False, min_periods=50).mean()
    h1_slow = h1_close.ewm(span=200, adjust=False, min_periods=200).mean()
    regime = pd.Series(
        np.where(
            h1_fast > h1_slow,
            "trend_up",
            np.where(h1_fast < h1_slow, "trend_down", "range"),
        ),
        index=h1.index,
    )
    f["regime"] = regime.reindex(f.index, method="ffill").fillna("range")
    return f


def _signals(f: pd.DataFrame) -> dict[str, pd.Series]:
    c, o, h, lo = f.close, f.open, f.high, f.low
    bull, bear = c > o, c < o
    up = f.regime.eq("trend_up")
    down = f.regime.eq("trend_down")
    signals = {}
    signals["trend_pullback"] = pd.Series(
        np.select(
            [
                up
                & (f.ema50 > f.ema200)
                & (lo <= f.ema20 + 0.20 * f.atr)
                & (c > f.ema20)
                & bull
                & f.rsi.between(50, 68),
                down
                & (f.ema50 < f.ema200)
                & (h >= f.ema20 - 0.20 * f.atr)
                & (c < f.ema20)
                & bear
                & f.rsi.between(32, 50),
            ],
            [1, -1],
            default=0,
        ),
        index=f.index,
    )
    signals["donchian_breakout"] = pd.Series(
        np.select(
            [
                up & (c > f.donchian_high_48) & (f.rsi > 53) & (f.adx > 18),
                down & (c < f.donchian_low_48) & (f.rsi < 47) & (f.adx > 18),
            ],
            [1, -1],
            default=0,
        ),
        index=f.index,
    )
    signals["bb_mean_reversion"] = pd.Series(
        np.select(
            [
                (lo < f.bb_lower)
                & (c > f.bb_lower)
                & (f.rsi < 32)
                & (f.adx < 25)
                & bull,
                (h > f.bb_upper)
                & (c < f.bb_upper)
                & (f.rsi > 68)
                & (f.adx < 25)
                & bear,
            ],
            [1, -1],
            default=0,
        ),
        index=f.index,
    )
    hour = f.index.hour
    signals["intraday_channel"] = pd.Series(
        np.select(
            [
                (hour >= 7)
                & (hour <= 11)
                & (c > f.channel_high_12)
                & (f.rsi > 52)
                & (f.atr > f.atr.rolling(100).median()),
                (hour >= 7)
                & (hour <= 11)
                & (c < f.channel_low_12)
                & (f.rsi < 48)
                & (f.atr > f.atr.rolling(100).median()),
            ],
            [1, -1],
            default=0,
        ),
        index=f.index,
    )
    signals["momentum_expansion"] = pd.Series(
        np.select(
            [
                up & (c > f.donchian_high_20) & (f.adx > 25) & (f.rsi > 58),
                down & (c < f.donchian_low_20) & (f.adx > 25) & (f.rsi < 42),
            ],
            [1, -1],
            default=0,
        ),
        index=f.index,
    )
    return signals


def _backtest_one(
    f: pd.DataFrame, signal: pd.Series, name: str, cfg: LabConfig
) -> pd.DataFrame:
    spec = STRATEGIES[name]
    rows = []
    i = 250
    n = len(f)
    while i < n - 2:
        direction = int(signal.iloc[i])
        if direction == 0 or not np.isfinite(f.atr.iloc[i]) or f.atr.iloc[i] <= 0:
            i += 1
            continue
        entry_i = i + 1
        entry_time = f.index[entry_i]
        sig_time = f.index[i]
        spread, slip = cfg.full_spread, cfg.slippage_per_side
        if direction > 0:
            entry = float(f.open.iloc[entry_i] + spread + slip)
            stop = float(f.close.iloc[i] - spec["stop_atr"] * f.atr.iloc[i])
            risk = entry - stop
            if risk <= 0:
                i += 1
                continue
            target = entry + spec["rr"] * risk
        else:
            entry = float(f.open.iloc[entry_i] - slip)
            stop = float(f.close.iloc[i] + spec["stop_atr"] * f.atr.iloc[i] + spread)
            risk = stop - entry
            if risk <= 0:
                i += 1
                continue
            target = entry - spec["rr"] * risk
        end_i = min(n - 1, entry_i + cfg.max_holding_bars - 1)
        exit_i, exit_px, reason = end_i, np.nan, "time_exit"
        for j in range(entry_i, end_i + 1):
            bar = f.iloc[j]
            if direction > 0:
                stop_hit = float(bar.low) <= stop
                target_hit = float(bar.high) >= target
                if stop_hit:
                    exit_i, exit_px, reason = (
                        j,
                        min(stop, float(bar.open)) - slip,
                        "stop",
                    )
                    break
                if target_hit:
                    exit_i, exit_px, reason = j, target - slip, "target"
                    break
            else:
                ask_high, ask_low = float(bar.high + spread), float(bar.low + spread)
                stop_hit = ask_high >= stop
                target_hit = ask_low <= target
                if stop_hit:
                    exit_i, exit_px, reason = (
                        j,
                        max(stop, float(bar.open + spread)) + slip,
                        "stop",
                    )
                    break
                if target_hit:
                    exit_i, exit_px, reason = j, target + slip, "target"
                    break
        if reason == "time_exit":
            last = f.iloc[exit_i]
            exit_px = float(
                last.close - slip if direction > 0 else last.close + spread + slip
            )
        result = (
            ((exit_px - entry) / risk) if direction > 0 else ((entry - exit_px) / risk)
        )
        rows.append(
            {
                "strategy": name,
                "side": "long" if direction > 0 else "short",
                "signal_time": sig_time,
                "entry_time": entry_time,
                "exit_time": f.index[exit_i],
                "entry": entry,
                "stop": stop,
                "target": target,
                "exit": exit_px,
                "result_r": float(result),
                "exit_reason": reason,
                "regime": str(f.regime.iloc[i]),
            }
        )
        i = exit_i + 1
    return pd.DataFrame(rows)


def calculate_metrics(trades: pd.DataFrame) -> dict:
    if trades.empty:
        return {
            "trades": 0,
            "win_rate_pct": None,
            "profit_factor": None,
            "expectancy_r": None,
            "net_r": 0.0,
            "max_drawdown_r": 0.0,
        }
    x = trades.sort_values("exit_time").copy()
    wins = x.loc[x.result_r > 0, "result_r"]
    losses = x.loc[x.result_r < 0, "result_r"]
    equity = x.result_r.cumsum()
    dd = equity - equity.cummax().clip(lower=0)
    return {
        "trades": len(x),
        "win_rate_pct": round(float((x.result_r > 0).mean() * 100), 2),
        "profit_factor": round(float(wins.sum() / abs(losses.sum())), 4)
        if len(losses)
        else None,
        "expectancy_r": round(float(x.result_r.mean()), 4),
        "net_r": round(float(x.result_r.sum()), 4),
        "max_drawdown_r": round(float(dd.min()), 4),
        "avg_win_r": round(float(wins.mean()), 4) if len(wins) else None,
        "avg_loss_r": round(float(losses.mean()), 4) if len(losses) else None,
    }


def run_strategy_benchmark(bid_ohlc: pd.DataFrame, config: LabConfig | None = None):
    cfg = config or LabConfig()
    bid = validate_ohlc(bid_ohlc)
    f = _features(bid, cfg.atr_period)
    signal_map = _signals(f)
    all_trades = []
    summaries = []
    for name, signal in signal_map.items():
        trades = _backtest_one(f, signal, name, cfg)
        if not trades.empty:
            all_trades.append(trades)
        summaries.append({"strategy": name, **calculate_metrics(trades)})
    combined = (
        pd.concat(all_trades, ignore_index=True) if all_trades else pd.DataFrame()
    )
    return f, combined, pd.DataFrame(summaries)


def select_past_only(
    trades: pd.DataFrame, config: LabConfig | None = None
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Select one strategy per decision time using only already-closed shadow trades."""
    cfg = config or LabConfig()
    if trades.empty:
        return trades.copy(), pd.DataFrame()
    t = trades.copy()
    t["entry_time"] = pd.to_datetime(t.entry_time, utc=True)
    t["exit_time"] = pd.to_datetime(t.exit_time, utc=True)
    t = t.sort_values(["entry_time", "strategy"])
    completed = t.sort_values(["exit_time", "entry_time"])
    history: dict[tuple[str, str, str], list[tuple[pd.Timestamp, float]]] = {}
    completed_rows = list(completed.itertuples(index=False))
    pointer = 0
    chosen, audit = [], []
    active_until = pd.Timestamp.min.tz_localize("UTC")
    for entry_time, group in t.groupby("entry_time", sort=True):
        # Advance once through the completed shadow-trade stream; never inspect future exits.
        while (
            pointer < len(completed_rows)
            and completed_rows[pointer].exit_time < entry_time
        ):
            row = completed_rows[pointer]
            key = (row.strategy, row.side, row.regime)
            bucket = history.setdefault(key, [])
            bucket.append((row.exit_time, float(row.result_r)))
            pointer += 1
        cutoff = entry_time - pd.Timedelta(days=cfg.selector_lookback_days)
        for key in list(history):
            history[key] = [(ts, value) for ts, value in history[key] if ts >= cutoff]
            if not history[key]:
                del history[key]
        if entry_time < active_until:
            continue
        ranked = []
        for row in group.itertuples(index=False):
            key = (row.strategy, row.side, row.regime)
            hist = history.get(key, [])
            if len(hist) < cfg.selector_min_trades:
                continue
            vals = np.array([value for _, value in hist], dtype=float)
            positive, negative = vals[vals > 0], vals[vals < 0]
            pf = (
                float(positive.sum() / abs(negative.sum())) if len(negative) else np.inf
            )
            expectancy = float(vals.mean())
            if (
                expectancy < cfg.selector_min_expectancy_r
                or pf < cfg.selector_min_profit_factor
            ):
                continue
            score = expectancy * len(vals) / (len(vals) + 20) - 0.15 * float(
                vals.std(ddof=1)
            )
            ranked.append((score, row))
        if not ranked:
            continue
        ranked.sort(key=lambda item: (item[0], item[1].strategy), reverse=True)
        score, winner = ranked[0]
        record = winner._asdict()
        record["selector_score"] = float(score)
        chosen.append(record)
        audit.append(
            {
                "entry_time": entry_time,
                "strategy": winner.strategy,
                "side": winner.side,
                "regime": winner.regime,
                "training_trades": len(
                    history[(winner.strategy, winner.side, winner.regime)]
                ),
                "selector_score": float(score),
            }
        )
        active_until = winner.exit_time
    return pd.DataFrame(chosen), pd.DataFrame(audit)


def report_results(bid_ohlc: pd.DataFrame, config: LabConfig | None = None):
    cfg = config or LabConfig()
    features, candidates, benchmark = run_strategy_benchmark(bid_ohlc, cfg)
    selected, audit = select_past_only(candidates, cfg)
    yearly = []
    for year in range(2021, 2026):
        lo = pd.Timestamp(f"{year}-01-01", tz="UTC")
        hi = pd.Timestamp(f"{year + 1}-01-01", tz="UTC")
        subset = (
            selected.loc[(selected.entry_time >= lo) & (selected.entry_time < hi)]
            if not selected.empty
            else selected
        )
        yearly.append({"year": year, **calculate_metrics(subset)})
    return (
        {
            "config": asdict(cfg),
            "data": {
                "bars": len(features),
                "from_utc": str(features.index.min()),
                "to_utc": str(features.index.max()),
            },
            "benchmark": benchmark.to_dict("records"),
            "selector": calculate_metrics(selected),
            "selector_yearly": yearly,
            "selector_decisions": len(audit),
            "candidate_trades": len(candidates),
        },
        candidates,
        selected,
        audit,
    )


def run_parameter_sweep(
    bid_ohlc: pd.DataFrame,
    config: LabConfig | None = None,
    train_end: str = "2024-01-01",
    validation_end: str = "2025-01-01",
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Small, predeclared grid: fit only on 2021–2023, report 2024/2025 holdouts."""
    cfg = config or LabConfig()
    bid = validate_ohlc(bid_ohlc)
    features = _features(bid, cfg.atr_period)
    signal_map = _signals(features)
    train_cut = pd.Timestamp(train_end, tz="UTC")
    validation_cut = pd.Timestamp(validation_end, tz="UTC")
    grid = {
        "donchian_breakout": [(1.0, 2.5), (1.0, 3.5), (1.8, 2.5), (1.8, 3.5)],
        "bb_mean_reversion": [(1.0, 2.5), (1.0, 3.5), (1.8, 2.5), (1.8, 3.5)],
        "momentum_expansion": [(1.0, 2.5), (1.0, 3.5), (1.8, 2.5), (1.8, 3.5)],
    }
    train_frame = features.loc[features.index < train_cut]
    validation_frame = features.loc[
        (features.index >= train_cut) & (features.index < validation_cut)
    ]
    test_frame = features.loc[features.index >= validation_cut]
    rows = []
    for strategy_name, variants in grid.items():
        signal = signal_map[strategy_name]
        train_signal = signal.reindex(train_frame.index)
        for stop_atr, rr in variants:
            candidate_name = f"{strategy_name}_s{stop_atr:g}_r{rr:g}"
            STRATEGIES[candidate_name] = {"stop_atr": stop_atr, "rr": rr}
            train_trades = _backtest_one(train_frame, train_signal, candidate_name, cfg)
            validation_trades = _backtest_one(
                validation_frame,
                signal.reindex(validation_frame.index),
                candidate_name,
                cfg,
            )
            test_trades = _backtest_one(
                test_frame, signal.reindex(test_frame.index), candidate_name, cfg
            )
            rows.append(
                {
                    "strategy": strategy_name,
                    "candidate": candidate_name,
                    "stop_atr": stop_atr,
                    "reward_risk": rr,
                    "train_2021_2023": calculate_metrics(train_trades),
                    "validation_2024": calculate_metrics(validation_trades),
                    "final_test_2025": calculate_metrics(test_trades),
                }
            )
    summary = pd.DataFrame(rows)
    summary["train_expectancy"] = summary["train_2021_2023"].map(
        lambda x: x["expectancy_r"] if x["expectancy_r"] is not None else -999
    )
    summary["train_profit_factor"] = summary["train_2021_2023"].map(
        lambda x: x["profit_factor"] if x["profit_factor"] is not None else 0
    )
    summary["train_trades"] = summary["train_2021_2023"].map(lambda x: x["trades"])
    summary = summary.sort_values(
        ["train_expectancy", "train_profit_factor"], ascending=False
    )
    return summary.drop(columns=["train_expectancy", "train_profit_factor"]), features
