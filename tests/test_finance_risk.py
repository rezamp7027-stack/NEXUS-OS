import pytest

from nexus.modules.finance.risk import (
    annualized_volatility,
    beta,
    compound_annual_growth_rate,
    sharpe_ratio,
)


def test_annualized_volatility_uses_sample_standard_deviation() -> None:
    result = annualized_volatility([0.01, -0.01, 0.02], periods_per_year=1)
    assert result == pytest.approx(0.0152752523)


def test_sharpe_ratio_and_zero_volatility() -> None:
    assert sharpe_ratio([0.01, 0.02, 0.03], periods_per_year=1) == pytest.approx(2.0)
    assert sharpe_ratio([0.01, 0.01], periods_per_year=1) is None


def test_cagr_and_beta() -> None:
    cagr = compound_annual_growth_rate(100, 121, periods=2, periods_per_year=1)
    assert cagr == pytest.approx(0.1)
    assert beta([0.1, 0.2, 0.0], [0.05, 0.1, 0.0]) == pytest.approx(2.0)


def test_invalid_risk_inputs_are_rejected() -> None:
    with pytest.raises(ValueError):
        annualized_volatility([0.1])
    with pytest.raises(ValueError):
        compound_annual_growth_rate(0, 100, periods=2)
    with pytest.raises(ValueError):
        beta([0.1, 0.2], [0.1])
