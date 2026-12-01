from __future__ import annotations

import pandas as pd
import pytest

from nexus.data.ohlc_csv import parse_ohlc_csv


def test_parse_ohlc_csv_normalizes_naive_timestamps_to_utc():
    csv = "datetime,Open,High,Low,Close\n2026-01-01 00:00:00,10,12,9,11\n"
    frame = parse_ohlc_csv(csv)
    assert frame.index.tz is not None
    assert str(frame.index.tz) == "UTC"
    assert frame.iloc[0].to_dict() == {"open": 10, "high": 12, "low": 9, "close": 11}


def test_parse_ohlc_csv_accepts_timezone_offsets_and_sorts():
    csv = (
        "timestamp,open,high,low,close\n"
        "2026-01-01T01:05:00+01:00,10,12,9,11\n"
        "2026-01-01T00:00:00Z,9,11,8,10\n"
    )
    frame = parse_ohlc_csv(csv)
    assert frame.index.is_monotonic_increasing
    assert frame.index[0] == pd.Timestamp("2026-01-01T00:00:00Z")


@pytest.mark.parametrize(
    "csv, message",
    [
        ("open,high,low,close\n10,12,9,11\n", "timestamp"),
        (
            "timestamp,open,high,low,close\n2026-01-01T00:00:00Z,10,9,11,12\n",
            "invalid high",
        ),
        (
            "timestamp,open,high,low,close\n2026-01-01T00:00:00Z,10,12,9,11\n2026-01-01T00:00:00Z,10,12,9,11\n",
            "duplicate",
        ),
    ],
)
def test_parse_ohlc_csv_rejects_invalid_input(csv, message):
    with pytest.raises(ValueError, match=message):
        parse_ohlc_csv(csv)


def test_parse_ohlc_csv_combines_separate_date_and_time_columns():
    csv = """date,time,open,high,low,close
2026-01-01,00:05:00,10,12,9,11
"""
    frame = parse_ohlc_csv(csv)
    assert frame.index[0] == pd.Timestamp("2026-01-01T00:05:00Z")
