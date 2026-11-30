from nexus.data.csv_ingest import parse_market_csv


def test_parse_market_csv_and_report_invalid_rows() -> None:
    content = """symbol,asset_class,price,currency,observed_at,source_key,retrieved_at
BTC-USD,crypto,65000,USD,2026-01-01T00:00:00Z,feed-a,2026-01-01T00:01:00Z
BAD,crypto,not-a-price,USD,2026-01-01T00:00:00Z,feed-a,2026-01-01T00:01:00Z
"""
    observations, report = parse_market_csv(content)
    assert len(observations) == 1
    assert report.accepted == 1
    assert report.rejected == 1
    assert report.duplicates == 0


def test_parse_market_csv_requires_schema() -> None:
    try:
        parse_market_csv("symbol,price\nBTC,1\n")
    except ValueError as error:
        assert "missing required columns" in str(error)
    else:
        raise AssertionError("missing columns should fail")
