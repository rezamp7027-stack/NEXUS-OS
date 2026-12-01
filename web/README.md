# NEXUS OS Web Command Center

This folder is the static bilingual web client published through GitHub Pages.

## Deployment

- Repository: https://github.com/rezamp7027-stack/NEXUS-OS
- Expected site URL: https://rezamp7027-stack.github.io/NEXUS-OS/
- Workflow: \`.github/workflows/pages.yml\`
- Deployment source: GitHub Actions, artifact path \`web/\`

The workflow checks the inline JavaScript module syntax, configures GitHub Pages, uploads this directory, and deploys it.

## Runtime architecture

- Browser UI: static HTML, CSS and JavaScript.
- Authentication: Supabase Auth using the public publishable key.
- Application API: authenticated Supabase Edge Function \`nexus-api\`.
- Market ingestion: authenticated Supabase Edge Function \`nexus-ingest\`.
- Durable storage: NEXUS-OS PostgreSQL project with workspace-scoped RLS.
- Research and Python backtests: Deepnote project \`NEXUS OS\`.

Only the publishable API key is embedded in the public frontend. Never place service-role keys, database passwords, provider secrets or private tokens in this folder.

## One-time Supabase Auth configuration

In Supabase Dashboard → Authentication → URL Configuration:

1. Set Site URL to \`https://rezamp7027-stack.github.io\` (or the final custom domain).
2. Add \`https://rezamp7027-stack.github.io/NEXUS-OS/\` to Redirect URLs.
3. Save the settings.

This allows email confirmation and password recovery links to return to the Pages site. Do not add a wildcard redirect unless there is a specific, reviewed requirement.

## Current API surface

The web client uses existing authenticated routes for workspace creation, overview, data sources, ingestion history, market observations, alerts, approvals and saved strategy-lab runs. Approval decisions are currently read-only in the browser; no approve/reject mutation route is exposed by the API.

CSV ingestion accepts up to 1,000 observations per request and delegates validation, workspace authorization and atomic persistence to \`nexus-ingest\`.

## Release limitations

- GitHub Pages hosts only the browser client; it does not run Python or the FastAPI application.
- Python strategy calculations remain in the Deepnote research environment.
- No live order execution is exposed by this release.
- A newly created Supabase account must confirm its email if email confirmation is enabled.
