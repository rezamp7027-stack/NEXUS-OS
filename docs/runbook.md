# NEXUS OS operational runbook

## Environments
- development: local development and Deepnote experiments.
- test: CI and isolated database tests.
- production: trusted hosted runtime only.

## Secrets
- Never store credentials in Git, notebooks, issue comments, or logs.
- Store SUPABASE_SECRET_KEY only in a managed server-side secret store.
- Browser applications may use only the publishable key and must rely on RLS.
- Rotate any credential that is accidentally exposed.

## Database
- Apply ordered migrations only to the verified NEXUS-OS project.
- Verify migration history, RLS status, grants, and Supabase issues after every DDL change.
- Client roles are read-only by default. Write paths must be added as narrowly scoped RPCs or trusted workers.

## Data quality
- Normalize timestamps to UTC.
- Retain source identity, retrieval time, and provenance.
- Deduplicate deterministically.
- Never present stale or unverified market data as live.

## Agents and automation
- Read-only actions may run without approval.
- Sensitive, irreversible, financial, and externally visible actions require human approval.
- Enforce per-run time, token, and cost budgets.
