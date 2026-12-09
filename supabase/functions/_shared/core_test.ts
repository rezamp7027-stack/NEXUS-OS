import { assertEquals } from "jsr:@std/assert@1";
import { coreResponse, resolveRequestId } from "./core.ts";

Deno.test("accepts a valid caller request id", () => {
  const id = "a4a9b15a-10a7-4e8d-92d2-bf4b51d3a8c1";
  assertEquals(resolveRequestId(new Request("https://nexus.test", {
    headers: { "x-request-id": id },
  })), id);
});

Deno.test("replaces malformed caller request ids", () => {
  const id = resolveRequestId(new Request("https://nexus.test", {
    headers: { "x-request-id": "bad\r\nid" },
  }));
  assertEquals(/^[0-9a-f-]{36}$/i.test(id), true);
});

Deno.test("returns a stable error envelope and correlation header", async () => {
  const id = "a4a9b15a-10a7-4e8d-92d2-bf4b51d3a8c1";
  const response = coreResponse({ error: "Workspace not found." }, 404, id);
  assertEquals(response.status, 404);
  assertEquals(response.headers.get("x-request-id"), id);
  assertEquals(await response.json(), {
    error: {
      code: "not_found",
      message: "Workspace not found.",
      request_id: id,
    },
    request_id: id,
  });
});

Deno.test("keeps successful response payloads unchanged", async () => {
  const id = "a4a9b15a-10a7-4e8d-92d2-bf4b51d3a8c1";
  const response = coreResponse({ status: "ok" }, 200, id);
  assertEquals(await response.json(), { status: "ok" });
  assertEquals(response.headers.get("cache-control"), "no-store");
});
