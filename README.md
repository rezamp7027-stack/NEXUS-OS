# NEXUS OS

**NEXUS OS** is a modular, bilingual (Persian/English) intelligence and operations platform. Its foundation spans GitHub, Supabase, Deepnote and a FastAPI/Streamlit application layer.

## Platform responsibilities

- **GitHub** — source of truth for application code, SQL migrations, tests, CI and operational documentation.
- **Supabase** — PostgreSQL 17, Auth, row-level security, durable records and audit trail.
- **Deepnote** — Python research, analytics, model experiments and reproducible data-quality checks.
- **FastAPI** — authenticated application API. User access tokens are verified by Supabase Auth and forwarded to PostgREST so database RLS remains authoritative.
- **Streamlit** — bilingual, authenticated Command Center UI using Supabase Auth and the JWT-protected Edge API; local Docker packaging is included, while public hosting is still a release gate.

## Verified foundation

- Five ordered migrations are applied to the dedicated NEXUS-OS Supabase project.
- 20 public tables exist; all 20 have RLS enabled and 20 public policies are installed.
- Client roles are read-only by default; privileged database writes are not exposed as broad table grants.
- Workspace provisioning uses an authenticated SECURITY INVOKER RPC wrapper and a private SECURITY DEFINER worker.
- Supabase Security Advisor previously returned no warning-severity security issues; current informational unused-index findings are expected before workload exists and must not be blindly removed.
- Deepnote's NEXUS-SUPABASE PostgreSQL Session Pooler integration is attached. A live read-only SQL test succeeded: PostgreSQL 17.12, 20 public tables, 20 RLS-enabled tables and 20 policies.
- Deepnote notebook smoke tests passed for environment, provenance/data validation, CSV ingestion, finance metrics and model evaluation.
- A JWT-verified Supabase Edge Function `nexus-api` is deployed (version 4, using `@supabase/server` user-auth middleware) with user-scoped workspace and overview routes.
- A separate `nexus-ingest` Edge Function is deployed (version 3, using `@supabase/server` user-auth middleware) for workspace-authorized CSV market-data ingestion. It checks the caller's membership and role before using the server-only admin client to write source, ingestion-run, asset and observation records after a role check. The FastAPI implementation is also maintained for local/self-hosted runtime; valid-user-token invocation tests remain gated because no Auth users have been provisioned.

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
- `docs/`: architecture, security, API and operational runbooks
- `notebooks/`: Deepnote research notes and experiments
- `tests/`: automated tests
- `.github/workflows/`: CI workflows

## Local setup

1. Use Python 3.11 or later.
2. Copy `.env.example` to `.env` and configure local development values.
3. Install API and development dependencies: `pip install -e ".[api,dev]"`.
4. Run checks: `ruff check . && pytest -q`.
5. Start API: `uvicorn nexus.api.main:app --reload`.
6. Install UI dependencies separately: `pip install -e ".[ui]"`.
7. Launch prototype UI: `streamlit run apps/command_center.py`.

## Supabase target

Project name: NEXUS-OS  
Project ref: `zdztrcblgsfkhroupetd`  
Region: `eu-west-1`  
Dashboard: https://supabase.com/dashboard/project/zdztrcblgsfkhroupetd

Never apply these migrations to the legacy Crash project.

## API configuration

- `SUPABASE_URL`: Supabase project API URL.
- `SUPABASE_PUBLISHABLE_KEY`: publishable key used server-side as the Data API key.
- `ENVIRONMENT`: use `production` to disable interactive API docs.
- `NEXUS_CORS_ORIGINS`: comma-separated exact browser origins; do not use wildcard origins with credentials.

The `nexus-api` function uses user-scoped Supabase access and RLS, without an admin key. The separate `nexus-ingest` function uses the SDK's server-only admin context only after checking user identity, workspace membership and role. See [API documentation](docs/api.md).

## Security

Never commit `.env`, Supabase secret/service-role keys, access tokens, private keys, database passwords or personal data. Rotate any credential that is accidentally exposed. Review [security guidance](docs/security.md) and the [operational runbook](docs/runbook.md).

## Production status

The foundation is connected and smoke-tested, but NEXUS OS is **not yet production-certified or fully deployed**. Remaining gates include authenticated cross-tenant integration tests, API hosting/TLS, provider-approved market-data ingestion, a production Command Center, background jobs, monitoring, backups and restore drills. Track these in [production readiness](docs/production-readiness.md) and [roadmap](docs/roadmap.md).
