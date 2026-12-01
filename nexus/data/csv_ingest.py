"""CSV ingestion for normalized market-observation exports."""

import csv
from datetime import datetime
from decimal import Decimal, InvalidOperation
from io import StringIO

from pydantic import ValidationError

from nexus.data.contracts import (
    AssetClass,
    DataProvenance,
    MarketObservation,
    QualityReport,
)
from nexus.data.validation import validate_observations


def _parse_datetime(value: str) -> datetime:
    normalized = value.strip().replace("Z", "+00:00")
    return datetime.fromisoformat(normalized)


def parse_market_csv(content: str) -> tuple[list[MarketObservation], QualityReport]:
    """Parse CSV rows, reject malformed rows, and deduplicate accepted observations.

    Required columns: symbol, asset_class, price, currency, observed_at,
    source_key, retrieved_at. Optional: source_uri, license, checksum.
    """
    reader = csv.DictReader(StringIO(content))
    required = {
        "symbol",
        "asset_class",
        "price",
        "currency",
        "observed_at",
        "source_key",
        "retrieved_at",
    }
    missing = required.difference(reader.fieldnames or [])
    if missing:
        raise ValueError(f"CSV is missing required columns: {', '.join(sorted(missing))}")

    parsed: list[MarketObservation] = []
    warnings: list[str] = []
    rejected = 0

    for line_number, row in enumerate(reader, start=2):
        try:
            observation = MarketObservation(
                symbol=(row.get("symbol") or "").strip().upper(),
                asset_class=AssetClass((row.get("asset_class") or "").strip().lower()),
                price=Decimal((row.get("price") or "").strip()),
                currency=(row.get("currency") or "").strip().upper(),
                observed_at=_parse_datetime(row.get("observed_at") or ""),
                provenance=DataProvenance(
                    source_key=(row.get("source_key") or "").strip(),
                    retrieved_at=_parse_datetime(row.get("retrieved_at") or ""),
                    source_uri=(row.get("source_uri") or "").strip() or None,
                    license=(row.get("license") or "").strip() or None,
                    checksum=(row.get("checksum") or "").strip() or None,
                ),
            )
            parsed.append(observation)
        except (ValueError, InvalidOperation, ValidationError):
            rejected += 1
            warnings.append(f"row {line_number}: invalid market observation")

    accepted, quality = validate_observations(parsed)
    return accepted, QualityReport(
        accepted=quality.accepted,
        rejected=rejected,
        duplicates=quality.duplicates,
        warnings=warnings,
    )
