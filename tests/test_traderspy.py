from __future__ import annotations

import httpx
import pytest

from nexus.integrations.traderspy import TraderSpyClient, TraderSpyError


def test_prices_uses_bearer_auth_and_comma_separated_symbols() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("Authorization")
        return httpx.Response(200, json={"data": [{"symbol": "BTCUSDT", "price": 60000}]})

    with httpx.Client(transport=httpx.MockTransport(handler)) as http_client:
        client = TraderSpyClient("tspy_test", http_client=http_client)
        result = client.prices(["btc", "ETHUSDT"])
    assert result["data"][0]["price"] == 60000
    assert seen["auth"] == "Bearer tspy_test"
    assert "symbols=BTCUSDT%2CETHUSDT" in str(seen["url"])


def test_candles_rejects_invalid_interval() -> None:
    client = TraderSpyClient("tspy_test")
    with pytest.raises(ValueError, match="interval"):
        client.candles("BTC", interval="2h")


def test_prices_rejects_duplicate_symbols() -> None:
    client = TraderSpyClient("tspy_test")
    with pytest.raises(ValueError, match="Duplicate"):
        client.prices(["BTC", "BTCUSDT"])


def test_missing_api_key_is_reported() -> None:
    with pytest.raises(TraderSpyError, match="TRADERSPY_API_KEY"):
        TraderSpyClient("")


def test_rate_limit_is_reported_without_leaking_provider_body() -> None:
    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": "secret provider detail"})

    with httpx.Client(transport=httpx.MockTransport(handler)) as http_client:
        client = TraderSpyClient("tspy_test", http_client=http_client)
        with pytest.raises(TraderSpyError, match="rate limit"):
            client.prices(["BTC"])
