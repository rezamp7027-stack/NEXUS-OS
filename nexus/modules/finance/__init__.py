"""Financial intelligence module; no trading or money movement capabilities."""

from nexus.modules.finance.returns import maximum_drawdown, simple_returns
from nexus.modules.finance.risk import (
    annualized_volatility,
    beta,
    compound_annual_growth_rate,
    sharpe_ratio,
)

__all__ = [
    "annualized_volatility",
    "beta",
    "compound_annual_growth_rate",
    "maximum_drawdown",
    "sharpe_ratio",
    "simple_returns",
]
