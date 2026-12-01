"""Read-only client for TraderSpy's crypto-futures market data API.

The API key must be supplied from a server-side environment variable or secret
store. Never put it in browser code, source control, or a URL.
"""
from __future__ import annotations

import os
from typing import Any
from urllib.parse import urljoin

import httpx

DEFAULT_BASE_URL = "https://api.traderspy.app"


class TraderSpyError(RuntimeError):
    """Sanitized TraderSpy API error."""


class TraderSpyClient:
    """Small synchronous client for TraderSpy's read-only REST API."""

    def __init__(
        self,
        api_key: str | None = None,
        *,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = 12.0,
        http_client: httpx.Client | None = None,
    ) -> None:
        self.api_key = (api_key or os.getenv("TRADERSPY_API_KEY", "")).strip()
        if not self.api_key:
            raise TraderSpyError("TRADERSPY_API_KEY is not configured.")
        self.base_url = base_url.rstrip("/") + "/"
        self.timeout = timeout
        self.http_client = http_client

    def _get(self, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        url = urljoin(self.base_url, path.lstrip("/"))
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Accept": "application/json",
        }
        try:
            if self.http_client is not None:
                response = self.http_client.get(
                    url, headers=headers, params=params, timeout=self.timeout
                )
            else:
                response = httpx.get(
                    url, headers=headers, params=params, timeout=self.timeout
                )
        except httpx.HTTPError as exc:
            raise TraderSpyError("TraderSpy could not be reached.") from exc

        if response.status_code == 401:
            raise TraderSpyError("TraderSpy rejected the API key. Check or rotate it.")
        if response.status_code == 403:
            raise TraderSpyError("TraderSpy denied this API request or endpoint.")
        if response.status_code == 429:
            raise TraderSpyError("TraderSpy rate limit reached. Retry after the limit resets.")
        if response.status_code >= 500:
            raise TraderSpyError("TraderSpy is temporarily unavailable.")
        if response.status_code >= 400:
            raise TraderSpyError(f"TraderSpy request failed (HTTP {response.status_code}).")
        try:
            payload = response.json()
        except ValueError as exc:
            raise TraderSpyError("TraderSpy returned invalid JSON.") from exc
        if not isinstance(payload, dict):
            raise TraderSpyError("TraderSpy returned an unexpected response.")
        return payload

    def prices(self, symbols: list[str]) -> dict[str, Any]:
        normalized = _normalize_symbols(symbols, maximum=20)
        return self._get("/v1/market/prices", {"symbols": ",".join(normalized)})

    def candles(
        self, symbol: str, *, interval: str = "1h", limit: int = 200
    ) -> dict[str, Any]:
        normalized = _normalize_symbols([symbol], maximum=1)[0]
        if interval not in {"1m", "5m", "15m", "1h", "4h", "1d"}:
            raise ValueError("Unsupported TraderSpy candle interval.")
        if not 1 <= limit <= 500:
            raise ValueError("Candle limit must be between 1 and 500.")
        return self._get(
            "/v1/market/candles",
            {"symbol": normalized, "interval": interval, "limit": limit},
        )

    def derivatives(self, symbols: list[str]) -> dict[str, Any]:
        normalized = _normalize_symbols(symbols, maximum=5)
        return self._get("/v1/market/derivatives", {"symbols": ",".join(normalized)})

    def tracked_symbols(self) -> dict[str, Any]:
        return self._get("/v1/market/symbols")


def _normalize_symbols(symbols: list[str], *, maximum: int) -> list[str]:
    if not symbols or len(symbols) > maximum:
        raise ValueError(f"Provide between 1 and {maximum} symbols.")
    normalized = [str(symbol).strip().upper() for symbol in symbols]
    if any(not symbol or len(symbol) > 30 for symbol in normalized):
        raise ValueError("One or more symbols are invalid.")
    normalized = [
        symbol if symbol.endswith("USDT") else f"{symbol}USDT"
        for symbol in normalized
    ]
    if len(set(normalized)) != len(normalized):
        raise ValueError("Duplicate symbols are not allowed.")
    return normalized
