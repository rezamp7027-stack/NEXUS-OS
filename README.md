# NEXUS OS

**NEXUS OS** is a modular, bilingual (Persian/English) intelligence and operations platform. Its foundation spans GitHub, Supabase, Deepnote and a FastAPI/Streamlit application layer.

## Platform responsibilities

- **GitHub** — source of truth for application code, SQL migrations, tests, CI and operational documentation.
- **Supabase** — PostgreSQL 17, Auth, row-level security, durable records and audit trail.
- **Deepnote** — Python research, analytics, model experiments and reproducible data-quality checks, including the five-year XAUUSD strategy lab.
- **FastAPI** — authenticated application API for local/self-hosted runtime, including strategy-lab persistence.
- **Supabase Edge Functions** — hosted authenticated API and controlled ingestion endpoints, including strategy-lab history and persistence.
- **Streamlit** — bilingual Command Center with demo and authenticated workspace modes, CSV market-data ingestion and an XAUUSD research/backtest page. [Open the hosted Command Center](https://deepnote.com/streamlit-apps/17410473-9366-47be-aecc-d4eb08f12de9). Public production launch remains a release gate.

## Verified foundation

- Fifteen ordered migrations are applied to the dedicated NEXUS-OS Supabase project.
- 25 public tables exist; all 25 have RLS enabled, including the tenant-scoped OHLCV candle history table. The strategy backtest tables and atomic persistence RPC are represented by migration 0007; migration 0008 indexes the creator foreign key.
- Client roles are read-only by default; privileged database writes are not exposed as broad table grants.
- Workspace provisioning uses an authenticated SECURITY INVOKER RPC wrapper and a private SECURITY DEFINER worker.
- Supabase Security Advisor reports two warnings: the intentionally user-scoped SECURITY DEFINER strategy-lab persistence RPC (which checks auth.uid() and owner/admin/analyst membership before atomic writes), and disabled leaked-password protection. The RLS-initplan performance warnings were resolved by migration 0011; 30 unused-index notices remain informational until real workload data exists.
- Deepnote's NEXUS-SUPABASE PostgreSQL Session Pooler integration is attached. A live read-only SQL test succeeded: PostgreSQL 17.12, 24 public tables and all 24 with RLS enabled; ten migrations are recorded.
- Deepnote full Python suite passed (22 tests across strategy, CSV parser, API validation and Streamlit UI); the corrected pilot backtest and spread sensitivity were re-run on 2026-12-01.
- GitHub Actions run [46841183948](https://github.com/rezamp7027-stack/NEXUS-OS/actions/runs/46841183948) passed Python 3.11, Python 3.13 and Deno Edge Function checks after PR #16 was merged.
- GitHub Pages run [46841183577](https://github.com/rezamp7027-stack/NEXUS-OS/actions/runs/46841183577) passed frontend regression tests, Playwright browser tests and deployed the web client after PR #16 was merged.
- Supabase Edge Function `nexus-api` is ACTIVE (version 12) with Gateway JWT verification enabled and user-scoped workspace, overview, strategy-backtest history and persistence routes.
- Supabase Edge Function `nexus-market` is ACTIVE (version 4) with JWT verification enabled. It authorizes owner/admin/analyst membership, retrieves up to 500 candles for 1m/30m/1h, up to 1,000 5m source candles and derives up to 500 10m candles for 20 USDT spot pairs from Binance/Bybit, derives 10m candles and persists idempotently through a service-role-only RPC. The authenticated UI exposes a full-market sync action.
- Supabase Edge Function `nexus-ingest` is ACTIVE (version 8) with Gateway JWT verification enabled. It normalizes both full gateway and function-relative routes, checks caller membership and role, then delegates all durable ingestion writes to an atomic database RPC restricted to `service_role`.
- Edge Function deployments were made from the matching GitHub source files. `supabase/config.toml` now keeps `verify_jwt = true` for both user-authenticated functions, matching deployed configuration.
- Market CSV ingestion uses migration `0006_atomic_market_ingestion`: asset and observation writes execute in one database transaction; on failure, those writes roll back and the ingestion run is retained as failed.
- The Deepnote Command Center source is synchronized with `apps/command_center.py`; its hosted project reads deployment values from Streamlit Secrets or environment variables. The hosted app's project machine is currently stopped, so the public Streamlit endpoint is unavailable until the machine is started.

## Architecture principles

1. Modular monolith first; extract services only when scale or isolation requires it.
2. PostgreSQL is the source of truth for durable operational data.
3. Notebooks are for exploration and reproducible analysis, not production orchestration.
4. Secrets never enter Git, notebooks, issue comments, logs or client-side bundles.
5. Every tenant-owned record is scoped to a workspace and protected by RLS.
6. Human approval is required for destructive, financial or externally visible actions.
7. Every external data point must retain provenance, retrieval time, source identity and license context.
8. Browser clients use only a publishable key; the service-role/secret key must remain server-side.

## Repository layout

- `apps/`: application entry points and Command Center
- `nexus/api/`: FastAPI routes and authentication boundary
- `nexus/core/`: settings, health and action policy
- `nexus/data/`: contracts, validation and ingestion
- `nexus/modules/`: finance, BI, research and AI/ML domains
- `database/migrations/`: ordered Supabase SQL migrations
- `supabase/functions/`: deployed Edge Function source
- `docs/`: architecture, security, API and operational runbooks
- `notebooks/`: Deepnote research notes and experiments
- `tests/`: automated tests
- `.github/workflows/`: CI workflows

## Local setup

1. Use Python 3.11 or later.
2. Copy `.env.example` to `.env` and configure local development values.
3. Install API and development dependencies: `pip install -e ".[api,dev,ui]"`.
4. Run checks: `ruff check . && pytest -q`. Latest CI run 163 passed on Python 3.11, Python 3.13 and Deno.
5. Start API: `uvicorn nexus.api.main:app --reload`.
6. Install UI dependencies separately: `pip install -e ".[ui]"`.
7. Launch the Command Center prototype: `streamlit run apps/command_center.py`.

## Supabase target

Project name: NEXUS-OS  
Project ref: `zdztrcblgsfkhroupetd`  
Region: `eu-west-1`  
Dashboard: https://supabase.com/dashboard/project/zdztrcblgsfkhroupetd

Never apply these migrations to the legacy Crash project.

## API configuration

- `SUPABASE_URL`: Supabase project API URL.
- `SUPABASE_PUBLISHABLE_KEY`: publishable key used as the Data API key.
- `ENVIRONMENT`: use `production` to disable interactive API docs.
- `NEXUS_CORS_ORIGINS`: comma-separated exact browser origins; do not use wildcard origins with credentials.

The `nexus-api` function uses user-scoped Supabase access and RLS. The separate `nexus-ingest` function uses the SDK's server-only admin context only after checking user identity, workspace membership and role. Both deployed functions currently require Gateway JWT verification. See [API documentation](docs/api.md).

## Security

Never commit `.env`, Supabase secret/service-role keys, access tokens, private keys, database passwords or personal data. Rotate any credential that is accidentally exposed. Review [security guidance](docs/security.md) and the [operational runbook](docs/runbook.md).

## XAUUSD strategy research status\n\n- Five M5 strategy families and a past-only adaptive selector have been evaluated on the 2021–2025 sample. No candidate has demonstrated a robust positive edge; the adaptive selector remains negative over the full sample.\n- A small parameter grid was trained on 2021–2023, validated on 2024 and held out on 2025. The in-sample winner failed both later periods.\n- Strategy-lab run/trade tables and an authenticated atomic persistence RPC are available in Supabase; FastAPI and the deployed `nexus-api` Edge Function expose strategy-lab save/history routes.\n- Do not enable live trading. Methodology, results and assumptions: [XAUUSD Strategy Lab](docs/research/xauusd-strategy-lab.md).\n\n## Production status

The connected foundation, authenticated API/ingestion services and web client are deployed as an MVP, but NEXUS OS is **not production-certified or ready for general public use**. The tested XAUUSD rule set currently has negative expectancy on the limited pilot sample and must not be used for live trading. One confirmed Auth user, one workspace and one membership now exist; real-user end-to-end flows and a positive CSV ingestion are still unverified. Remaining gates include Supabase Auth redirect/SMTP hardening, provider-approved market-data ingestion, background jobs, least-privilege analytics access, monitoring, backups and restore drills. The hosted Deepnote Streamlit app is currently unavailable because its project machine is stopped. Track these in [production readiness](docs/production-readiness.md) and [roadmap](docs/roadmap.md).


## React frontend (NEXUS OS 2.0)

The React/Vite client lives in `web/`. Local development, environment configuration, Supabase Auth redirects, quality checks and GitHub Pages publication steps are documented in [the frontend release runbook](docs/frontend-release-runbook.md).

## Live crypto market data

The Markets page uses Binance Spot public REST/WebSocket as its primary feed and Bybit Spot as a secondary fallback. It supports 20 major USDT spot pairs and 1m, 5m, 10m, 30m and 1h chart intervals. The 10m interval is derived from two UTC-aligned 5m candles; it is not misrepresented as a native exchange interval. The chart includes candles, volume, EMA 20/50 overlays, RSI 14 and MACD histogram readout. Provider records and the 20-asset universe are registered in the active workspace. The platform now supports durable full-universe OHLCV history in a workspace-scoped, RLS-protected table through an authenticated Edge Function; candle rows are populated when an authorized user runs the first full-market sync. Live WebSocket updates remain browser-session scoped; scheduled background refresh, freshness monitoring and provider licensing review remain production gates. See [market data documentation](docs/market-data.md).

## Web Command Center

- **Static web client:** `web/index.html`, bilingual Persian/English, responsive dashboard, Supabase Auth, workspace management, live crypto market terminal (20 USDT spot pairs; 1m/5m/10m/30m/1h), candlestick/volume/EMA/RSI/MACD charting, market observations, CSV ingestion, alerts, approvals and saved strategy-lab history.
- **Hosting:** GitHub Pages deployment workflow at `.github/workflows/pages.yml`; expected URL: https://rezamp7027-stack.github.io/NEXUS-OS/.
- **Runtime:** browser client calls the existing authenticated `nexus-api` and `nexus-ingest` Edge Functions. Only the Supabase publishable key is public; no service-role credentials are shipped to the browser.
- **Auth setup:** configure the GitHub Pages URL in Supabase Authentication → URL Configuration as documented in `web/README.md`.
- **Research:** Python strategy computation remains in Deepnote; the website displays saved runs and links to the research workspace.
