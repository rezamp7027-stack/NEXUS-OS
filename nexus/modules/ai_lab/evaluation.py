"""Transparent baseline regression metrics for model evaluation."""
from collections.abc import Sequence
from math import sqrt


def regression_metrics(actual: Sequence[float], predicted: Sequence[float]) -> dict[str, float]:
    if not actual or len(actual) != len(predicted):
        raise ValueError("actual and predicted must be non-empty and have equal length")
    errors = [float(p) - float(a) for a, p in zip(actual, predicted, strict=True)]
    mae = sum(abs(error) for error in errors) / len(errors)
    rmse = sqrt(sum(error * error for error in errors) / len(errors))
    nonzero = [
        (float(a), abs(error))
        for a, error in zip(actual, errors, strict=True)
        if float(a) != 0
    ]
    mape = (
        sum(error / abs(value) for value, error in nonzero) / len(nonzero) * 100
        if nonzero
        else 0.0
    )
    return {"mae": mae, "rmse": rmse, "mape_percent": mape}
