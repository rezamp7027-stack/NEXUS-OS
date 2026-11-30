import pytest

from nexus.modules.finance.returns import maximum_drawdown, simple_returns


def test_simple_returns() -> None:
    assert simple_returns([100, 110, 99]) == pytest.approx([0.1, -0.1])


def test_maximum_drawdown() -> None:
    assert maximum_drawdown([100, 120, 90, 110]) == pytest.approx(-0.25)


def test_non_positive_prices_are_rejected() -> None:
    with pytest.raises(ValueError):
        simple_returns([0, 10])
