# Production readiness gates

NEXUS OS is an active foundation build, not yet a production-certified service.

## Verified

- Supabase NEXUS-OS project is active (PostgreSQL 17.12).
- Five ordered migrations are applied.
- 20 public tables have RLS enabled and 20 policies are present.
- Deepnote PostgreSQL Session Pooler integration is attached and a live read-only SQL query succeeded.
- Deepnote notebook smoke tests for contracts, CSV ingestion, finance metrics and model evaluation passed.
- A minimal authenticated API implementation is maintained in GitHub; its deployment and end-to-end auth tests remain gated.

## Not yet verified / not deployed

- A real Supabase Auth user and first workspace.
- Cross-workspace negative RLS tests using two independent user sessions.
- Production API hosting, TLS, domain, CORS and rate limiting.
- Edge Functions and scheduled ingestion jobs.
- Approved external market-data providers, licensing, freshness and retry policies.
- Production Streamlit deployment and authenticated API integration.
- Backup retention, restore rehearsal, alert routing and incident response.
- CI status for the current feature branch and a release tag.

## Release gates

1. CI green on supported Python versions.
2. Authenticated integration tests prove workspace creation, membership and cross-tenant denial.
3. No critical/high Supabase security issues; performance warnings triaged with query plans and workload evidence.
4. Provider contracts, attribution, rate limits and data-quality thresholds documented.
5. Deployment secrets configured in a managed secret store; no privileged key in the browser.
6. Backups and a restore rehearsal completed.
7. Monitoring and rollback procedure exercised.
