"""Strict CSV parsing for broker OHLC exports used by research backtests."""

from __future__ import annotations

from io import BytesIO, StringIO

import numpy as np
import pandas as pd

MAX_OHLC_UPLOAD_BYTES = 50 * 1024 * 1024


def parse_ohlc_csv(content: bytes | str) -> pd.DataFrame:
    """Parse UTC OHLC candles from a broker CSV export.

    Naive timestamps are explicitly interpreted as UTC. Accepted timestamp
    headers are timestamp, datetime, time, date_time, or date. A separate
    date + time pair is also supported.
    """
    if isinstance(content, bytes):
        if len(content) > MAX_OHLC_UPLOAD_BYTES:
            raise ValueError("OHLC CSV exceeds the 50 MB upload limit")
        stream = BytesIO(content)
    else:
        if len(content.encode("utf-8")) > MAX_OHLC_UPLOAD_BYTES:
            raise ValueError("OHLC CSV exceeds the 50 MB upload limit")
        stream = StringIO(content)

    try:
        frame = pd.read_csv(stream, encoding="utf-8-sig")
    except (UnicodeDecodeError, pd.errors.ParserError) as exc:
        raise ValueError("OHLC CSV could not be decoded or parsed") from exc
    if frame.empty:
        raise ValueError("OHLC CSV contains no candle rows")

    normalized = {
        str(column)
        .strip()
        .lstrip("\ufeff")
        .lower()
        .replace(" ", "_")
        .replace("-", "_"): column
        for column in frame.columns
    }
    if "date" in normalized and "time" in normalized:
        timestamps = (
            frame[normalized["date"]].astype(str).str.strip()
            + " "
            + frame[normalized["time"]].astype(str).str.strip()
        )
    else:
        timestamp_column = next(
            (
                normalized[name]
                for name in ("timestamp", "datetime", "date_time", "time", "date")
                if name in normalized
            ),
            None,
        )
        if timestamp_column is None:
            raise ValueError("OHLC CSV requires a timestamp/datetime/time column")
        timestamps = frame[timestamp_column]

    aliases = {"open": "open", "high": "high", "low": "low", "close": "close"}
    missing = [key for key in aliases if key not in normalized]
    if missing:
        raise ValueError(f"OHLC CSV missing columns: {', '.join(missing)}")

    index = pd.to_datetime(timestamps, utc=True, errors="coerce")
    if index.isna().any():
        raise ValueError("OHLC CSV contains invalid timestamps")

    result = pd.DataFrame(
        {
            key: pd.to_numeric(frame[normalized[column]], errors="coerce").to_numpy()
            for key, column in aliases.items()
        },
        index=pd.DatetimeIndex(index, name="timestamp"),
    )
    values = result.to_numpy(dtype=float)
    if not np.isfinite(values).all():
        raise ValueError("OHLC CSV contains missing or non-finite prices")
    if result.index.has_duplicates:
        raise ValueError("OHLC CSV contains duplicate timestamps")
    result = result.sort_index()
    if (result["high"] < result[["open", "close", "low"]].max(axis=1)).any():
        raise ValueError("OHLC CSV contains invalid high values")
    if (result["low"] > result[["open", "close", "high"]].min(axis=1)).any():
        raise ValueError("OHLC CSV contains invalid low values")
    if (result <= 0).any().any():
        raise ValueError("OHLC prices must be positive")
    return result
