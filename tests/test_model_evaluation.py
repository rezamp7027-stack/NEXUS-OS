import pytest

from nexus.modules.ai_lab.evaluation import regression_metrics


def test_regression_metrics() -> None:
    metrics = regression_metrics([10, 20], [12, 18])
    assert metrics["mae"] == pytest.approx(2)
    assert metrics["rmse"] == pytest.approx(2)
    assert metrics["mape_percent"] == pytest.approx(15)


def test_regression_metrics_require_matching_data() -> None:
    with pytest.raises(ValueError):
        regression_metrics([1], [])
