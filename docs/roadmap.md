# NEXUS OS roadmap

## Completed foundation and verified integrations

- [x] Dedicated NEXUS-OS Supabase project verified and isolated from legacy Crash.
- [x] Eleven ordered database migrations applied and recorded.
- [x] 24 public tables exist; all 24 have RLS enabled.
- [x] Read-only-by-default client grants and tenant-consistency constraints applied.
- [x] Workspace provisioning protected behind an authenticated SECURITY INVOKER RPC and private SECURITY DEFINER worker.
- [x] Deepnote PostgreSQL Session Pooler integration attached; live SQL connectivity and schema checks passed.
- [x] Deepnote research notebook has successful recorded runs for environment, data contracts, CSV ingestion, finance metrics, model evaluation and strategy research.
- [x] GitHub Actions passed on Python 3.11 and 3.13, Ruff, pytest and Deno Edge Function checks.
- [x] Authenticated FastAPI local/self-hosted API added.
- [x] JWT-verified Supabase Edge Function `nexus-api` deployed (ACTIVE, version 12).
- [x] Private CSV ingestion Edge Function `nexus-ingest` deployed (ACTIVE, version 8), with JWT verification, workspace membership/role checks, batch validation, provenance, source tracking and atomic ingestion.
- [x] Both full gateway and function-relative `nexus-ingest` paths normalized and covered by Deno regression tests.
- [x] Command Center workspace creation now activates the newly created workspace; Playwright regression test added.
- [x] Strategy-lab RLS-initplan warnings fixed and creator foreign-key index added in migration 0011.
- [x] One confirmed Auth user, one workspace and one membership exist; the user has signed in at least once.
- [x] Bilingual Streamlit Command Center implemented with sign-up/sign-in, token refresh, server-side sign-out and workspace operations.
- [x] Command Center CSV import path wired to the ingestion function.
- [x] Pure financial risk/performance metrics and Decimal-based business KPI primitives added with unit tests.
- [x] Deno dependency versions pinned with committed lockfiles; Edge Functions type-checked and validation unit tests added.

## Market data terminal — implemented in the web client

- [x] Binance Spot public REST history, 24-hour ticker data and live kline WebSocket as primary market source.
- [x] Bybit Spot REST/WebSocket fallback with public-feed heartbeat and reconnect handling.
- [x] Twenty major USDT spot pairs registered in the active workspace.
- [x] Five requested chart intervals: 1m, 5m, 10m, 30m and 1h; 10m is explicitly aggregated from two UTC-aligned 5m OHLCV bars.
- [x] Interactive candlestick/volume chart with EMA 20/50 overlays, RSI 14 and MACD histogram readout.
- [x] Binance and Bybit public market sources registered in Supabase; the multi-exchange ingestion source is created/activated on successful sync.
- [x] RLS-protected market_candles table, service-role-only idempotent OHLCV upsert RPC, authenticated nexus-market Edge Function and workspace-scoped candle history API route deployed.
- [x] Full-universe sync action fetches all 20 assets across the five intervals and persists history; 5m source bars are aggregated into up to 500 10m bars.
- [x] CI type-checks nexus-market; browser regression tests cover 10m aggregation from two 5m candles.
- [x] Unit tests added for 10m OHLCV aggregation and indicator calculations; CI now syntax-checks the market module.
- [ ] Verify the new browser terminal end-to-end from the deployed GitHub Pages origin and confirm both exchange REST/WebSocket feeds on the user's network.
- [ ] Execute a real authenticated full-universe sync from the deployed site; validate provider responses, partial failures and persisted rows.
- [ ] Add a secured scheduled refresh while the browser is closed, with monitoring, reconciliation, freshness SLOs and retention policy.

## MVP — remaining

- [ ] Complete real-user browser E2E for sign-in, session refresh, workspace creation/switching and password recovery.
- [ ] Complete a positive CSV upload through the hosted web UI and verify source, ingestion run, asset and observation records.
- [ ] Test two real Supabase users in separate workspaces, including cross-tenant read/write denial.
- [ ] Configure custom SMTP and verify email confirmation and password recovery for non-team users.
- [ ] Start and verify the hosted Deepnote Streamlit Command Center; its project machine is currently stopped and starting it consumes machine time.
- [ ] Review and select licensed live market-data providers for Iranian FX/gold, global FX, equities and crypto.
- [ ] Add provider-specific adapters, rate limits, retries, freshness thresholds and source attribution.
- [ ] Add a least-privilege read-only database role for Deepnote; current research integration uses the postgres database role.
- [ ] Prove a clean rebuild of migrations 0001–0015 in a fresh Supabase project.

## Production — remaining

- [ ] Enable leaked-password protection and complete Auth security configuration.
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

A release is production-ready only when real user authentication, tenant isolation, licensed provider ingestion, CI, backup recovery, monitoring, rate limits, and end-to-end UI/API/database flows have passed explicit tests. Live trading remains disabled until independent research demonstrates robust positive expectancy on out-of-sample, broker-specific BID/ASK data.
