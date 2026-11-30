/// <reference lib="deno.ns" />

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "");
const SUPABASE_KEY =
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY");
const ALLOWED_ORIGINS = (Deno.env.get("NEXUS_CORS_ORIGINS") ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;

function corsHeaders(request: Request): Headers {
  const headers = new Headers({
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
  });
  const origin = request.headers.get("origin");
  if (!origin || ALLOWED_ORIGINS.length === 0 || ALLOWED_ORIGINS.includes("*")) {
    headers.set("Access-Control-Allow-Origin", "*");
  } else if (ALLOWED_ORIGINS.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
  return headers;
}

function jsonResponse(
  request: Request,
  body: unknown,
  status = 200,
): Response {
  const headers = corsHeaders(request);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(body), { status, headers });
}

function errorResponse(request: Request, status: number, message: string): Response {
  return jsonResponse(request, { error: message }, status);
}

async function getAuthenticatedUser(authorization: string): Promise<Record<string, unknown> | null> {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("Supabase function environment is not configured");
  }
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_KEY, Authorization: authorization },
  });
  if (!response.ok) return null;
  return await response.json();
}

async function restRequest(
  path: string,
  authorization: string,
  method = "GET",
  payload?: Record<string, unknown>,
): Promise<unknown> {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("Supabase function environment is not configured");
  }
  const headers: Record<string, string> = {
    apikey: SUPABASE_KEY,
    Authorization: authorization,
    Accept: "application/json",
  };
  if (payload !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("NEXUS_PERMISSION_DENIED");
    }
    if (response.status === 409) throw new Error("NEXUS_CONFLICT");
    if (response.status === 400) throw new Error("NEXUS_VALIDATION_ERROR");
    throw new Error("NEXUS_DATABASE_ERROR");
  }
  if (response.status === 204) return null;
  const raw = await response.text();
  return raw ? JSON.parse(raw) : null;
}

function countBy(rows: unknown, key: string): Record<string, number> {
  const counts: Record<string, number> = {};
  if (!Array.isArray(rows)) return counts;
  for (const row of rows) {
    const value = String((row as Record<string, unknown>)[key] ?? "unknown");
    counts[value] = (counts[value] ?? 0) + 1;
  }
  return counts;
}

Deno.serve(async (request: Request): Promise<Response> => {
  const cors = corsHeaders(request);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const origin = request.headers.get("origin");
  if (origin && ALLOWED_ORIGINS.length > 0 && !ALLOWED_ORIGINS.includes("*") &&
    !ALLOWED_ORIGINS.includes(origin)) {
    return errorResponse(request, 403, "Origin not allowed.");
  }
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return errorResponse(request, 503, "API configuration is unavailable.");
  }

  const authorization = request.headers.get("authorization");
  if (!authorization?.toLowerCase().startsWith("bearer ")) {
    return errorResponse(request, 401, "Authentication required.");
  }

  try {
    const user = await getAuthenticatedUser(authorization);
    if (!user || typeof user.id !== "string") {
      return errorResponse(request, 401, "Invalid or expired access token.");
    }

    const url = new URL(request.url);
    const functionPrefix = "/functions/v1/nexus-api";
    const route = url.pathname.startsWith(functionPrefix)
      ? url.pathname.slice(functionPrefix.length) || "/"
      : url.pathname;
    const segments = route.split("/").filter(Boolean);

    if (request.method === "GET" && route === "/health") {
      return jsonResponse(request, { status: "authenticated", service: "nexus-api" });
    }

    if (request.method === "GET" && route === "/me") {
      return jsonResponse(request, { id: user.id, email: user.email ?? null });
    }

    if (request.method === "GET" && route === "/workspaces") {
      const rows = await restRequest(
        "workspaces?select=id,name,slug,created_at&order=created_at.desc",
        authorization,
      );
      return jsonResponse(request, Array.isArray(rows) ? rows : []);
    }

    if (request.method === "POST" && route === "/workspaces") {
      let body: Record<string, unknown>;
      try {
        body = await request.json();
      } catch {
        return errorResponse(request, 400, "A valid JSON body is required.");
      }
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const slug = typeof body.slug === "string" ? body.slug : "";
      if (!name || name.length > 120 || !SLUG_PATTERN.test(slug)) {
        return errorResponse(request, 422, "Workspace name or slug is invalid.");
      }
      const workspaceId = await restRequest(
        "rpc/create_workspace",
        authorization,
        "POST",
        { p_name: name, p_slug: slug },
      );
      if (typeof workspaceId !== "string" || !UUID_PATTERN.test(workspaceId)) {
        return errorResponse(request, 502, "Workspace provisioning returned an invalid identifier.");
      }
      return jsonResponse(request, { id: workspaceId, status: "created" }, 201);
    }

    if (
      request.method === "GET" && segments.length === 3 && segments[0] === "workspaces" &&
      segments[2] === "overview"
    ) {
      const workspaceId = segments[1];
      if (!UUID_PATTERN.test(workspaceId)) {
        return errorResponse(request, 422, "Workspace identifier is invalid.");
      }
      const membershipRows = await restRequest(
        `workspace_members?workspace_id=eq.${workspaceId}&user_id=eq.${user.id}&select=role`,
        authorization,
      );
      if (!Array.isArray(membershipRows) || membershipRows.length === 0) {
        return errorResponse(request, 404, "Workspace not found.");
      }
      const role = (membershipRows[0] as Record<string, unknown>).role;
      const isAdmin = role === "owner" || role === "admin";
      const scope = `workspace_id=eq.${workspaceId}&select=id,status`;
      const [sources, ingestions, alerts] = await Promise.all([
        restRequest(`data_sources?${scope}`, authorization),
        restRequest(`ingestion_runs?${scope}`, authorization),
        restRequest(
          `alerts?workspace_id=eq.${workspaceId}&select=id,status,severity`,
          authorization,
        ),
      ]);
      const approvals = isAdmin
        ? await restRequest(`approvals?${scope}`, authorization)
        : [];
      return jsonResponse(request, {
        workspace_id: workspaceId,
        data_sources: countBy(sources, "status"),
        ingestion_runs: countBy(ingestions, "status"),
        alerts_by_status: countBy(alerts, "status"),
        alerts_by_severity: countBy(alerts, "severity"),
        approvals: countBy(approvals, "status"),
      });
    }

    return errorResponse(request, 404, "Route not found.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "NEXUS_INTERNAL_ERROR";
    if (message === "NEXUS_PERMISSION_DENIED") {
      return errorResponse(request, 403, "Access denied by workspace permissions.");
    }
    if (message === "NEXUS_CONFLICT") {
      return errorResponse(request, 409, "The requested resource conflicts with existing data.");
    }
    if (message === "NEXUS_VALIDATION_ERROR") {
      return errorResponse(request, 422, "The request violates database validation rules.");
    }
    console.error("nexus-api request failed", { message });
    return errorResponse(request, 502, "The database request could not be completed.");
  }
});
