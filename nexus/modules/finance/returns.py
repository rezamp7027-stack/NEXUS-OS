"""Small, dependency-light financial calculation primitives."""
from collections.abc import Sequence


def simple_returns(prices: Sequence[float]) -> list[float]:
    """Calculate period returns; reject non-positive prior prices."""
    returns: list[float] = []
    for previous, current in zip(prices, prices[1:], strict=False):
        if previous <= 0:
            raise ValueError("all prior prices must be positive")
        returns.append((current / previous) - 1.0)
    return returns


def maximum_drawdown(prices: Sequence[float]) -> float:
    """Return maximum peak-to-trough drawdown as a non-positive fraction."""
    peak = 0.0
    worst = 0.0
    for price in prices:
        if price <= 0:
            raise ValueError("prices must be positive")
        peak = max(peak, price)
        worst = min(worst, (price / peak) - 1.0)
    return worst
