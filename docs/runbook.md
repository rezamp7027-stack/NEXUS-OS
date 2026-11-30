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


## CSV market-data ingestion

1. Sign in to the Streamlit Command Center using a Supabase Auth account.
2. Select a workspace where the user has `owner`, `admin`, or `analyst` role.
3. Download the provided CSV template from the import panel, then populate it. Required columns: `symbol, asset_class, price, currency, observed_at, source_key, retrieved_at`. Optional provenance columns: `source_uri, license, checksum`.
4. Review accepted, rejected and duplicate row counts. The UI imports only validated rows and requires exactly one `source_key` per upload.
5. The `nexus-ingest` Edge Function verifies the JWT and workspace role, limits batches to 1,000 observations and 5 MB, then writes a data source, ingestion run, market assets and observations.
6. Confirm the ingestion run is `succeeded` and inspect the row counts. A failed run records a generic error summary; do not put secrets or raw personal data in source metadata.

The ingestion endpoint is `POST /functions/v1/nexus-ingest/workspaces/{workspace_id}/market-observations`. Do not invoke it with a service-role key from a browser. The client must send the user's access token and publishable key.
