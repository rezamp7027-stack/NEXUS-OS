import itertools
from collections.abc import Sequence


def simple_returns(prices: Sequence[float]) -> list[float]:
    out = []
    for previous, current in itertools.pairwise(prices):
        if previous <= 0:
            raise ValueError("all prior prices must be positive")
        out.append(current / previous - 1.0)
    return out


def maximum_drawdown(prices: Sequence[float]) -> float:
    peak = 0.0
    worst = 0.0
    for price in prices:
        if price <= 0:
            raise ValueError("prices must be positive")
        peak = max(peak, price)
        worst = min(worst, price / peak - 1.0)
    return worst
