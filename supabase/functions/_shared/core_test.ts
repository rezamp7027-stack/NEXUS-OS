import { coreResponse, resolveRequestId } from "./core.ts";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

Deno.test("accepts a valid caller request id", () => {
  const id = "a4a9b15a-10a7-4e8d-92d2-bf4b51d3a8c1";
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
  const id = "a4a9b15a-10a7-4e8d-92d2-bf4b51d3a8c1";
  const response = coreResponse({ error: "Workspace not found." }, 404, id);
  const payload = await response.json();
  assert(response.status === 404, "status must be preserved");
  assert(response.headers.get("x-request-id") === id, "correlation header must be present");
  assert(payload.error.code === "not_found", "stable error code must be present");
  assert(payload.error.message === "Workspace not found.", "safe message must be preserved");
  assert(payload.request_id === id, "request id must be present in payload");
});

Deno.test("keeps successful response payloads unchanged", async () => {
  const id = "a4a9b15a-10a7-4e8d-92d2-bf4b51d3a8c1";
  const response = coreResponse({ status: "ok" }, 200, id);
  const payload = await response.json();
  assert(payload.status === "ok", "success body must remain unchanged");
  assert(response.headers.get("cache-control") === "no-store", "responses must not be cached");
});
