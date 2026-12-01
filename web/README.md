# NEXUS OS Web Command Center

A bilingual Persian/English enterprise operations interface for NEXUS OS.

## Frontend

- index.html: accessible application shell and authentication entry point.
- styles.css: responsive enterprise design system for desktop, tablet and mobile.
- app.js: Supabase authentication, workspace navigation, API integration, dashboards, market tables, alerts, strategy results and CSV upload.
- core.js: CSV parsing, strict client-side validation and safe text/CSV helpers.
- tests/: Node regression tests and Playwright browser-level tests.

## Deployment

- Repository: https://github.com/rezamp7027-stack/NEXUS-OS
- Expected site URL: https://rezamp7027-stack.github.io/NEXUS-OS/
- Workflow: .github/workflows/pages.yml
- Deployment source: GitHub Actions, artifact path web/

The workflow validates JavaScript, runs unit/contract tests, launches Chromium-based browser tests, validates the HTML shell, and deploys the static web client only after all quality checks pass.

## Runtime architecture

- Browser UI: static HTML, CSS and JavaScript.
- Authentication: Supabase Auth using the public publishable key.
- Application API: authenticated Supabase Edge Function nexus-api.
- Market ingestion: authenticated Supabase Edge Function nexus-ingest.
- Durable storage: NEXUS-OS PostgreSQL project with workspace-scoped RLS.
- Research and Python backtests: Deepnote project NEXUS OS.

Only the publishable API key is embedded in the public frontend. Never place service-role keys, database passwords, provider secrets or private tokens in this folder.

## One-time Supabase Auth configuration

In Supabase Dashboard → Authentication → URL Configuration:

1. Set Site URL to https://rezamp7027-stack.github.io (or the final custom domain).
2. Add https://rezamp7027-stack.github.io/NEXUS-OS/ to Redirect URLs.
3. Save the settings.

This allows email confirmation and password recovery links to return to the Pages site. Do not add a wildcard redirect unless there is a specific, reviewed requirement.\n\nEmail delivery: hosted Supabase projects use a restricted default mailer that only sends to addresses belonging to the project organization team. For public registration and password recovery to arbitrary users, configure a custom SMTP provider under Authentication → SMTP. The built-in mailer is rate-limited and is not suitable for production delivery. See https://supabase.com/docs/guides/auth/auth-smtp.

## Test locally

From the web directory, run npm install, npm test, npx playwright install chromium, npm run test:e2e, then python3 -m http.server 4173. Open http://localhost:4173.

## Connected API surface

The web client uses authenticated routes for workspace creation, overview, data sources, ingestion history, market observations, alerts, approvals and saved strategy-lab runs. Approval decisions are intentionally read-only because the hosted API does not expose an approve/reject mutation route.

CSV ingestion accepts up to 1,000 observations and 5 MB per request. The browser validates the file for usability; nexus-ingest independently validates, authorizes workspace access and persists the data atomically.

## Release boundaries

- GitHub Pages hosts only the browser client; it does not run Python or the FastAPI application.
- Python strategy calculations remain in the Deepnote research environment.
- No live order execution is exposed by this release.
- Workspace records are loaded through authenticated APIs and protected by database RLS.
