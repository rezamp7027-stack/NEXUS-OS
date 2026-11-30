# NEXUS OS roadmap

## Completed foundation
- [x] Verified dedicated NEXUS-OS Supabase project and isolated it from legacy Crash.
- [x] Created initial workspace, membership, settings and audit tables.
- [x] Created tenant-scoped data, finance, ML, agent, workflow, approval, knowledge and notification tables.
- [x] Enabled RLS on all 20 public tables and installed 20 policies.
- [x] Restricted client access to read-only by default.
- [x] Moved privileged workspace provisioning into the private schema behind an authenticated invoker RPC.
- [x] Revoked API execution of the automatic RLS SECURITY DEFINER event-trigger function.
- [x] Added tenant-consistency foreign keys and sensitive-row policies.
- [x] Verified Supabase reports no warning-severity issues.
- [x] Added Python data contracts, provenance validation, CSV ingestion, finance metrics and model evaluation primitives.
- [x] Added Streamlit Command Center shell and unit tests.
- [x] Generated TypeScript database types.
- [x] Added Deepnote notebook smoke tests; local contracts, finance metrics, model evaluation and CSV ingestion are under validation.

## Integration and MVP
- [ ] Create and attach a Deepnote PostgreSQL integration using the NEXUS-OS database credentials stored in Deepnote's encrypted integration manager.
- [ ] Confirm GitHub synchronization from the Deepnote project UI; the API currently reports no attached integrations.
- [ ] Run the complete Python test suite in GitHub Actions and verify passing checks.
- [ ] Create an authenticated workspace using the workspace RPC.
- [ ] Test cross-workspace isolation with two distinct authenticated users.
- [ ] Build a server-side ingestion API and worker with strict workspace authorization.
- [ ] Add first real financial data provider after source, licensing and rate-limit review.
- [ ] Connect the Command Center to read-only, authenticated APIs.

## Production
- [ ] Implement authentication and role management UX.
- [ ] Add monitoring, alerts, structured logs and cost budgets.
- [ ] Add backup/restore automation and recovery drills.
- [ ] Add scheduled jobs and retry/dead-letter handling.
- [ ] Add model registry, evaluation history and monitoring.
- [ ] Add research document processing and semantic retrieval.
- [ ] Implement agent execution with approval gates and auditable tool calls.
- [ ] Deploy the Command Center to a trusted production host.
- [ ] Complete security, load and disaster-recovery testing.

## Release gate
A release is production-ready only when authentication, tenant isolation, migrations, CI, backup recovery, monitoring, and end-to-end ingestion have all passed explicit tests.
