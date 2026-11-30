# NEXUS OS API

NEXUS OS exposes a JWT-protected Supabase Edge Function as its initial hosted API. A FastAPI implementation is also maintained for local development or a future self-hosted runtime.

## Hosted API

Function: `nexus-api`  
Project: `zdztrcblgsfkhroupetd`  
Base URL: `https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-api`  
Gateway JWT verification: enabled (`verify_jwt=true`).

Routes (all require a valid Supabase user access token):

- `GET /health`: authenticated service health.
- `GET /me`: verified caller identity.
- `GET /workspaces`: workspaces visible through RLS.
- `POST /workspaces`: create workspace through the authenticated `public.create_workspace(p_name,p_slug)` RPC.
- `GET /workspaces/{workspace_id}/overview`: RLS-filtered operational counts.

A separate `nexus-ingest` Edge Function accepts `POST /workspaces/{workspace_id}/market-observations` for batches of 1–1,000 validated market observations. It verifies the caller and workspace membership with the user JWT, allows only owner/admin/analyst roles, and then performs narrowly scoped writes with the server-only Supabase service-role key. It creates/updates a `data_sources` record and `ingestion_runs` audit record, upserts assets and observations idempotently, preserves source provenance, and records failed runs. The service-role key is never sent to the client.

Example request:

```bash
curl \\
  -H "apikey: $SUPABASE_PUBLISHABLE_KEY" \\
  -H "Authorization: Bearer $SUPABASE_USER_ACCESS_TOKEN" \\
  "https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-api/workspaces"
```

The Edge Function calls Supabase Auth to validate the user, then forwards the same user JWT and publishable key to PostgREST. It does not use a service-role or secret key. All tenant reads and workspace provisioning are subject to database RLS. CORS can be restricted using the Edge Function secret `NEXUS_CORS_ORIGINS` (comma-separated exact origins); without a configured allowlist, the function allows wildcard origins but does not enable credentialed cookies. Bearer authentication remains mandatory.

## Streamlit Command Center

The bilingual Streamlit UI supports email/password sign-in, sign-up, token refresh, workspace listing/creation and role-aware workspace summaries through the hosted Edge Function. It stores access/refresh tokens only in Streamlit's per-session server-side state and never displays them.

Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `NEXUS_API_URL` in the runtime environment, then run:

```bash
pip install -e ".[ui]"
streamlit run apps/command_center.py
```

The Supabase Auth project may require email confirmation and a production SMTP provider. No Auth user has been created yet, so the positive sign-in path still needs a real user test.

## Local FastAPI runtime

Run locally with:

```bash
pip install -e ".[api,dev]"
uvicorn nexus.api.main:app --reload
```

Required server environment variables:

- `SUPABASE_URL`: project API URL.
- `SUPABASE_PUBLISHABLE_KEY`: publishable key used as the API key header.
- `ENVIRONMENT`: set to `production` to disable interactive API docs.
- `NEXUS_CORS_ORIGINS`: comma-separated exact browser origins.

The FastAPI API also avoids the service-role key. It verifies caller access tokens through Supabase Auth and forwards the same token to PostgREST.

## Deployment and verification gates

The Edge Function is deployed and marked ACTIVE with gateway JWT verification enabled. A positive authenticated invocation and end-to-end browser flow are not yet verified because the Supabase Auth user table currently has zero users. Do not send a real user token to logs, notebooks, GitHub or this chat. Provision a real user through the intended Auth sign-up/invite flow before testing the positive path.
