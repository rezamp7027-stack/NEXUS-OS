# NEXUS OS

**NEXUS OS** is a modular, bilingual (Persian/English) intelligence and operations platform. The initial platform foundation is deployed to the dedicated NEXUS-OS Supabase project.

## Platform responsibilities

- **GitHub** — source of truth for application code, architecture, migrations, tests and CI.
- **Supabase** — PostgreSQL, authentication, authorization, durable application data and audit trail.
- **Deepnote** — Python research, analytics, experimentation and model development.
- **Streamlit** — initial Command Center UI.

## Current implementation status

- Five ordered database migrations have been applied to the verified NEXUS-OS project.
- 20 public tables exist and all 20 have RLS enabled.
- 20 row-level policies are installed.
- Client roles are read-only by default; privileged writes are server-side.
- Workspace provisioning is exposed through an authenticated SECURITY INVOKER RPC wrapper calling a private SECURITY DEFINER function.
- The previous public execution warning on the automatic RLS event-trigger function is fixed.
- Python data contracts, provenance validation, finance metrics and model-evaluation primitives are implemented.
- A Streamlit Command Center shell and unit tests are present.
- Deepnote contains the corresponding data/analytics modules and a smoke-test notebook.
- Live Supabase integration in Deepnote is pending database credentials; do not put credentials in notebook source or Git.

## Architecture principles

1. Modular monolith first; extract services only when scale or isolation requires it.
2. PostgreSQL is the source of truth for durable operational data.
3. Notebooks are for exploration and reproducible analysis, not production orchestration.
4. Secrets never enter Git, notebooks, issue comments, logs or client-side bundles.
5. Every tenant-owned record is scoped to a workspace and protected by RLS.
6. Human approval is required for destructive, financial or externally visible actions.
7. Every external data point must retain provenance and retrieval time.
8. Client roles are read-only unless a narrowly scoped RPC is explicitly designed and tested.

## Repository layout

- apps/: application entry points and Command Center
- config/: safe, non-secret configuration
- docs/: architecture, security and operational runbook
- nexus/: Python application package
- database/migrations/: ordered Supabase SQL migrations
- notebooks/: notebook documentation and experiments
- tests/: automated tests
- .github/workflows/: CI workflows

## Local setup

1. Use Python 3.11 or later.
2. Copy .env.example to .env and configure only local development values.
3. Install: pip install -e ".[dev]"
4. For the UI: pip install -e ".[ui]"
5. Run checks: ruff check . && pytest -q
6. Launch the UI: streamlit run apps/command_center.py

## Supabase target

Project name: NEXUS-OS  
Project ref: zdztrcblgsfkhroupetd  
Region: eu-west-1

Never apply these migrations to the legacy Crash project.

## Security

Never commit .env, Supabase secret/service-role keys, access tokens, private keys, database passwords or personal data. Use publishable keys only in approved client contexts. Server-side secrets belong in managed environment variables or an approved secret store.

## Remaining production work

Configure Deepnote's PostgreSQL integration using the database connection details stored in Deepnote's encrypted integration manager; add real source connectors after reviewing licensing and rate limits; implement authenticated tenant-isolation tests; build production ingestion workers and API routes; deploy the Command Center to a trusted host; configure backups, monitoring and restore drills.
