# NEXUS OS

**NEXUS OS** is a modular, bilingual (Persian/English) intelligence and operations platform.

## Platform responsibilities

- **GitHub** — source of truth for code, architecture, migrations, tests and CI.
- **Supabase** — PostgreSQL, authentication, authorization, durable application data and audit trail.
- **Deepnote** — Python research, analytics, experimentation and model development.

## Architecture principles

1. Modular monolith first; extract services only when scale or isolation requires it.
2. PostgreSQL is the source of truth for durable operational data.
3. Notebooks are for exploration and reproducible analysis, not production orchestration.
4. Secrets never enter Git, notebooks, logs or client-side bundles.
5. Every tenant-owned record is scoped to a workspace and protected by RLS.
6. Human approval is required for destructive, financial or externally visible actions.
7. All integrations must be observable, least-privilege and replaceable.

## Repository layout

```text
apps/                 Application entry points
config/               Safe, non-secret configuration
docs/                 Architecture and operating procedures
nexus/                Core Python package
  core/               Settings, logging, errors and contracts
  data/               Data contracts and validation
  modules/            Finance, business, research and AI modules
  integrations/       External service adapters
  agents/             Agent interfaces and policy gates
database/
  migrations/         Versioned Supabase SQL migrations
notebooks/            Notebook documentation and experiments
scripts/              Local developer utilities
tests/                Automated tests
.github/workflows/    CI workflows
```

## Initial setup

1. Copy `.env.example` to `.env` and provide local credentials.
2. Install Python 3.11+ and the project in editable mode: `pip install -e ".[dev]"`.
3. Run checks: `pytest` and `ruff check .`.
4. Apply database migrations only to the confirmed NEXUS OS Supabase project.

## Security

Never commit `.env`, Supabase service-role/secret keys, access tokens, private keys, database passwords or personal data. Use Supabase publishable keys only in approved client contexts. Server-side secrets belong in managed environment variables.

## Project status

Foundation scaffold. Production integrations, authentication flows, scheduled jobs and AI agents are not yet enabled.
