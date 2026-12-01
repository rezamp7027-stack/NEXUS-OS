from collections.abc import Iterable

from nexus.data.contracts import MarketObservation, QualityReport


def validate_observations(observations: Iterable[MarketObservation]):
    unique = {}
    duplicates = 0
    for item in observations:
        key = (item.symbol.upper(), item.provenance.source_key, item.observed_at)
        if key in unique:
            duplicates += 1
            if item.provenance.retrieved_at > unique[key].provenance.retrieved_at:
                unique[key] = item
        else:
            unique[key] = item
    accepted = sorted(
        unique.values(), key=lambda x: (x.observed_at, x.symbol.upper(), x.provenance.source_key)
    )
    return accepted, QualityReport(
        accepted=len(accepted), rejected=0, duplicates=duplicates, warnings=[]
    )
