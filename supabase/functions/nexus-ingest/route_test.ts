import { functionRoute } from "./route.ts";

Deno.test("normalizes the full Supabase gateway function path", () => {
  const route = functionRoute(
    "/functions/v1/nexus-ingest/workspaces/00000000-0000-4000-8000-000000000001/market-observations",
    "nexus-ingest",
  );
  if (route !== "/workspaces/00000000-0000-4000-8000-000000000001/market-observations") {
    throw new Error("full gateway path was not normalized");
  }
});

Deno.test("normalizes a function-relative gateway path", () => {
  const route = functionRoute(
    "/nexus-ingest/workspaces/00000000-0000-4000-8000-000000000001/market-observations",
    "nexus-ingest",
  );
  if (route !== "/workspaces/00000000-0000-4000-8000-000000000001/market-observations") {
    throw new Error("function-relative path was not normalized");
  }
});

Deno.test("preserves already-relative paths and root paths", () => {
  if (functionRoute("/workspaces/demo/market-observations", "nexus-ingest") !== "/workspaces/demo/market-observations") {
    throw new Error("already-relative path changed unexpectedly");
  }
  if (functionRoute("/nexus-ingest/", "nexus-ingest") !== "/") {
    throw new Error("root route should normalize to slash");
  }
});
