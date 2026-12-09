# Security Baseline

- Keep GitHub free of credentials, tokens, database passwords and personal data.
- Browser code may contain only the Supabase publishable key.
- Keep service-role/secret keys and provider credentials in server-side secret storage.
- Enable RLS on every exposed application table.
- Grant only the minimum table and function privileges required.
- Use trusted `workspace_members` records for authorization; never trust editable profile metadata.
- Require explicit approval for destructive, financial or externally visible actions.
- Audit privileged changes and agent actions without logging secrets or unnecessary content.
- Rotate any credential accidentally committed; deleting the file alone is insufficient.
- Keep production, staging and development projects separate.

## Authenticated user boundary

Supabase Auth is the source of user identity. Browser requests use the publishable key and the signed-in user's access token. Edge Functions validate the token and check workspace membership before any privileged action. Telegram IDs are not an authentication substitute; account linking must use short-lived, one-time tokens whose hashes are stored server-side.

## Strategy Lab persistence

Migration `20261208111717_strategy_lab_invoker_security.sql` hardens `public.create_strategy_lab_run(uuid,jsonb,jsonb)`:

- The RPC is `SECURITY INVOKER`, not `SECURITY DEFINER`.
- Its `search_path` is empty; application objects are schema-qualified.
- `authenticated` receives INSERT only on the two Strategy Lab tables; RLS policies enforce owner/admin/analyst membership and require `created_by = auth.uid()` for the run row.
- `anon` has no INSERT grants and no RPC execute grant.
- A manual SQL assertion script is available at `database/tests/strategy_lab_rpc_security.sql`; the Python CI suite also checks the migration contract.
- An authenticated owner-role smoke test passed inside a transaction that was rolled back.

## Market ingestion boundary

The `nexus-ingest` Edge Function verifies the user's token, checks workspace membership and allows only owner/admin/analyst. Only after that does it use the SDK-provided server-side admin client for the narrowly scoped atomic ingestion RPC. The service key is never sent to the browser, Streamlit session or notebook.

The `nexus-market` function follows the same membership-first pattern for OHLCV writes. Its database upsert RPC is restricted to `service_role`; authenticated clients cannot write candle rows directly.

## Deepnote integration

The NEXUS research project has a PostgreSQL integration named `NEXUS-SUPABASE`. It is documented as using the PostgreSQL `postgres` account and therefore bypasses ordinary tenant RLS expectations. Keep access restricted to trusted maintainers and use read-only queries only. Before production analytics, replace it with a dedicated read-only role. Do not attach this privileged integration to the customer-facing Streamlit app.

## Remaining security gates

- Supabase Auth leaked-password protection is currently disabled; enable it in Auth password security settings.
- Configure custom SMTP and exact redirect URLs before public registration/recovery.
- Create a second test user and verify cross-tenant read/write denial.
- Three private Storage buckets are provisioned: `nexus-private` (50 MiB), `nexus-knowledge` (100 MiB), and `nexus-exports` (100 MiB). Object paths must begin with the workspace UUID followed by `/`.
- Storage SELECT requires workspace membership; INSERT/UPDATE/DELETE require owner/admin/analyst membership. Migration and transactional two-user test: `database/migrations/20261209162058_workspace_private_storage.sql` and `database/tests/workspace_storage_security.sql`.
- Add rate limiting, abuse controls, backup/restore verification, monitoring and incident procedures.
