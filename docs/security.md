# Security Baseline

- Keep the GitHub repository free of credentials and personal data.
- Use environment-managed secrets; never place service-role or secret keys in browser code or notebook literals.
- Enable RLS on every exposed application table.
- Grant only minimum table and function privileges required.
- Do not trust user-editable metadata for authorization.
- Require explicit approval for destructive, financial or externally visible actions.
- Audit privileged changes and agent actions.
- Rotate any credential accidentally committed; deleting the file alone is insufficient.
- Keep production and development projects separate.


## Privileged ingestion boundary

The `nexus-ingest` Edge Function is the only current user-facing ingestion writer. It first validates the Supabase access token, then checks the caller's `workspace_members` row and allows only `owner`, `admin`, or `analyst`. Only after this check does it use the SDK-provided server-side `ctx.supabaseAdmin` client to upsert source, ingestion-run, asset and observation rows. The SDK manages the new Supabase secret-key model; the key is not read directly in application code. The key is never returned to the browser, Streamlit session, notebook, logs or GitHub. Do not copy this pattern into a client application.

## Deepnote database integration

The research Notebook project retains a privileged SQL integration that authenticates as the database `postgres` user; it bypasses normal tenant RLS expectations and must remain restricted to trusted maintainers and read-only analysis. The separate Deepnote-hosted Command Center app project has this SQL integration detached and uses only Supabase Auth, the publishable key and user-scoped Edge APIs. Do not attach the privileged SQL integration to the customer-facing app.
