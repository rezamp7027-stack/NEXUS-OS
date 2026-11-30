# NEXUS OS API

## Runtime

The API is a FastAPI service. Run locally with:

```bash
pip install -e ".[api,dev]"
uvicorn nexus.api.main:app --reload
```

Required server environment variables:

- `SUPABASE_URL`: project API URL.
- `SUPABASE_PUBLISHABLE_KEY`: publishable key used as the API key header.
- `NEXUS_ENVIRONMENT`: set to `production` in production to disable interactive API docs.
- `NEXUS_CORS_ORIGINS`: comma-separated exact browser origins; leave empty when no browser origin is required.

The API does not use a Supabase service-role/secret key. It verifies the caller's access token against Supabase Auth and forwards that same token to PostgREST. Database RLS remains the authorization boundary. The workspace-create endpoint invokes the existing authenticated `public.create_workspace(p_name,p_slug)` SECURITY INVOKER RPC.

## Routes

- `GET /health/live`: process liveness.
- `GET /health/ready`: required Supabase configuration is present; this is not a database round-trip.
- `GET /api/v1/me`: verified caller identity.
- `GET /api/v1/workspaces`: workspaces visible through RLS.
- `POST /api/v1/workspaces`: create workspace through the scoped RPC.
- `GET /api/v1/workspaces/{workspace_id}/overview`: RLS-filtered operational counts.

## Deployment gate

Do not deploy until the hosting provider has the three environment settings configured, HTTPS is enabled, CORS origins are explicit, and authenticated workspace/RLS integration tests pass. Never place secrets in Docker build args, frontend bundles, GitHub files, or Deepnote notebook cells.
