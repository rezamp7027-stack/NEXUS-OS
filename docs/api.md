# NEXUS OS API

NEXUS OS exposes three Supabase Edge Functions as its initial hosted API. A FastAPI implementation is also maintained for local development or a future self-hosted runtime.

## Hosted API

Function: `nexus-api`  
Project: `zdztrcblgsfkhroupetd`  
Base URL: `https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-api`  
Deployment: ACTIVE, version 13  
Gateway: JWT verification enabled (`verify_jwt=true`)  
Runtime middleware: `@supabase/server` with `auth: "user"`.

Routes (all require a valid Supabase user access token):

- `GET /health`: authenticated service health.
- `GET /me`: verified caller identity.
- `GET /workspaces`: workspaces visible through RLS.
- `POST /workspaces`: create workspace through the authenticated `public.create_workspace(p_name,p_slug)` RPC.
- `GET /workspaces/{workspace_id}/overview`: RLS-filtered operational counts.
- `GET /workspaces/{workspace_id}/market-candles?symbol=BTCUSDT&timeframe=5m&limit=500`: workspace-authorized OHLCV history, ordered oldest to newest; allowed intervals are 1m, 5m, 10m, 30m and 1h. The response is limited to 1,000 rows.

## Market-data ingestion

Function: `nexus-ingest`  
Base URL: `https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-ingest`  
Deployment: ACTIVE, version 8  
Gateway: JWT verification enabled (`verify_jwt=true`).

It accepts `POST /workspaces/{workspace_id}/market-observations` for batches of 1–1,000 validated market observations. It verifies the caller and workspace membership with the user JWT, allows only owner/admin/analyst roles, and then performs narrowly scoped writes through the SDK's server-only `ctx.supabaseAdmin` client. It creates/updates a `data_sources` record and `ingestion_runs` audit record, upserts assets and observations idempotently, preserves source provenance, and records failed runs. The service-role key is never sent to the client.

Example request:

```bash
curl \
  -H "apikey: $SUPABASE_PUBLISHABLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_USER_ACCESS_TOKEN" \
  "https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-api/workspaces"
```

The `nexus-api` function uses `ctx.supabase` and the caller's verified identity; tenant reads and workspace provisioning remain subject to database RLS. The `nexus-ingest` function uses `ctx.supabaseAdmin` only after a user-scoped membership check. The `@supabase/server` middleware validates the user token and handles CORS. Restrict allowed origins before public browser deployment.

## Durable crypto OHLCV sync

Function: `nexus-market`  
Base URL: `https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-market`  
Deployment: ACTIVE, version 4  
Gateway: JWT verification enabled (`verify_jwt=true`).

It accepts `POST /` with `{"workspace_id":"<uuid>"}`. Only authenticated owner/admin/analyst members can start a full-universe sync. It fetches 20 USDT spot pairs from Binance Spot REST, falling back to Bybit Spot V5 per symbol/interval. It stores 1m, 5m, 30m and 1h bars, derives 10m bars from two 5m candles, and upserts each symbol's batch atomically through `nexus_upsert_market_candles`. The current history request is capped at 500 1m, 500 30m, 500 1h, 1,000 5m source candles and up to 500 derived 10m candles per symbol. Partial failures are returned explicitly rather than represented as full success.

The service-only RPC writes to `public.market_candles`. RLS permits authenticated workspace members to read their own workspace's candles; browser-side writes and authenticated RPC execution are denied. Each per-symbol sync creates an `ingestion_runs` record associated with the NEXUS multi-exchange source. The UI refreshes the selected chart from persisted Supabase history after the sync completes.

Live chart WebSocket updates are still browser-session scoped. The full-universe historical sync is user-triggered; scheduled background refresh and retention/monitoring policies are not yet enabled. See [market-data operations](market-data.md).

## Streamlit Command Center

The bilingual Streamlit UI supports email/password sign-in, sign-up, token refresh, sign-out, workspace listing/creation and role-aware workspace summaries through the hosted Edge Function. It stores access/refresh tokens only in Streamlit's per-session server-side state and never displays them.

Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `NEXUS_API_URL` in the runtime environment, then run:

```bash
pip install -e ".[ui]"
streamlit run apps/command_center.py
```

The Supabase Auth project may require email confirmation and a production SMTP provider. Keep email confirmation, redirect URLs and SMTP settings aligned with the deployed GitHub Pages origin.

## Local FastAPI runtime

Run locally with:

```bash
pip install -e ".[api,dev]"
uvicorn nexus.api.main:app --reload
```

Required server environment variables:

- `SUPABASE_URL`: project API URL.
- `SUPABASE_PUBLISHABLE_KEY`: publishable key used as the API key header.
- `ENVIRONMENT`: set to `production` to disable interactive API docs.
- `NEXUS_CORS_ORIGINS`: comma-separated exact browser origins.

The FastAPI API also avoids the service-role key. It verifies caller access tokens through Supabase Auth and forwards the same token to PostgREST.

## Deployment and verification gates

All three Edge Functions are deployed from the corresponding GitHub source and are ACTIVE with Gateway JWT verification enabled. The OHLCV RPC and its workspace/RLS grants have been smoke-tested transactionally. A real authenticated full-universe sync and browser-origin REST/WebSocket verification remain release gates. Do not send a real user token to logs, notebooks, GitHub or this chat.
