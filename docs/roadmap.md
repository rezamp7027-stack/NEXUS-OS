# NEXUS OS roadmap

## Completed foundation and verified integrations
- [x] Dedicated NEXUS-OS Supabase project verified and isolated from legacy Crash.
- [x] Five foundational database migrations applied.
- [x] 20 public tables have RLS enabled and 20 policies are installed.
- [x] Read-only-by-default client grants and tenant-consistency constraints applied.
- [x] Workspace provisioning protected behind an authenticated SECURITY INVOKER RPC and private SECURITY DEFINER worker.
- [x] Supabase Security Advisor currently reports no warning-severity issues.
- [x] Deepnote PostgreSQL Session Pooler integration attached; live SQL connectivity and schema checks passed.
- [x] Deepnote notebook tests passed for environment, data contracts, CSV ingestion, finance metrics and model evaluation.
- [x] GitHub Actions passed on Python 3.11 and 3.13 (compile, Ruff, pytest) for the API and Command Center changes.
- [x] Authenticated FastAPI local/self-hosted API added.
- [x] JWT-verified Supabase Edge Function `nexus-api` deployed for identity, workspaces and role-aware overview.
- [x] Transactional SQL-level tenant-isolation test passed with two synthetic authenticated subjects; rollback confirmed no test records remain.
- [x] Bilingual Streamlit Command Center implemented with sign-up/sign-in, token refresh, server-side sign-out and workspace operations.
- [x] Private CSV ingestion Edge Function `nexus-ingest` deployed with JWT verification, workspace membership/role checks, batch validation, provenance, source tracking and ingestion-run audit records.
- [x] Command Center CSV import path wired to the ingestion function.
- [x] Pure financial risk/performance metrics and Decimal-based business KPI primitives added with unit tests.
- [x] Auth email-confirmation redirect and token-hash callback implemented; SMTP and redirect allowlist configuration remain external setup.
- [x] Private Deepnote Streamlit operations dashboard created, attached to the PostgreSQL integration and reporting healthy app status.
- [x] Deno dependency versions pinned with committed lockfiles; Edge Functions type-checked and validation unit tests added.

## MVP — remaining
- [ ] Create the first real Supabase Auth user through the intended sign-up/invite flow and verify email confirmation.
- [ ] Create the first real workspace and test workspace creation through the hosted Edge API.
- [ ] Run end-to-end tests with two real Supabase-issued access tokens, including negative cross-tenant reads and writes.
- [ ] Test a real CSV upload through Streamlit and confirm data source, ingestion run, asset and observation records.
- [ ] Review and select licensed live market-data providers for Iranian FX/gold, global FX, equities and crypto.
- [ ] Add provider-specific adapters, rate limits, retries, freshness thresholds and source attribution.
- [ ] Add a least-privilege read-only database role for Deepnote; current integration uses the postgres database role and must remain restricted to trusted internal analysis.
- [ ] Deploy the Streamlit UI to a selected HTTPS host with managed secrets and a production CORS allowlist.

## Production — remaining
- [ ] Configure production Auth SMTP, redirect URLs, password policy and rate limits.
- [ ] Configure private object storage and workspace-scoped storage policies if document/artifact uploads are required.
- [ ] Add monitoring, alert routing, structured logs, cost budgets and incident response.
- [ ] Add backup retention, restore rehearsal and disaster-recovery targets.
- [ ] Add scheduled jobs, retries, dead-letter handling and ingestion health checks.
- [ ] Add BI metrics and executive dashboards based on validated production data.
- [ ] Add model registry, evaluation history, drift monitoring and controlled deployment.
- [ ] Add research document processing and semantic retrieval.
- [ ] Add agent execution with approval gates and auditable tool calls.
- [ ] Complete security, load, abuse/rate-limit and disaster-recovery testing.

## Release gate
A release is production-ready only when real user authentication, tenant isolation, real provider ingestion, CI, backup recovery, monitoring, rate limits, and end-to-end UI/API/database flows have passed explicit tests.
