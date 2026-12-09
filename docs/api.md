# NEXUS OS API

**Supabase project:** `zdztrcblgsfkhroupetd`  
**Current hosted API model:** authenticated Supabase Edge Functions.  
**FastAPI:** maintained for local/self-hosted development; it is not currently deployed as the production Core API.

All user-facing functions below require a valid Supabase access token. Gateway JWT verification is enabled.

## 1. `nexus-api`

Base URL: `https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-api`  
Observed deployment: ACTIVE, version 15.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Authenticated service health |
| GET | `/me` | Verified caller identity |
| GET | `/workspaces` | Workspaces visible through RLS |
| POST | `/workspaces` | Provision workspace through authenticated RPC |
| GET | `/workspaces/{workspace_id}/overview` | Workspace-scoped operational counts |
| GET | `/workspaces/{workspace_id}/strategy-backtests` | Saved backtest history |
| GET | `/workspaces/{workspace_id}/strategy-backtests/{run_id}/trades` | Backtest trade ledger |
| POST | `/workspaces/{workspace_id}/strategy-backtests` | Persist validated XAUUSD M5/H1 BID/ASK backtest |
| GET | `/workspaces/{workspace_id}/strategy-lab-runs` | Strategy Lab run history |
| GET | `/workspaces/{workspace_id}/strategy-lab-runs/{run_id}/trades` | Strategy Lab trade ledger |
| POST | `/workspaces/{workspace_id}/strategy-lab-runs` | Persist Strategy Lab run and trades atomically |
| GET | `/workspaces/{workspace_id}/market-candles?symbol=BTCUSDT&timeframe=5m&limit=500` | Workspace-authorized OHLCV history |
| GET | `/workspaces/{workspace_id}/data-sources` | Registered data sources |
| GET | `/workspaces/{workspace_id}/ingestion-runs` | Ingestion history |
| GET | `/workspaces/{workspace_id}/market-observations` | Normalized market observations |
| GET | `/workspaces/{workspace_id}/alerts` | Workspace alerts |
| GET | `/workspaces/{workspace_id}/approvals` | Owner/admin approval queue |

Market-candle timeframes are `1m`, `5m`, `10m`, `30m`, and `1h`; response size is capped. Resource reads require workspace membership; approvals are restricted to owners/admins.

## 2. `nexus-ingest`

Base URL: `https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-ingest`  
Observed deployment: ACTIVE, version 8.

- `POST /workspaces/{workspace_id}/market-observations`
- Accepts batches of 1–1,000 validated observations.
- Verifies user identity and workspace membership; only owner/admin/analyst may ingest.
- Uses a server-only admin client only after authorization, with atomic/idempotent persistence and source/ingestion provenance.
- Never exposes the service-role/secret key to the caller.

## 3. `nexus-market`

Base URL: `https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-market`  
Observed deployment: ACTIVE, version 5.

- `POST /` with `{"workspace_id":"<uuid>"}` starts the authorized market sync.
- Supports 20 USDT spot pairs.
- Binance Spot is primary; Bybit Spot V5 is fallback.
- Persists 1m, 5m, 30m and 1h candles; 10m is derived from UTC-aligned 5m bars.
- Uses service-only atomic upsert after checking the caller's workspace role.
- Does not support futures, XAUUSD, FX, order placement or scheduled always-on refresh.

## 4. `nexus-intelligence`

Base URL: `https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-intelligence`  
Observed deployment: ACTIVE, version 7.

- `GET /health`
- `GET /history?workspace_id=<uuid>&symbol=BTCUSDT`
- `POST /analyze` with a workspace and supported crypto symbol.
- Runs the currently deployed crypto-market technical/fundamental analysis workflow. It is not the shared provider-independent AI Orchestrator specified for the final ecosystem.

## Authentication and security

- Browser clients use only the Supabase publishable key plus the user's access token.
- Workspace membership is checked from `workspace_members`; editable profile metadata is not an authorization source.
- Tenant reads are enforced by RLS.
- Market ingestion and candle persistence use narrowly scoped server-only privileges after role checks.
- Strategy Lab persistence now runs as SECURITY INVOKER with INSERT permissions constrained by explicit RLS policies. The policy admits only authenticated owner/admin/analyst members and requires the run creator to equal `auth.uid()`.
- Do not place access tokens, secret keys or database passwords in notebooks, logs, GitHub or this documentation.

## Private workspace file storage

Three private buckets are provisioned: `nexus-private` (50 MiB/object), `nexus-knowledge` (100 MiB/object) and `nexus-exports` (100 MiB/object). Object keys must use `<workspace-uuid>/<resource-path>`. Reads require workspace membership; uploads, updates and deletes require owner/admin/analyst membership. The policy migration is `database/migrations/20261209162058_workspace_private_storage.sql`; the two-user transactional policy test is `database/tests/workspace_storage_security.sql`.

## FastAPI local runtime

FastAPI routes currently cover health, current user, workspace list/create/overview, strategy-backtest history/trades/persistence and Strategy Lab persistence. Run locally:

```bash
pip install -e ".[api,dev]"
uvicorn nexus.api.main:app --reload
```

Required environment:
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `ENVIRONMENT`
- `NEXUS_CORS_ORIGINS`

FastAPI verifies access tokens through Supabase Auth and forwards the user's token to PostgREST. The central Operations, Mission, Decision, Telegram-linking and shared AI APIs are not implemented yet.

## Deployment and verification

Four user-facing Edge Functions are ACTIVE with gateway JWT verification enabled; `nexus-worker` is ACTIVE with gateway JWT verification disabled because it performs its own Vault-backed shared-secret authentication before privileged RPC access (live project inspection, 2026-12-09). The main CI workflow passed on 2026-12-09: [run 48348599309](https://github.com/rezamp7027-stack/NEXUS-OS/actions/runs/48348599309). The frontend Pages workflow includes TypeScript, lint, unit/integration, Playwright and production-build checks; its latest observed successful run is [47111573553](https://github.com/rezamp7027-stack/NEXUS-OS/actions/runs/47111573553). Strategy Lab and tenant-isolation SQL tests passed. A synthetic two-user test confirms cross-workspace isolation; a real second Auth account and browser JWT E2E test remain release gates.


### Workspace context

`GET /workspaces/{workspace_id}/context` returns the authenticated user's workspace role and server-derived scopes. The role is read from `workspace_members`; request body, user metadata, and client-provided scopes are never authorization inputs. Unknown roles, invalid identifiers, and membership query errors fail closed.


### Core identity and audit routes

- `GET /me` — verified Supabase Auth identity.
- `GET /workspaces/{workspace_id}/context` — trusted workspace role and server-derived scopes.
- `GET /workspaces/{workspace_id}/audit-events` — latest 200 audit records; owner/admin only.
- Workspace membership is resolved centrally from `workspace_members`; all other routes fail closed on lookup errors and non-membership.
- All error responses include stable `code`, `request_id`, and the backward-compatible `error` string. Every response includes `X-Request-ID`.


## 5. Queue & Worker

The queue lifecycle API is documented in [queue-worker.md](./queue-worker.md). Authenticated workspace routes:
- `POST /workspaces/{workspace_id}/jobs`
- `GET /workspaces/{workspace_id}/jobs`
- `GET /workspaces/{workspace_id}/jobs/{job_id}`
- `GET /workspaces/{workspace_id}/jobs/{job_id}/events`
- `POST /workspaces/{workspace_id}/jobs/{job_id}/cancel`\n- `POST /workspaces/{workspace_id}/jobs/{job_id}/retry`

The database worker processes `nexus_jobs`; the scheduled Supabase Edge Worker consumes `nexus_external_jobs` every 10 seconds through `pg_net` and Vault-backed authentication. The optional Python worker image in `Dockerfile.worker` is reserved for future heavier workloads and is not required for the currently deployed Edge Worker.
