import pandas as pd
from nexus.modules.research.xauusd_m1_liquidity_regime import prequential_strategy_selector


def test_prequential_selector_uses_only_matured_results():
    rows=[]
    start=pd.Timestamp("2025-01-01",tz="UTC")
    for i in range(45):
        entry=start+pd.Timedelta(days=i*2)
        rows.append({"strategy":"edge","side":"long","regime":"trend","entry_time":entry,
                     "exit_time":entry+pd.Timedelta(days=1),"result_r":0.5})
    # This candidate is evaluated only after the positive history has matured.
    selected,audit=prequential_strategy_selector(pd.DataFrame(rows),min_history=40,min_lower_bound_r=0.02)
    assert len(selected)>=1
    assert selected.iloc[0].prior_matured_samples>=40
    assert selected.iloc[0].lower_bound_r>0.02
    assert (audit.loc[audit.entry_time < selected.iloc[0].entry_time,"decision"]=="NO_TRADE").all()
