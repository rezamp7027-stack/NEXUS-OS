from datetime import UTC, datetime
from decimal import Decimal

import pytest
from pydantic import ValidationError

from nexus.data.contracts import AssetClass, DataProvenance, MarketObservation
from nexus.data.validation import validate_observations


def observation(retrieved_second: int) -> MarketObservation:
    return MarketObservation(
        symbol="BTC-USD",
        asset_class=AssetClass.CRYPTO,
        price=Decimal("65000"),
        currency="USD",
        observed_at=datetime(2026, 1, 1, tzinfo=UTC),
        provenance=DataProvenance(
            source_key="test-feed",
            retrieved_at=datetime(2026, 1, 1, 0, 0, retrieved_second, tzinfo=UTC),
        ),
    )


def test_deduplicates_and_keeps_latest_retrieval() -> None:
    result, report = validate_observations([observation(1), observation(2)])
    assert len(result) == 1
    assert report.accepted == 1
    assert report.duplicates == 1
    assert result[0].provenance.retrieved_at.second == 2


def test_rejects_naive_timestamps() -> None:
    with pytest.raises(ValidationError):
        MarketObservation(
            symbol="BTC-USD",
            asset_class=AssetClass.CRYPTO,
            price=Decimal("1"),
            currency="USD",
            observed_at=datetime(2026, 1, 1),
            provenance=DataProvenance(
                source_key="test-feed",
                retrieved_at=datetime(2026, 1, 1, tzinfo=UTC),
            ),
        )
