"""Deterministic validation and deduplication for normalized market observations."""
from collections.abc import Iterable
from nexus.data.contracts import MarketObservation, QualityReport

def validate_observations(observations: Iterable[MarketObservation]) -> tuple[list[MarketObservation], QualityReport]:
    """Deduplicate by symbol/source/timestamp and return stable chronological output."""
    unique: dict[tuple[str, str, object], MarketObservation] = {}
    duplicates = 0
    for item in observations:
        key = (item.symbol.upper(), item.provenance.source_key, item.observed_at)
        if key in unique:
            duplicates += 1
            previous = unique[key]
            if item.provenance.retrieved_at > previous.provenance.retrieved_at:
                unique[key] = item
        else:
            unique[key] = item
    accepted = sorted(unique.values(), key=lambda item: (item.observed_at, item.symbol.upper(), item.provenance.source_key))
    return accepted, QualityReport(accepted=len(accepted), rejected=0, duplicates=duplicates, warnings=[])
