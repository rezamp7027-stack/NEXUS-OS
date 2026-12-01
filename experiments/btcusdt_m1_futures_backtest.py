"""BTCUSDT USD-M perpetual 1m research backtest.
Research only. Binance public historical candles; next-bar execution; stop-first
intrabar ambiguity; taker fees, slippage and funding where available.
"""
from __future__ import annotations
from io import BytesIO
from pathlib import Path
import hashlib, json, time, zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
import requests
import numpy as np
import pandas as pd

SYMBOL = "BTCUSDT"
START = pd.Timestamp("2021-10-01T00:00:00Z")
END = pd.Timestamp("2026-10-01T00:00:00Z")  # exact five-year sample; source complete through 2026-09-30
HF_BASE = "https://huggingface.co/datasets/ismatsamadov/binance-usdt-archive/resolve/main"
COLS = ["open_time","open","high","low","close","volume","close_time",
        "quote_volume","trade_count","taker_buy_volume","taker_buy_quote_volume","ignore"]

def _get(url, timeout=90):
    r = requests.get(url, timeout=timeout)
    if r.status_code == 404:
        return None
    r.raise_for_status()
    return r.content

def _read_zip(raw):
    with zipfile.ZipFile(BytesIO(raw)) as z:
        names = [n for n in z.namelist() if n.lower().endswith(".csv")]
        if not names:
            raise ValueError("No CSV in Binance archive")
        with z.open(names[0]) as fh:
            d = pd.read_csv(fh, header=None, names=COLS)
    # Futures archives can include a header row; discard it safely.
    d["open_time"] = pd.to_numeric(d["open_time"], errors="coerce")
    d = d.dropna(subset=["open_time"]).copy()
    for c in COLS[1:]:
        d[c] = pd.to_numeric(d[c], errors="coerce")
    d = d.dropna(subset=["open","high","low","close","volume"])
    return d

def _fetch_archive(kind, period):
    # USD-M futures public archive; period is YYYY-MM or YYYY-MM-DD.
    url = f"{BASE}/data/futures/um/{kind}/klines/{SYMBOL}/1m/{SYMBOL}-1m-{period}.zip"
    raw = _get(url)
    if raw is None:
        return None
    # Verify official sidecar checksum when published.
    checksum = _get(url + ".CHECKSUM")
    if checksum:
        expected = checksum.decode("ascii", errors="ignore").strip().split()[0].lower()
        actual = hashlib.sha256(raw).hexdigest()
        if expected != actual:
            raise ValueError(f"SHA256 mismatch for {period}: {actual} != {expected}")
    return _read_zip(raw)

def _download_hf_file(relative_path, destination):
    destination=Path(destination)
    if not destination.exists():
        url=f"{HF_BASE}/{relative_path}"
        with requests.get(url,stream=True,timeout=(20,300)) as response:
            response.raise_for_status()
            with destination.open("wb") as fh:
                for chunk in response.iter_content(chunk_size=8*1024*1024):
                    if chunk: fh.write(chunk)
    return destination

def download_btc_1m(cache_dir="data/btcusdt_um_1m_5y"):
    out=Path(cache_dir); out.mkdir(parents=True,exist_ok=True)
    cache=_download_hf_file("um_klines_1m/BTCUSDT.parquet",out/"BTCUSDT_um_1m_full.parquet")
    raw=pd.read_parquet(cache)
    if "open_time" in raw.columns:
        stamp=raw.pop("open_time")
    elif "date" in raw.columns:
        stamp=raw.pop("date")
    elif "timestamp" in raw.columns:
        stamp=raw.pop("timestamp")
    else:
        raise ValueError(f"Unrecognized BTC kline timestamp schema: {raw.columns.tolist()}")
    if pd.api.types.is_numeric_dtype(stamp):
        unit="us" if pd.to_numeric(stamp).max()>10**14 else "ms"
        ts=pd.to_datetime(stamp,unit=unit,utc=True)
    else:
        ts=pd.to_datetime(stamp,utc=True)
    required=["open","high","low","close","volume"]
    if not set(required).issubset(raw.columns):
        raise ValueError(f"Missing OHLCV columns: {raw.columns.tolist()}")
    raw.index=pd.DatetimeIndex(ts,name="timestamp")
    raw=raw.loc[(raw.index>=START)&(raw.index<END),required].copy()
    raw=raw.sort_index()
    raw=raw[~raw.index.duplicated(keep="last")]
    raw.to_parquet(out/"BTCUSDT_1m_5y.parquet")
    manifest=[{"period":"2021-10-01_to_2026-09-30","source":"ismatsamadov/binance-usdt-archive (Binance Vision-derived USD-M futures)","license":"CC BY-NC-SA 4.0; non-commercial research only","rows":len(raw)}]
    pd.DataFrame(manifest).to_csv(out/"download_manifest.csv",index=False)
    return raw,manifest

def fetch_funding(start=START, end=END, cache_dir="data/btcusdt_um_1m_5y"):
    out=Path(cache_dir); out.mkdir(parents=True,exist_ok=True)
    cache=_download_hf_file("um_funding/BTCUSDT.parquet",out/"BTCUSDT_funding_full.parquet")
    f=pd.read_parquet(cache)
    lower={c.lower():c for c in f.columns}
    time_col=next((lower[k] for k in ("fundingtime","funding_time","timestamp","date","time") if k in lower),None)
    rate_col=next((lower[k] for k in ("fundingrate","funding_rate","rate") if k in lower),None)
    if time_col is None or rate_col is None:
        raise ValueError(f"Unrecognized funding schema: {f.columns.tolist()}")
    stamp=f[time_col]
    if pd.api.types.is_numeric_dtype(stamp):
        unit="us" if pd.to_numeric(stamp).max()>10**14 else "ms"
        f["fundingTime"]=pd.to_datetime(stamp,unit=unit,utc=True)
    else:
        f["fundingTime"]=pd.to_datetime(stamp,utc=True)
    f["fundingRate"]=pd.to_numeric(f[rate_col],errors="coerce")
    f=f.dropna(subset=["fundingTime","fundingRate"])
    f=f[(f.fundingTime>=start)&(f.fundingTime<end)]
    return f[["fundingTime","fundingRate"]].drop_duplicates("fundingTime").sort_values("fundingTime").reset_index(drop=True)

def _adx(h,l,c,n=14):
    tr = pd.concat([h-l,(h-c.shift()).abs(),(l-c.shift()).abs()],axis=1).max(axis=1)
    atr = tr.ewm(alpha=1/n,adjust=False,min_periods=n).mean()
    up,down=h.diff(),-l.diff()
    plus=up.where((up>down)&(up>0),0).ewm(alpha=1/n,adjust=False).mean()
    minus=down.where((down>up)&(down>0),0).ewm(alpha=1/n,adjust=False).mean()
    pdi,mdi=100*plus/atr,100*minus/atr
    dx=100*(pdi-mdi).abs()/(pdi+mdi).replace(0,np.nan)
    return dx.ewm(alpha=1/n,adjust=False,min_periods=n).mean()

def build_features(d):
    x=d.copy().sort_index()
    if not isinstance(x.index,pd.DatetimeIndex) or x.index.tz is None:
        raise ValueError("UTC timezone-aware index required")
    c,h,l,o=x.close,x.high,x.low,x.open
    tr=pd.concat([h-l,(h-c.shift()).abs(),(l-c.shift()).abs()],axis=1).max(axis=1)
    f=pd.DataFrame(index=x.index)
    f["atr"]=tr.ewm(alpha=1/14,adjust=False,min_periods=28).mean()
    for n in (20,50,200):
        f[f"ema{n}"]=c.ewm(span=n,adjust=False,min_periods=n).mean()
    f["adx"]=_adx(h,l,c)
    f["vol_ratio"]=tr.ewm(span=30,adjust=False).mean()/tr.ewm(span=720,adjust=False,min_periods=180).mean()
    # Only completed higher-timeframe bars are exposed at their right edge.
    for tf,tag in (("5min","m5"),("15min","m15"),("1h","h1")):
        z=x[["open","high","low","close"]].resample(tf,label="right",closed="left").agg(
            {"open":"first","high":"max","low":"min","close":"last"}).dropna()
        e20=z.close.ewm(span=20,adjust=False,min_periods=20).mean()
        e50=z.close.ewm(span=50,adjust=False,min_periods=50).mean()
        ctx=np.sign(e20-e50).rename(f"{tag}_bias")
        f=f.join(ctx.reindex(f.index,method="ffill"))
    f["int_hi"]=h.rolling(20,min_periods=20).max().shift(1)
    f["int_lo"]=l.rolling(20,min_periods=20).min().shift(1)
    f["ext_hi"]=h.rolling(120,min_periods=120).max().shift(1)
    f["ext_lo"]=l.rolling(120,min_periods=120).min().shift(1)
    tol=f.atr*0.12
    f["eqh"]=((h-f.int_hi).abs()<=tol).astype(float)
    f["eql"]=((l-f.int_lo).abs()<=tol).astype(float)
    f["int_sweep_hi"]=((h>f.int_hi)&(c<f.int_hi)).astype(float)
    f["int_sweep_lo"]=((l<f.int_lo)&(c>f.int_lo)).astype(float)
    f["ext_sweep_hi"]=((h>f.ext_hi)&(c<f.ext_hi)).astype(float)
    f["ext_sweep_lo"]=((l<f.ext_lo)&(c>f.ext_lo)).astype(float)
    # Failed breakouts require a rejection candle body, not merely a wick through a level.
    f["failed_up"]=(f.int_sweep_hi.gt(0)&(c<o)).astype(float)
    f["failed_dn"]=(f.int_sweep_lo.gt(0)&(c>o)).astype(float)
    f["regime"]=np.select([f.vol_ratio>=1.8,f.vol_ratio<=0.65,f.adx>=22],
                          ["high_vol","low_vol","trend"],default="range")
    up=(f.m15_bias>0)&(f.h1_bias>0)&(c>f.ema50)
    dn=(f.m15_bias<0)&(f.h1_bias<0)&(c<f.ema50)
    f["sig_sweep"]=np.select([(((f.ext_sweep_lo>0)|((f.int_sweep_lo>0)&(f.eql>0)))&(f.m5_bias>=0)),(((f.ext_sweep_hi>0)|((f.int_sweep_hi>0)&(f.eqh>0)))&(f.m5_bias<=0))],[1,-1],0)
    f["sig_failed"]=np.select([f.failed_dn>0,f.failed_up>0],[1,-1],0)
    f["sig_trend"]=np.select([(up)&(c>f.ema20)&(c.shift(1)<=f.ema20.shift(1)),
                               (dn)&(c<f.ema20)&(c.shift(1)>=f.ema20.shift(1))],[1,-1],0)
    f["sig_range"]=np.select([(f.regime=="range")&(c<f.int_lo+0.2*f.atr),
                               (f.regime=="range")&(c>f.int_hi-0.2*f.atr)],[1,-1],0)
    f["sig_breakout"]=np.select([(c>f.int_hi)&up,(c<f.int_lo)&dn],[1,-1],0)
    f["sig_ensemble"]=np.select([(f.regime=="trend")&(f.sig_trend!=0),
                                  (f.regime=="range")&(f.sig_sweep!=0),
                                  (f.regime=="high_vol")&(f.sig_failed!=0),
                                  (f.regime=="low_vol")&(f.sig_range!=0)],
                                 [f.sig_trend,f.sig_sweep,f.sig_failed,f.sig_range],0)
    return f.replace([np.inf,-np.inf],np.nan)

def _metrics(r):
    r=pd.Series(r,dtype=float).replace([np.inf,-np.inf],np.nan).dropna()
    if not len(r): return {"trades":0,"win_rate_pct":None,"profit_factor":None,"expectancy_R":None,"net_R":0.0,"max_drawdown_R":0.0}
    w,l=r[r>0],r[r<0]; eq=r.cumsum(); dd=eq-eq.cummax().clip(lower=0)
    return {"trades":int(len(r)),"win_rate_pct":round((r>0).mean()*100,3),
            "profit_factor":round(w.sum()/abs(l.sum()),4) if len(l) else None,
            "expectancy_R":round(r.mean(),5),"net_R":round(r.sum(),2),
            "max_drawdown_R":round(dd.min(),2)}

def run_strategy(x,f,name,funding=None,fee_bps=5.0,slip_bps=2.0,rr=1.8,stop_atr=1.0,horizon=30):
    col={"liquidity_sweep":"sig_sweep","failed_breakout":"sig_failed","trend_pullback":"sig_trend",
         "range_reversion":"sig_range","breakout":"sig_breakout","regime_ensemble":"sig_ensemble"}[name]
    sig=f[col].fillna(0).to_numpy(np.int8)
    atr=f.atr.to_numpy(float); op=x.open.to_numpy(float); hi=x.high.to_numpy(float); lo=x.low.to_numpy(float); cl=x.close.to_numpy(float)
    idx=x.index; n=len(x); rows=[]; next_free=0
    fund_map={}
    if funding is not None and len(funding):
        fund_map={pd.Timestamp(t):float(v) for t,v in zip(funding.fundingTime,funding.fundingRate)}
    fund_times=np.array([t.value for t in fund_map],dtype=np.int64) if fund_map else np.array([],dtype=np.int64)
    fund_vals=np.array(list(fund_map.values()),dtype=float) if fund_map else np.array([],dtype=float)
    fee=fee_bps/10000; slip=slip_bps/10000
    candidate_idx=np.flatnonzero(sig[:n-horizon-1])
    candidate_idx=candidate_idx[candidate_idx>=300]
    for i in candidate_idx:
        side=int(sig[i])
        if i<next_free or not np.isfinite(atr[i]) or atr[i]<=0: continue
        ei=i+1; entry=op[ei]*(1+slip*side)
        risk=atr[i]*stop_atr
        stop=entry-risk*side; target=entry+rr*risk*side
        xi=min(ei+horizon-1,n-1); exit_px=None; reason="time_exit"
        for j in range(ei,xi+1):
            stop_hit=(lo[j]<=stop) if side>0 else (hi[j]>=stop)
            target_hit=(hi[j]>=target) if side>0 else (lo[j]<=target)
            # If both occur within one OHLC bar, assume the adverse stop fills first.
            if stop_hit:
                exit_px=stop*(1-slip*side); xi=j; reason="stop"; break
            if target_hit:
                exit_px=target*(1-slip*side); xi=j; reason="target"; break
        if exit_px is None: exit_px=cl[xi]*(1-slip*side)
        gross=side*(exit_px-entry)
        fees=(entry+exit_px)*fee
        funding_cost=0.0
        if len(fund_times):
            a=idx[ei].value; b=idx[xi].value
            left=np.searchsorted(fund_times,a,side="left"); right=np.searchsorted(fund_times,b,side="right")
            if right>left:
                funding_cost=float(np.sum(fund_vals[left:right]))*side*((entry+exit_px)/2)
        net_r=(gross-fees-funding_cost)/risk
        rows.append({"strategy":name,"signal_time":idx[i],"entry_time":idx[ei],"exit_time":idx[xi],
                     "side":"long" if side>0 else "short","regime":f.regime.iloc[i],
                     "entry":entry,"stop":stop,"target":target,"exit":exit_px,"result_R":net_r,
                     "gross_R":gross/risk,"fee_R":fees/risk,"funding_R":funding_cost/risk,
                     "exit_reason":reason,"risk_usd":risk,"entry_notional":entry})
        next_free=xi+2
    return pd.DataFrame(rows)

def run_all(d,funding=None):
    f=build_features(d)
    names=["liquidity_sweep","failed_breakout","trend_pullback","range_reversion","breakout","regime_ensemble"]
    trades=pd.concat([run_strategy(d,f,n,funding=funding) for n in names],ignore_index=True)
    summary=pd.DataFrame([{"strategy":n,**_metrics(g.result_R)} for n,g in trades.groupby("strategy")])
    summary=summary.sort_values("expectancy_R",ascending=False)
    return f,trades,summary

def breakdown(trades,field):
    rows=[]
    for keys,g in trades.groupby(["strategy",field],dropna=False):
        rows.append({"strategy":keys[0],field:keys[1],**_metrics(g.result_R)})
    return pd.DataFrame(rows)

def cost_sensitivity(trades,trades_sample_names=("regime_ensemble","liquidity_sweep","trend_pullback"),
                     base_fee_bps=5.0,base_slip_bps=2.0):
    # Reprice the already simulated fills. This avoids rerunning the entire
    # five-year event loop for each cost scenario; trigger paths remain fixed.
    rows=[]
    for fee in (4,5,8,10):
        for slip in (1,2,5):
            for name in trades_sample_names:
                g=trades[trades.strategy==name].copy()
                if g.empty:
                    rows.append({"strategy":name,"fee_bps_each_side":fee,
                                 "slippage_bps_each_side":slip,**_metrics(pd.Series(dtype=float))})
                    continue
                notional_sum=(g.entry+g.exit).abs()
                fee_r=notional_sum*(fee/10000)/g.risk_usd
                extra_slip_r=notional_sum*((slip-base_slip_bps)/10000)/g.risk_usd
                adjusted=g.gross_R-fee_r-g.funding_R-extra_slip_r
                rows.append({"strategy":name,"fee_bps_each_side":fee,
                             "slippage_bps_each_side":slip,**_metrics(adjusted)})
    return pd.DataFrame(rows)

def run_full(cache_dir="data/btcusdt_um_1m_5y"):
    started=time.time()
    d,manifest=download_btc_1m(cache_dir)
    funding_error=None
    try:
        funding=fetch_funding()
    except Exception as exc:
        funding=pd.DataFrame(columns=["fundingTime","fundingRate"])
        funding_error=f"{type(exc).__name__}: {exc}"
    f,trades,summary=run_all(d,funding)
    trades["year"]=pd.to_datetime(trades.entry_time,utc=True).dt.year
    yearly=breakdown(trades,"year")
    regimes=breakdown(trades,"regime")
    holdout=trades[pd.to_datetime(trades.entry_time,utc=True)>=pd.Timestamp("2025-01-01",tz="UTC")]
    holdout_summary=pd.DataFrame([{"strategy":n,**_metrics(g.result_R)} for n,g in holdout.groupby("strategy")])
    costs=cost_sensitivity(trades)
    side_summary=breakdown(trades,"side")
    hourly_trades=trades.copy()
    hourly_trades["utc_hour"]=pd.to_datetime(hourly_trades.entry_time,utc=True).dt.hour
    hourly_summary=breakdown(hourly_trades,"utc_hour")
    # Buy-and-hold reference over same exact market window.
    bh=(d.close.iloc[-1]/d.close.iloc[0]-1)*100
    minute_diffs=d.index.to_series().diff().dt.total_seconds().div(60)
    ohlc_bad=((d.low> d[["open","close"]].min(axis=1))|
              (d.high<d[["open","close"]].max(axis=1))|(d.low>d.high)|
              (d[["open","high","low","close"]]<=0).any(axis=1))
    quality={
        "rows":len(d),"start":str(d.index.min()),"end":str(d.index.max()),
        "duplicate_timestamps_after_dedup":int(d.index.duplicated().sum()),
        "missing_minutes":int(max(0,(d.index[-1]-d.index[0]).total_seconds()/60+1-len(d))),
        "gaps_over_one_minute":int((minute_diffs>1.5).sum()),
        "ohlc_violation_rows":int(ohlc_bad.sum()),
        "zero_volume_rows":int((d.volume<=0).sum()),
        "min_price":float(d.low.min()),"max_price":float(d.high.max()),
        "funding_rows":len(funding),"funding_error":funding_error,"funding_coverage_start":str(funding.fundingTime.min()) if len(funding) else None,
        "funding_coverage_end":str(funding.fundingTime.max()) if len(funding) else None,
        "buy_hold_return_pct":float(bh),"download_manifest":manifest,
    }
    out=Path(cache_dir); out.mkdir(parents=True,exist_ok=True)
    trades.to_parquet(out/"trades.parquet",index=False)
    summary.to_csv(out/"summary.csv",index=False); yearly.to_csv(out/"yearly.csv",index=False)
    regimes.to_csv(out/"regimes.csv",index=False); holdout_summary.to_csv(out/"holdout_2025_2026.csv",index=False)
    side_summary.to_csv(out/"side_performance.csv",index=False); hourly_summary.to_csv(out/"utc_hour_performance.csv",index=False)
    costs.to_csv(out/"cost_sensitivity.csv",index=False)
    report={"market":"Binance USD-M BTCUSDT perpetual","timeframe":"1m","data_license":"CC BY-NC-SA 4.0; private non-commercial research only; do not redistribute or embed this dataset in a commercial product","quality":quality,
            "cost_model":{"taker_fee_bps_each_side":5,"slippage_bps_each_side":2,"funding":"historical Binance funding rates where fetch succeeded; applied at crossed funding timestamps"},
            "parameters":{"horizon_bars":30,"stop_atr":1.0,"reward_risk":1.8,"max_positions_per_strategy":1},
            "summary":summary.to_dict("records"),"holdout_2025_2026":holdout_summary.to_dict("records"),
            "yearly":yearly.to_dict("records"),"regimes":regimes.to_dict("records"),
            "side_performance":side_summary.to_dict("records"),"utc_hour_performance":hourly_summary.to_dict("records"),
            "cost_sensitivity":costs.to_dict("records"),"elapsed_seconds":round(time.time()-started,2),
            "limitations":["OHLCV candles, not tick/order-book execution; same-bar ambiguity resolved stop-first.",
                           "Fees are an explicit assumed taker rate, not account-specific VIP fees.",
                           "Funding is applied at scheduled timestamps using trade entry/exit average notional; mark-price variation is approximated. If funding retrieval failed, results omit funding and are not a complete perp cost test.",
                           "No liquidation/margin model; this is a fixed-risk signal test, not a leverage simulator.",
                           "Rules are fixed before this run; no parameter optimization on the holdout."]}
    (out/"report.json").write_text(json.dumps(report,indent=2,default=str))
    return report
