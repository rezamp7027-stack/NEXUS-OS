"""Portfolio risk and performance metrics; pure functions with no trading side effects."""

from collections.abc import Sequence
from math import isfinite, sqrt


def _validated(values: Sequence[float], name: str, minimum: int = 1) -> list[float]:
    result = [float(value) for value in values]
    if len(result) < minimum:
        raise ValueError(f"{name} must contain at least {minimum} values")
    if any(not isfinite(value) for value in result):
        raise ValueError(f"{name} must contain only finite values")
    return result


def annualized_volatility(
    returns: Sequence[float],
    periods_per_year: int = 252,
) -> float:
    """Sample standard deviation of periodic returns, annualized by sqrt(periods)."""
    values = _validated(returns, "returns", minimum=2)
    if periods_per_year <= 0:
        raise ValueError("periods_per_year must be positive")
    mean = sum(values) / len(values)
    variance = sum((value - mean) ** 2 for value in values) / (len(values) - 1)
    return sqrt(variance) * sqrt(periods_per_year)


def sharpe_ratio(
    returns: Sequence[float],
    risk_free_rate: float = 0.0,
    periods_per_year: int = 252,
) -> float | None:
    """Annualized Sharpe ratio; returns None when excess-return volatility is zero."""
    values = _validated(returns, "returns", minimum=2)
    if not isfinite(risk_free_rate):
        raise ValueError("risk_free_rate must be finite")
    if periods_per_year <= 0:
        raise ValueError("periods_per_year must be positive")
    periodic_risk_free = risk_free_rate / periods_per_year
    excess = [value - periodic_risk_free for value in values]
    mean = sum(excess) / len(excess)
    variance = sum((value - mean) ** 2 for value in excess) / (len(excess) - 1)
    deviation = sqrt(variance)
    if deviation == 0:
        return None
    return mean / deviation * sqrt(periods_per_year)


def compound_annual_growth_rate(
    start_value: float,
    end_value: float,
    periods: int,
    periods_per_year: int = 252,
) -> float:
    """Annualized compound growth from positive start/end values."""
    if not isfinite(start_value) or not isfinite(end_value):
        raise ValueError("values must be finite")
    if start_value <= 0 or end_value <= 0:
        raise ValueError("start_value and end_value must be positive")
    if periods <= 0 or periods_per_year <= 0:
        raise ValueError("period counts must be positive")
    return (end_value / start_value) ** (periods_per_year / periods) - 1.0


def beta(
    asset_returns: Sequence[float],
    benchmark_returns: Sequence[float],
) -> float | None:
    """Estimate beta from aligned periodic returns; None if benchmark variance is zero."""
    asset = _validated(asset_returns, "asset_returns", minimum=2)
    benchmark = _validated(benchmark_returns, "benchmark_returns", minimum=2)
    if len(asset) != len(benchmark):
        raise ValueError("asset and benchmark returns must have equal lengths")
    asset_mean = sum(asset) / len(asset)
    benchmark_mean = sum(benchmark) / len(benchmark)
    covariance = sum(
        (asset_value - asset_mean) * (benchmark_value - benchmark_mean)
        for asset_value, benchmark_value in zip(asset, benchmark, strict=True)
    ) / (len(asset) - 1)
    variance = sum((value - benchmark_mean) ** 2 for value in benchmark) / (len(benchmark) - 1)
    if variance == 0:
        return None
    return covariance / variance
