# TraderSpy live market-data integration

NEXUS OS includes a read-only TraderSpy REST client for supported crypto futures.
It does not place orders and does not provide XAUUSD quotes.

## Configure the credential

1. Sign in at [TraderSpy API settings](https://traderspy.app/api).
2. Create a dedicated API key for NEXUS OS. Restrict it to the app server IP if available and set a conservative daily cap.
3. Add it to the Streamlit/Deepnote server-side secrets as `TRADERSPY_API_KEY`.
4. Restart/redeploy the Streamlit app. Never commit the key, put it in a URL, or expose it to client-side code.

The app reads the key from the server environment or Streamlit Secrets. The key is read-only and must not be used for exchange trading.

## Available data

- Live crypto-futures prices: `GET /v1/market/prices`
- OHLCV candles: `GET /v1/market/candles`
- Funding/open-interest/positioning: `GET /v1/market/derivatives`
- Tracked symbols: `GET /v1/market/symbols`

Base URL: `https://api.traderspy.app`. Authentication: `Authorization: Bearer <API_KEY>`.

## Limits and safety

- The provider applies plan-specific daily and per-minute quotas; HTTP 429 is surfaced to the UI.
- Data is research-only and can be delayed, incomplete, or wrong.
- The API key grants public market-data access only. It cannot access account balances or place orders.
- TraderSpy is a crypto-futures provider. It is not a replacement for broker-specific XAUUSD BID/ASK history used by the XAUUSD backtester.
- Live data is fetched on demand and is not automatically persisted to Supabase.
