# Production readiness gates

NEXUS OS is an active foundation build, not yet a production-certified service.

## Verified

- Supabase NEXUS-OS project is active (PostgreSQL 17.12).
- Five ordered migrations are applied.
- 20 public tables have RLS enabled and 20 policies are present.
- Deepnote PostgreSQL Session Pooler integration is attached and a live read-only SQL query succeeded.
- Deepnote notebook smoke tests for contracts, CSV ingestion, finance metrics and model evaluation passed.
- Transactional SQL-level tenant-isolation test passed: user B saw only their own workspace and could not read user A's workspace or membership; rollback verified zero test records remained.
- A minimal authenticated API implementation is maintained in GitHub; its deployment and end-to-end auth tests remain gated.

## Not yet verified / not deployed

- A real Supabase Auth user and first workspace (Auth users, workspaces, memberships and audit events currently remain at zero; synthetic SQL test records were rolled back).
- Real Supabase-issued access-token tests using two independent user sessions (a transactional SQL-level RLS simulation with two synthetic subjects has passed; see `database/tests/rls_tenant_isolation.sql`).
- Positive authenticated Edge Function invocation, production browser-origin CORS allowlist, and explicit rate-limit/abuse controls.
- Edge Functions and scheduled ingestion jobs (the project currently has zero deployed Edge Functions and zero Storage buckets).
- Approved external market-data providers, licensing, freshness and retry policies.
- Public Streamlit hosting with HTTPS, managed secrets and authenticated browser/session integration.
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
