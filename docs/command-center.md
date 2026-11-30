# Command Center

The Streamlit Command Center is bilingual (Persian/English) and authenticates users through Supabase Auth.

## Run locally

```bash
cp .env.example .env
# Add the project's publishable key to .env; never use the service-role/secret key here.
pip install -e ".[ui]"
streamlit run apps/command_center.py
```

Required environment:
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `NEXUS_API_URL` (defaults to the project's `/functions/v1/nexus-api` endpoint)

The UI supports password sign-in, sign-up, refresh-token renewal, server-side sign-out, workspace listing/creation, and operational overview. Access and refresh tokens stay in per-session Streamlit server state. Passwords and tokens are never written to files or logs.

## Auth setup

Supabase Auth email confirmation and SMTP settings are controlled in the Supabase project. For production, configure a verified sending domain/provider, redirect URLs, password policy and Auth rate limits before opening sign-up to the public.

## Deployment

Build with `Dockerfile.streamlit`. Configure the environment variables through the hosting provider's secret manager. Require HTTPS, restrict network ingress, set a persistent but protected session strategy if required by the hosting platform, and configure the Edge Function CORS allowlist for the final public origin.

No public hosting provider or domain has been selected/deployed yet. Do not treat the local Docker image as a production deployment.
