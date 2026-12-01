"""Causal XAUUSD M1 liquidity/structure/regime research engine.

Research only. Signals use completed bars; execution starts on the next bar.
BID/ASK OHLC are used for executable-side fills. Ambiguous same-bar brackets
resolve conservatively to the stop. No broker orders are sent.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

import numpy as np
import pandas as pd

@dataclass(frozen=True)
class LiquidityConfig:
    internal_lookback: int = 20
    external_lookback: int = 120
    equal_lookback: int = 60
    equal_tolerance_atr: float = 0.12
    atr_period: int = 14
    adx_period: int = 14
    max_spread: float = 0.80
    slippage_per_side: float = 0.02
    horizon_bars: int = 30
    min_stop_atr: float = 0.65
    max_stop_atr: float = 2.5
    trend_adx: float = 22.0
    high_vol_ratio: float = 1.8
    low_vol_ratio: float = 0.65
    cooldown_bars: int = 2

STRATEGIES = (
    "liquidity_sweep_reversal",
    "failed_breakout_reversal",
    "trend_pullback",
    "range_reversion",
    "breakout_continuation",
    "regime_ensemble",
)

def _adx(h: pd.Series, l: pd.Series, c: pd.Series, n: int) -> pd.Series:
    tr = pd.concat([h-l, (h-c.shift()).abs(), (l-c.shift()).abs()], axis=1).max(axis=1)
    atr = tr.ewm(alpha=1/n, adjust=False, min_periods=n).mean()
    up, down = h.diff(), -l.diff()
    plus = up.where((up > down) & (up > 0), 0.0).ewm(alpha=1/n, adjust=False).mean()
    minus = down.where((down > up) & (down > 0), 0.0).ewm(alpha=1/n, adjust=False).mean()
    pdi, mdi = 100*plus/atr, 100*minus/atr
    dx = 100*(pdi-mdi).abs()/(pdi+mdi).replace(0, np.nan)
    return dx.ewm(alpha=1/n, adjust=False, min_periods=n).mean()

def build_liquidity_features(bars: pd.DataFrame, cfg: LiquidityConfig | None = None) -> pd.DataFrame:
    cfg = cfg or LiquidityConfig()
    x = bars.copy().sort_index()
    if not isinstance(x.index, pd.DatetimeIndex) or x.index.tz is None:
        raise ValueError("Timezone-aware BID/ASK datetime index required")
    x.index = x.index.tz_convert("UTC")
    mid = (x.close_bid + x.close_ask)/2
    hi, lo, op = (x.high_bid+x.high_ask)/2, (x.low_bid+x.low_ask)/2, (x.open_bid+x.open_ask)/2
    tr = pd.concat([hi-lo, (hi-mid.shift()).abs(), (lo-mid.shift()).abs()], axis=1).max(axis=1)
    atr = tr.ewm(alpha=1/cfg.atr_period, adjust=False, min_periods=cfg.atr_period*2).mean()
    f = pd.DataFrame(index=x.index)
    f["mid"], f["atr"] = mid, atr
    f["spread"] = x.close_ask-x.close_bid
    f["ret_5"] = mid.pct_change(5)*100
    f["ema20"] = mid.ewm(span=20, adjust=False, min_periods=20).mean()
    f["ema50"] = mid.ewm(span=50, adjust=False, min_periods=50).mean()
    f["ema200"] = mid.ewm(span=200, adjust=False, min_periods=200).mean()
    f["ema20_slope"] = (f.ema20-f.ema20.shift(10))/atr
    f["adx"] = _adx(hi, lo, mid, cfg.adx_period)
    f["vol_fast"] = tr.ewm(span=30, adjust=False).mean()
    f["vol_slow"] = tr.ewm(span=720, adjust=False, min_periods=180).mean()
    f["vol_ratio"] = f.vol_fast/f.vol_slow.replace(0, np.nan)
    # Completed M5/M15/H1 context. M1 timestamps are candle-open times;
    # right-labelled/left-closed aggregation is only visible at bar completion.
    mid_ohlc = pd.DataFrame({"open":op,"high":hi,"low":lo,"close":mid})
    for tf, tag in (("5min","m5"),("15min","m15"),("1h","h1")):
        agg = mid_ohlc.resample(tf, label="right", closed="left").agg(
            {"open":"first","high":"max","low":"min","close":"last"}).dropna()
        e20 = agg.close.ewm(span=20, adjust=False, min_periods=20).mean()
        e50 = agg.close.ewm(span=50, adjust=False, min_periods=50).mean()
        tf_atr = atr.resample(tf, label="right", closed="left").last()
        ctx = pd.DataFrame({f"{tag}_bias":np.sign(e20-e50),
                            f"{tag}_slope":(e20-e20.shift(3))/tf_atr})
        f = f.join(ctx.reindex(f.index, method="ffill"))
    # Internal and external liquidity pools are prior highs/lows only.
    for n, prefix in ((cfg.internal_lookback,"int"),(cfg.external_lookback,"ext")):
        f[f"{prefix}_high"] = hi.rolling(n, min_periods=n).max().shift(1)
        f[f"{prefix}_low"] = lo.rolling(n, min_periods=n).min().shift(1)
    # Equal highs/lows: current price within ATR-scaled tolerance of a prior
    # local extreme cluster; rolling extrema are shifted to prevent lookahead.
    prior_hi = hi.rolling(cfg.equal_lookback, min_periods=cfg.equal_lookback).max().shift(1)
    prior_lo = lo.rolling(cfg.equal_lookback, min_periods=cfg.equal_lookback).min().shift(1)
    tol = atr*cfg.equal_tolerance_atr
    f["eqh"] = (hi.sub(prior_hi).abs() <= tol).astype(float)
    f["eql"] = (lo.sub(prior_lo).abs() <= tol).astype(float)
    # Sweeps require penetration and close back through the prior pool.
    f["int_sweep_high"] = ((hi > f.int_high) & (mid < f.int_high)).astype(float)
    f["int_sweep_low"] = ((lo < f.int_low) & (mid > f.int_low)).astype(float)
    f["ext_sweep_high"] = ((hi > f.ext_high) & (mid < f.ext_high)).astype(float)
    f["ext_sweep_low"] = ((lo < f.ext_low) & (mid > f.ext_low)).astype(float)
    # Failed breakouts: break prior range but close back inside on same candle.
    f["failed_up"] = ((hi > f.int_high) & (mid < f.int_high)).astype(float)
    f["failed_down"] = ((lo < f.int_low) & (mid > f.int_low)).astype(float)
    # Market regime, causal volatility baseline.
    f["regime"] = np.select(
        [f.vol_ratio >= cfg.high_vol_ratio,
         f.vol_ratio <= cfg.low_vol_ratio,
         f.adx >= cfg.trend_adx],
        ["high_volatility","low_volatility","trend"], default="range")
    f["trend_up"] = ((f.m15_bias > 0) & (f.h1_bias > 0) & (mid > f.ema50)).astype(float)
    f["trend_down"] = ((f.m15_bias < 0) & (f.h1_bias < 0) & (mid < f.ema50)).astype(float)
    # Signal hypotheses, deliberately separable for independent comparison.
    f["sig_liq"] = np.select(
        [((f.int_sweep_low+f.ext_sweep_low)>0) & (f.m5_bias>=0),
         ((f.int_sweep_high+f.ext_sweep_high)>0) & (f.m5_bias<=0)],
        [1,-1], default=0)
    f["sig_failed"] = np.select([f.failed_down>0,f.failed_up>0],[1,-1],default=0)
    f["sig_trend"] = np.select(
        [(f.trend_up>0)&(mid>f.ema20)&(mid.shift(1)<=f.ema20.shift(1)),
         (f.trend_down>0)&(mid<f.ema20)&(mid.shift(1)>=f.ema20.shift(1))],
        [1,-1],default=0)
    f["sig_range"] = np.select(
        [(f.regime=="range")&(mid < f.int_low+0.2*atr),
         (f.regime=="range")&(mid > f.int_high-0.2*atr)],
        [1,-1],default=0)
    f["sig_breakout"] = np.select(
        [(mid>f.int_high)&(f.trend_up>0),
         (mid<f.int_low)&(f.trend_down>0)],
        [1,-1],default=0)
    # Ensemble chooses the strategy conditional on regime, not by hindsight.
    f["sig_ensemble"] = np.select(
        [(f.regime=="trend")&(f.sig_trend!=0),
         (f.regime=="range")&(f.sig_liq!=0),
         (f.regime=="high_volatility")&(f.sig_failed!=0),
         (f.regime=="low_volatility")&(f.sig_range!=0)],
        [f.sig_trend,f.sig_liq,f.sig_failed,f.sig_range],default=0)
    return f.replace([np.inf,-np.inf],np.nan)

def _metrics(r: pd.Series) -> dict[str, Any]:
    r = pd.to_numeric(r, errors="coerce").dropna()
    if r.empty:
        return {"trades":0,"win_rate_pct":None,"profit_factor":None,"expectancy_r":None,"net_r":0.0,"max_drawdown_r":0.0}
    wins, losses = r[r>0], r[r<0]
    eq = r.cumsum()
    dd = eq-eq.cummax().clip(lower=0)
    return {"trades":int(len(r)),"win_rate_pct":round(float((r>0).mean()*100),3),
            "profit_factor":round(float(wins.sum()/abs(losses.sum())),4) if len(losses) else None,
            "expectancy_r":round(float(r.mean()),5),"net_r":round(float(r.sum()),3),
            "max_drawdown_r":round(float(dd.min()),3)}

def backtest_liquidity_strategy(bars: pd.DataFrame, features: pd.DataFrame,
                                strategy: str, cfg: LiquidityConfig | None = None,
                                rr: float = 1.8, stop_atr: float = 1.0) -> pd.DataFrame:
    cfg = cfg or LiquidityConfig()
    if strategy not in STRATEGIES: raise ValueError(f"Unknown strategy: {strategy}")
    signal_col = {"liquidity_sweep_reversal":"sig_liq","failed_breakout_reversal":"sig_failed",
                  "trend_pullback":"sig_trend","range_reversion":"sig_range",
                  "breakout_continuation":"sig_breakout","regime_ensemble":"sig_ensemble"}[strategy]
    x = bars
    f = features
    sig = f[signal_col].fillna(0).to_numpy(dtype=np.int8)
    atr = f.atr.to_numpy(float)
    spread = f.spread.to_numpy(float)
    ob, oa = x.open_bid.to_numpy(float), x.open_ask.to_numpy(float)
    hb, lb, ha, la = (x[k].to_numpy(float) for k in ("high_bid","low_bid","high_ask","low_ask"))
    cb, ca = x.close_bid.to_numpy(float), x.close_ask.to_numpy(float)
    ts = x.index
    rows, next_free = [], 0
    n = len(x)
    for i in range(300, n-cfg.horizon_bars-1):
        side = int(sig[i])
        if side == 0 or i < next_free or not np.isfinite(atr[i]) or atr[i] <= 0 or spread[i] > cfg.max_spread:
            continue
        entry_i = i+1
        entry_spread = oa[entry_i]-ob[entry_i]
        if not np.isfinite(entry_spread) or entry_spread > cfg.max_spread: continue
        entry = (oa[entry_i]+cfg.slippage_per_side) if side>0 else (ob[entry_i]-cfg.slippage_per_side)
        risk = float(np.clip(stop_atr*atr[i],cfg.min_stop_atr*atr[i],cfg.max_stop_atr*atr[i]))
        stop, target = (entry-risk,entry+rr*risk) if side>0 else (entry+risk,entry-rr*risk)
        exit_i, exit_px, reason = min(entry_i+cfg.horizon_bars-1,n-1), None, "time_exit"
        for j in range(entry_i, exit_i+1):
            if side>0:
                stop_hit, target_hit = lb[j]<=stop, hb[j]>=target
                if stop_hit:
                    exit_i=j; exit_px=min(stop,ob[j])-cfg.slippage_per_side; reason="stop"; break
                if target_hit:
                    exit_i=j; exit_px=max(target,ob[j])-cfg.slippage_per_side; reason="target"; break
            else:
                stop_hit, target_hit = ha[j]>=stop, la[j]<=target
                if stop_hit:
                    exit_i=j; exit_px=max(stop,oa[j])+cfg.slippage_per_side; reason="stop"; break
                if target_hit:
                    exit_i=j; exit_px=min(target,oa[j])+cfg.slippage_per_side; reason="target"; break
        if exit_px is None:
            exit_px=(cb[exit_i]-cfg.slippage_per_side) if side>0 else (ca[exit_i]+cfg.slippage_per_side)
        result=((exit_px-entry)/risk) if side>0 else ((entry-exit_px)/risk)
        rows.append({"strategy":strategy,"signal_time":ts[i],"entry_time":ts[entry_i],"exit_time":ts[exit_i],
                     "side":"long" if side>0 else "short","regime":f.regime.iloc[i],
                     "entry":entry,"stop":stop,"target":target,"exit":exit_px,
                     "result_r":float(result),"exit_reason":reason,
                     "spread":float(entry_spread),"atr":float(atr[i]),
                     "signal_reason":signal_col})
        next_free=exit_i+cfg.cooldown_bars
    return pd.DataFrame(rows)

def evaluate_all_strategies(bars: pd.DataFrame, cfg: LiquidityConfig | None = None):
    cfg = cfg or LiquidityConfig()
    features = build_liquidity_features(bars,cfg)
    all_trades=[]
    for strategy in STRATEGIES:
        trades=backtest_liquidity_strategy(bars,features,strategy,cfg)
        if not trades.empty: all_trades.append(trades)
    combined=pd.concat(all_trades,ignore_index=True) if all_trades else pd.DataFrame()
    summary=[]
    if not combined.empty:
        for name,g in combined.groupby("strategy"):
            summary.append({"strategy":name,**_metrics(g.result_r)})
    return features,combined,pd.DataFrame(summary).sort_values("expectancy_r",ascending=False) if summary else pd.DataFrame()

def walk_forward_summary(trades: pd.DataFrame) -> pd.DataFrame:
    if trades.empty: return pd.DataFrame()
    t=trades.copy()
    t["year"]=pd.to_datetime(t.entry_time,utc=True).dt.year
    rows=[]
    for (name,year),g in t.groupby(["strategy","year"]):
        rows.append({"strategy":name,"year":int(year),**_metrics(g.result_r)})
    return pd.DataFrame(rows)


def prequential_strategy_selector(
    candidate_trades: pd.DataFrame,
    min_history: int = 40,
    min_lower_bound_r: float = 0.02,
    confidence_z: float = 1.0,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Select at most one non-overlapping trade using only matured prior outcomes.

    Counterfactual candidate outcomes update their own strategy/side/regime
    estimates only after exit_time. The chosen execution stream has a global
    one-position constraint. The lower confidence bound is a conservative
    mean-R estimate; unqualified candidates are NO_TRADE.
    """
    import heapq
    if candidate_trades.empty:
        return pd.DataFrame(), pd.DataFrame()
    t = candidate_trades.copy()
    t["entry_time"] = pd.to_datetime(t.entry_time, utc=True)
    t["exit_time"] = pd.to_datetime(t.exit_time, utc=True)
    t = t.sort_values(["entry_time", "strategy"]).reset_index(drop=True)
    history: dict[tuple[str,str,str], list[float]] = {}
    pending: list[tuple[pd.Timestamp, int, tuple[str,str,str], float]] = []
    audit, selected = [], []
    active_until = pd.Timestamp.min.tz_localize("UTC")
    seq = 0
    for entry_time, group in t.groupby("entry_time", sort=True):
        # Only outcomes fully closed before this decision can update the model.
        while pending and pending[0][0] <= entry_time:
            exit_time, _, key, result_r = heapq.heappop(pending)
            history.setdefault(key, []).append(result_r)
        scored = []
        for row in group.itertuples(index=False):
            key = (str(row.strategy), str(row.side), str(row.regime))
            vals = history.get(key, [])
            n = len(vals)
            if n >= min_history:
                mean = float(np.mean(vals))
                std = float(np.std(vals, ddof=1)) if n > 1 else 0.0
                lcb = mean - confidence_z * std / np.sqrt(n)
            else:
                mean, std, lcb = np.nan, np.nan, -np.inf
            scored.append((lcb, row, key, n, mean, std))
            audit.append({"entry_time":entry_time,"strategy":row.strategy,"side":row.side,
                          "regime":row.regime,"prior_matured_samples":n,
                          "prior_mean_r":mean,"prior_std_r":std,"lower_bound_r":lcb,
                          "decision":"NO_TRADE"})
        eligible = [v for v in scored if v[0] > min_lower_bound_r]
        if entry_time <= active_until or not eligible:
            # All candidates at this timestamp still mature as counterfactual
            # observations, but they are not treated as executed positions.
            for _, row, key, _, _, _ in scored:
                seq += 1
                heapq.heappush(pending,(row.exit_time,seq,key,float(row.result_r)))
            continue
        best = max(eligible, key=lambda v: v[0])
        lcb, row, key, n, mean, std = best
        selected.append({**row._asdict(),"prior_matured_samples":n,
                         "prior_mean_r":mean,"prior_std_r":std,"lower_bound_r":lcb})
        active_until = row.exit_time
        for item in scored:
            if item[1].strategy == row.strategy and item[1].side == row.side and item[1].regime == row.regime:
                # Mark the exact chosen candidate for the audit.
                audit[-len(scored)+scored.index(item)]["decision"] = "SELECT"
        for _, candidate, candidate_key, _, _, _ in scored:
            seq += 1
            heapq.heappush(pending,(candidate.exit_time,seq,candidate_key,float(candidate.result_r)))
    return pd.DataFrame(selected), pd.DataFrame(audit)
