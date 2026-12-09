# NEXUS CORE — API and identity contract (v1)

**Status:** Phase 2 / Subphase 1 implementation baseline  
**System of record:** Supabase Auth + PostgreSQL  
**Hosted API boundary:** Supabase Edge Function `nexus-api`  
**Local adapter:** FastAPI under `nexus/api`; it is not the hosted production gateway.

## Invariants

1. A request is authenticated only by validating its Supabase access token with `auth.getUser()`. A caller-supplied user ID, Telegram ID, profile metadata, or workspace ID is never proof of identity or membership.
2. Every workspace-owned read or write must resolve the caller's membership from `workspace_members` under the caller's JWT and RLS. A missing membership is returned as `404 Workspace not found` to avoid disclosing tenant existence.
3. Role checks use the trusted `workspace_members.role` value. User-editable `raw_user_meta_data` is never an authorization source.
4. Database writes use the caller-scoped Supabase client or a narrowly scoped, explicitly authorized RPC. The public API must never expose a service-role/secret key.
5. Every request receives a server-generated correlation ID. A caller-provided `X-Request-ID` is accepted only when it is a valid UUID. The ID is returned in the response header and included in error payloads and structured logs.
6. Errors do not expose SQL, provider responses, stack traces, access tokens, or secret values.
7. Timestamps persisted by the platform are UTC; clients localize only for display.
8. State-changing and privileged actions must append an immutable `audit_events` record with workspace, actor, action, resource, timestamp, and safe metadata. Existing workspace provisioning already records `workspace.created`; the remaining write-path audit coverage is a release gate, not presumed complete.

## Request context

The canonical request context is:

- `request_id`: UUID correlation ID, generated at the gateway unless a valid UUID was supplied.
- `user_id`: the immutable `auth.users.id` returned by Supabase Auth.
- `workspace_id`: a validated UUID from the route/body, followed by a membership lookup.
- `workspace_role`: trusted role from `workspace_members`.
- `locale`: presentation preference only; never used for authorization.
- `scopes`: derived server-side from workspace role and policy, never accepted as caller claims.

A route must not use a workspace context until the membership query succeeds. RLS remains the final database boundary even when the API performs an explicit role check.

## Role policy

| Role | Workspace read | Data/research write | Approvals and policy administration |
|---|---:|---:|---:|
| owner | yes | yes | yes |
| admin | yes | yes | yes |
| analyst | yes | yes | no |
| viewer | yes | no | no |

Sensitive, irreversible, external-publication, permission-changing, and financial actions require an explicit human approval even for owner/admin callers. Read-only actions do not.

## HTTP error envelope

All non-2xx responses from the Core gateway use:

```json
{
  "error": "Workspace not found.",
  "code": "not_found",
  "request_id": "a4a9b15a-10a7-4e8d-92d2-bf4b51d3a8c1"
}
```

Stable codes: `validation_error`, `authentication_required`, `forbidden`, `not_found`, `conflict`, `payload_too_large`, `rate_limited`, `upstream_error`, `service_unavailable`, `request_failed`.

The same ID is returned as `X-Request-ID`. Success payloads remain backward-compatible during this migration and are not wrapped in a new envelope.

## Existing gateway routes

The currently deployed `nexus-api` exposes authenticated identity, workspace, overview, approvals, market, ingestion and backtest resources. The route inventory and current deployment versions are maintained in [api.md](./api.md). FastAPI is a local/self-hosted adapter and must conform to this contract before it is promoted to a production boundary.

## Audit requirements

- Append audit records for workspace provisioning, identity linking/unlinking, operation submission/cancellation/retry, approval decisions, mission/decision mutations, AI provider configuration, secret/permission changes, and export/publication.
- Never store bearer tokens, API keys, passwords, full sensitive prompts, or private provider payloads in audit metadata.
- Audit records are append-only for application roles; tenant visibility remains restricted to workspace owners/admins.
- Every asynchronous operation must carry the originating `request_id` into its operation record and event stream.

## Compatibility and rollout

- API base path remains the existing Supabase function URL; resource paths are not renamed in this subphase.
- Existing success response shapes remain unchanged.
- Error envelope and `X-Request-ID` are additive metadata changes. Consumers should parse the stable top-level `code` and `request_id`; the legacy top-level string `error` remains unchanged for compatibility.
- Versioned breaking changes require a new `/api/v2` contract and a documented migration window.


## Workspace context endpoint

`GET /workspaces/{workspace_id}/context` resolves membership from the authenticated Supabase session and returns the trusted database role plus server-derived scopes. A caller-supplied role or scope is never accepted. Missing membership returns 404; membership lookup failures fail closed with 502.

Canonical roles are `owner`, `admin`, `analyst`, and `viewer`. Scopes are:

- owner/admin: `workspace:read`, `workspace:write`, `workspace:admin`, `audit:read`, `approvals:read`, `research:write`, `financial:backtest`
- analyst: `workspace:read`, `research:write`, `financial:backtest`
- viewer: `workspace:read`

Scopes are an API policy contract; PostgreSQL RLS and explicit route-level checks remain the enforcement boundary.


## Audit history endpoint

`GET /workspaces/{workspace_id}/audit-events` is available only to workspace owners and admins. It returns the newest 200 append-only audit events. The database trigger rejects UPDATE and DELETE for every application role, including privileged application roles. Workspace membership and the role are resolved from the authenticated database membership row.
