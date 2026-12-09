import {
  coreResponse,
  resolveRequestId,
  resolveWorkspaceContext,
} from "./core.ts";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

const userId = "a4a9b15a-10a7-4e8d-92d2-bf4b51d3a8c1";
const workspaceId = "c9d6d3e2-0d1f-4f2e-8b5a-8f3c4d2e1a90";

function mockClient(
  data: { role: string } | null,
  error: unknown = null,
) {
  return {
    from: (_table: string) => ({
      select: (_columns: string) => ({
        eq: (_column: string, _value: string) => ({
          eq: (_nextColumn: string, _nextValue: string) => ({
            maybeSingle: async () => ({ data, error }),
          }),
        }),
      }),
    }),
  };
}

Deno.test("accepts a valid caller request id", () => {
  const id = userId;
  assert(resolveRequestId(new Request("https://nexus.test", {
    headers: { "x-request-id": id },
  })) === id, "valid request id must be preserved");
});

Deno.test("replaces malformed caller request ids", () => {
  const id = resolveRequestId(new Request("https://nexus.test", {
    headers: { "x-request-id": "bad\\r\\nid" },
  }));
  assert(/^[0-9a-f-]{36}$/i.test(id), "malformed request id must be replaced with a UUID");
});

Deno.test("returns a stable error envelope and correlation header", async () => {
  const response = coreResponse({ error: "Workspace not found." }, 404, userId);
  const payload = await response.json();
  assert(response.status === 404, "status must be preserved");
  assert(response.headers.get("x-request-id") === userId, "correlation header must be present");
  assert(payload.code === "not_found", "stable error code must be present");
  assert(payload.error === "Workspace not found.", "safe message must be preserved");
  assert(payload.request_id === userId, "request id must be present in payload");
});

Deno.test("keeps successful response payloads unchanged", async () => {
  const response = coreResponse({ status: "ok" }, 200, userId);
  const payload = await response.json();
  assert(payload.status === "ok", "success body must remain unchanged");
  assert(response.headers.get("cache-control") === "no-store", "responses must not be cached");
});

Deno.test("resolves owner workspace context and server-derived scopes", async () => {
  const result = await resolveWorkspaceContext(
    mockClient({ role: "owner" }),
    userId,
    workspaceId,
  );
  assert(result.ok, "workspace member should resolve");
  if (result.ok) {
    assert(result.context.role === "owner", "trusted database role must be returned");
    assert(result.context.scopes.includes("workspace:admin"), "owner receives admin scope");
    assert(result.context.scopes.includes("audit:read"), "owner receives audit scope");
  }
});

Deno.test("does not resolve a non-member workspace", async () => {
  const result = await resolveWorkspaceContext(mockClient(null), userId, workspaceId);
  assert(!result.ok && result.reason === "not_member", "non-members must not receive context");
});

Deno.test("fails closed on membership query errors and unknown roles", async () => {
  const failed = await resolveWorkspaceContext(
    mockClient(null, new Error("database unavailable")),
    userId,
    workspaceId,
  );
  const unknown = await resolveWorkspaceContext(
    mockClient({ role: "superuser" }),
    userId,
    workspaceId,
  );
  assert(!failed.ok && failed.reason === "lookup_failed", "query errors must fail closed");
  assert(!unknown.ok && unknown.reason === "lookup_failed", "unknown roles must fail closed");
});

Deno.test("rejects malformed workspace and user identifiers", async () => {
  const result = await resolveWorkspaceContext(mockClient({ role: "owner" }), "bad", workspaceId);
  assert(!result.ok && result.reason === "invalid_context", "invalid identifiers must be rejected");
});
