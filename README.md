# NEXUS OS

NEXUS OS is a bilingual (Persian/English) intelligence and operations platform. Its current foundation combines a React/Vite web client, Supabase PostgreSQL/Auth, authenticated Supabase Edge Functions, a local FastAPI runtime, a Streamlit Command Center, and Deepnote research.

## System of record

- **GitHub:** application source, SQL migrations, tests, CI and operational documentation.
- **Supabase:** PostgreSQL 17.12, Auth, RLS, durable records, audit data and hosted Edge Functions.
- **Deepnote:** reproducible research, Python analytics, model experiments and data-quality work. It is not the production API or always-on worker.
- **Web:** React 19 + TypeScript + Vite, Tailwind, Framer Motion, Zustand and Lightweight Charts.
- **Hosted API today:** four Supabase Edge Functions. FastAPI is maintained in the repository for local/self-hosted use; it is not currently deployed as the production API.
- **Streamlit:** separate bilingual Command Center project. Its Deepnote machine is currently stopped, so the hosted app is unavailable until intentionally started.

## Verified state — 2026-12-08

- GitHub repository: [rezamp7027-stack/NEXUS-OS](https://github.com/rezamp7027-stack/NEXUS-OS), default branch `main`. Latest observed main commit: `66dd0184cc2ef29be02cb136f4348eb1cc9c2dbd`.
- Latest observed GitHub CI run [48049778010](https://github.com/rezamp7027-stack/NEXUS-OS/actions/runs/48049778010) completed successfully after PR #18 was merged. The latest observed Pages workflow [47111573553](https://github.com/rezamp7027-stack/NEXUS-OS/actions/runs/47111573553) also completed successfully.
- Supabase project `zdztrcblgsfkhroupetd` is ACTIVE in `eu-west-1`, PostgreSQL 17.12.
- The live database has **27 public tables; all 27 have RLS enabled**. It contains 19 applied migrations as of this audit and two workspace records belonging to the single confirmed Auth user.
- Active JWT-protected Edge Functions: `nexus-api` v15, `nexus-ingest` v8, `nexus-market` v5 and `nexus-intelligence` v7.
- Strategy backtest and Strategy Lab persistence exist. Migration `20261208111717_strategy_lab_invoker_security.sql` moves Strategy Lab persistence to SECURITY INVOKER with role-scoped INSERT grants and RLS policies. An authenticated owner-role SQL smoke test succeeded inside a rolled-back transaction.
- Supabase Security Advisor currently reports the leaked-password protection warning. The prior authenticated SECURITY DEFINER warning for Strategy Lab persistence was cleared by the security migration.
- Deepnote project [NEXUS OS](https://deepnote.com/project/20741ccb-845a-4f42-b2a9-89f9c1a99a71) has a PostgreSQL integration named `NEXUS-SUPABASE` and an extensive research notebook. The latest observed run (2026-12-01) completed successfully; that means the notebook executed, not that the tested strategies are profitable.
- XAUUSD research results in Deepnote show negative expectancy for the tested variants. Keep live trading disabled.

## Repository layout

- `web/`: React/Vite web client and browser tests.
- `nexus/api/`: FastAPI local/self-hosted API.
- `nexus/core/`: settings, health and policy helpers.
- `nexus/data/`: market-data contracts, validation and ingestion.
- `nexus/modules/`: finance, business metrics, AI evaluation and XAUUSD research.
- `supabase/functions/`: deployed Edge Function source.
- `database/migrations/`: versioned SQL migrations.
- `database/tests/`: SQL security and ingestion tests.
- `docs/`: architecture, API, market-data, security and operations documentation.
- `deepnote/` and the connected Deepnote project: research artifacts and experiments.
- `tests/`: Python unit and integration tests.
- `.github/workflows/`: CI and Pages deployment.

## Local setup

1. Use Python 3.11 or later.
2. Copy `.env.example` to `.env`; use only local/development credentials.
3. Install API, UI and development dependencies:

   ```bash
   pip install -e ".[api,dev,ui]"
   ```

4. Run Python checks:

   ```bash
   ruff check .
   pytest -q
   ```

5. Run the local FastAPI service:

   ```bash
   uvicorn nexus.api.main:app --reload
   ```

6. For the legacy/standalone Streamlit entry point:

   ```bash
   streamlit run apps/command_center.py
   ```

7. For the React client:

   ```bash
   cd web
   npm ci
   npm run build
   npm test
   ```

## Supabase target

- Project: `NEXUS-OS`
- Project ref: `zdztrcblgsfkhroupetd`
- Region: `eu-west-1`
- Dashboard: https://supabase.com/dashboard/project/zdztrcblgsfkhroupetd

Do not apply NEXUS migrations to the separate legacy `Crash` project.

## Security rules

- Browser code may contain only the Supabase publishable key. Never expose a secret/service-role key, database password or private provider token.
- Tenant-owned tables must keep RLS enabled. Workspace authorization must use `workspace_members`, never editable profile metadata.
- Privileged writes must be narrowly scoped, validated and auditable.
- Destructive, financial and externally visible operations require explicit approval.
- Never store raw Telegram link tokens; store only one-way hashes with short expiry and one-time consumption.
- Keep production, staging and development credentials separate.

## Current gaps before BLACKOPPS

The existing platform is an MVP foundation, not the completed ecosystem in the master specification. Shared Telegram identity linking, the central Operation Engine, durable job queue/worker, mission and decision APIs, provider-independent AI orchestration, semantic memory, private object-storage policies, production FastAPI hosting, monitoring and restore drills are not yet complete. See [the technical audit](docs/technical-audit-2026-12-08.md) and [production readiness](docs/production-readiness.md).

## Trading status

Crypto market support currently covers 20 USDT spot pairs via Binance Spot with Bybit Spot fallback; it does not cover crypto futures or XAUUSD live quotes. The 10m interval is derived from UTC-aligned 5m candles. XAUUSD strategy research is experimental and the tested variants have negative expectancy. Do not enable live trading or interpret a successful notebook run as evidence of a tradable edge. See [market-data documentation](docs/market-data.md) and [XAUUSD research specification](docs/xauusd-liquidity-pinbar.md).
