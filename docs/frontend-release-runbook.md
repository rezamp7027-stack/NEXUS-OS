# NEXUS OS 2.0 — Frontend release and launch runbook

This runbook applies to the React/Vite application in `web/`. The production site is a static GitHub Pages build; Supabase Edge Functions remain the authenticated backend.

## 1. Prerequisites

- Node.js 22 LTS (npm is included)
- Access to the GitHub repository
- Access to the NEXUS-OS Supabase project
- A confirmed Supabase Auth user and at least one workspace

## 2. Configure local development

From the repository root:

```bash
cd web
cp .env.example .env.local
npm install
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173/`).

The application has safe project-specific public defaults for the NEXUS-OS Supabase URL, publishable key and Edge Function URLs. Use `.env.local` only when overriding those values. Never add a Supabase secret/service-role key, database password, SMTP credential or private API token to a `VITE_*` variable.

## 3. Run the same quality gates as GitHub Actions

From `web/`:

```bash
npm run typecheck
npm run lint
npm test
npm run test:integration
npx playwright install chromium
npm run test:e2e
npm run build
npm run preview
```

The production bundle is generated in `web/dist/`. The Playwright suite runs against the local Vite server and includes responsive layout, authentication-shell, workspace-scoped API and market-chart regression coverage. E2E API responses are isolated test fixtures; they are not production market data.

## 4. Configure Supabase Auth redirects

In the Supabase Dashboard for project `zdztrcblgsfkhroupetd`:

1. Open **Authentication → URL Configuration**.
2. Set the production **Site URL** to:

   `https://rezamp7027-stack.github.io/NEXUS-OS/`

3. Add these allowed redirect URLs:
   - `https://rezamp7027-stack.github.io/NEXUS-OS/`
   - `http://localhost:5173/`

The React app uses HashRouter, so internal application routes remain under the hash and GitHub Pages does not need server-side rewrite rules. Email confirmation and password recovery must return to the application root; Supabase then restores the session from the URL.

Also configure a production SMTP provider before opening public registration. Supabase's default mailer is rate-limited and is not suitable for public production traffic. Enable leaked-password protection in **Authentication → Security and Protection**.

## 5. Configure GitHub Pages build variables

In GitHub, open **Settings → Secrets and variables → Actions → Variables** and add the following repository variables if you want to override the checked-in public defaults:

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://zdztrcblgsfkhroupetd.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The project's active `sb_publishable_...` key |
| `VITE_NEXUS_API_URL` | `https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-api` |
| `VITE_NEXUS_INGEST_URL` | `https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-ingest` |
| `VITE_NEXUS_MARKET_URL` | `https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-market` |
| `VITE_DEEPNOTE_PROJECT_URL` | `https://deepnote.com/project/20741ccb-845a-4f42-b2a9-89f9c1a99a71` |

These are public frontend settings. Do not put secrets in repository variables or in any `VITE_*` value. The Pages workflow passes these variables to the Vite production build.

## 6. Publish the React application

1. Merge the reviewed React frontend pull request into `main` only after both CI workflows pass.
2. In **Settings → Pages**, set **Build and deployment → Source** to **GitHub Actions**.
3. Push any approved frontend change to `main`, or manually start **NEXUS OS frontend quality and deployment** from the Actions tab.
4. Wait for the `quality` job to pass. It runs TypeScript, ESLint, unit/contract tests, integration contract tests, Playwright and the production build.
5. The `deploy` job runs only for a push/manual run on `main`, and publishes `web/dist`.
6. Open:

   `https://rezamp7027-stack.github.io/NEXUS-OS/`

A successful pull-request workflow is a test result, not a production deployment. Confirm the deployment job and open the URL after the merge.

## 7. Post-deployment smoke test

- Sign in with a confirmed Supabase Auth user.
- Confirm the workspace selector loads and switch between available workspaces.
- Confirm the authenticated API health indicator reports healthy.
- Open Markets, switch BTCUSDT/ETHUSDT and each supported timeframe (1m, 5m, 10m, 30m, 1h).
- Run a market-history sync only as an owner/admin/analyst, then confirm persisted candles are displayed separately from the live exchange feed.
- Import a small valid CSV and confirm the server-side result and ingestion history.
- Open strategy/backtest history and verify that the trade ledger loads.
- Verify Persian and English, mobile navigation, and the 360px / 390px / 430px / 768px / 1024px / 1440px / 1920px viewports.
- Test password recovery and email confirmation with a real mailbox.

## 8. Backend and production limitations

The current Supabase project is active. `nexus-api` is deployed as version 15, and `nexus-market` and `nexus-ingest` are active; all three require JWT verification. Version 15 of `nexus-api` includes the latest-bounded-window candle query and returns candles in chronological order. GitHub Pages deployment does not deploy Edge Functions; deploy future Edge Function changes separately after their Deno CI gate passes.

The current approval interface is read-only because the API exposes no review mutation. Do not treat this as an interactive approval workflow. Strategy and XAUUSD pages currently display persisted research runs and trade ledgers; they do not execute a browser-side backtest engine. Deepnote opens the existing research project but does not claim to run notebook cells from the frontend.

Before public production launch, complete real-user auth and cross-workspace authorization tests, custom SMTP, leaked-password protection, least-privilege Deepnote database access, market-data licensing/freshness monitoring, backup/restore drills and operational alerting. Keep live order execution disabled; the tested XAUUSD research samples have not demonstrated a robust positive edge.
