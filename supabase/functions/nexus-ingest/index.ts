/// <reference lib="deno.ns" />

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "");
const PUBLISHABLE_KEY =
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const ALLOWED_ORIGINS = (Deno.env.get("NEXUS_CORS_ORIGINS") ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/;
const ASSET_CLASSES = new Set(["fx", "commodity", "equity", "crypto", "index", "other"]);
const ISO_DATETIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function corsHeaders(request: Request): Headers {
  const headers = new Headers({
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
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

function jsonResponse(request: Request, body: unknown, status = 200): Response {
  const headers = corsHeaders(request);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(body), { status, headers });
}

function errorResponse(request: Request, status: number, message: string): Response {
  return jsonResponse(request, { error: message }, status);
}

async function userRequest(path: string, authorization: string): Promise<unknown> {
  if (!SUPABASE_URL || !PUBLISHABLE_KEY) throw new Error("NEXUS_AUTH_CONFIG");
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: PUBLISHABLE_KEY, Authorization: authorization, Accept: "application/json" },
  });
  if (!response.ok) throw new Error("NEXUS_MEMBERSHIP_CHECK_FAILED");
  const raw = await response.text();
  return raw ? JSON.parse(raw) : null;
}

async function serviceRequest(
  path: string,
  method: string,
  payload: unknown,
  prefer = "return=representation",
): Promise<unknown> {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) throw new Error("NEXUS_INGEST_CONFIG");
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      Prefer: prefer,
    },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  if (!response.ok) throw new Error("NEXUS_WRITE_FAILED");
  if (response.status === 204) return null;
  const raw = await response.text();
  return raw ? JSON.parse(raw) : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeObservation(value: unknown): Record<string, unknown> {
  if (!isObject(value)) throw new Error("NEXUS_INVALID_ROW");
  const symbol = typeof value.symbol === "string" ? value.symbol.trim().toUpperCase() : "";
  const assetClass = typeof value.asset_class === "string"
    ? value.asset_class.trim().toLowerCase()
    : "";
  const currency = typeof value.currency === "string" ? value.currency.trim().toUpperCase() : "";
  const price = typeof value.price === "number" || typeof value.price === "string"
    ? String(value.price).trim()
    : "";
  const observedAt = typeof value.observed_at === "string" ? value.observed_at : "";
  const retrievedAt = typeof value.retrieved_at === "string" ? value.retrieved_at : "";
  if (!symbol || symbol.length > 40 || !ASSET_CLASSES.has(assetClass)) {
    throw new Error("NEXUS_INVALID_ROW");
  }
  if (!currency || currency.length < 3 || currency.length > 8) {
    throw new Error("NEXUS_INVALID_ROW");
  }
  const [wholeDigits, fractionalDigits = ""] = price.split(".");
  if (
    !/^(?:\d+)(?:\.\d+)?$/.test(price) ||
    wholeDigits.length > 18 ||
    fractionalDigits.length > 10 ||
    !Number.isFinite(Number(price))
  ) {
    throw new Error("NEXUS_INVALID_ROW");
  }
  if (!ISO_DATETIME.test(observedAt) || !Number.isFinite(Date.parse(observedAt))) {
    throw new Error("NEXUS_INVALID_ROW");
  }
  if (!ISO_DATETIME.test(retrievedAt) || !Number.isFinite(Date.parse(retrievedAt))) {
    throw new Error("NEXUS_INVALID_ROW");
  }
  const metadata = isObject(value.metadata) ? value.metadata : {};
  const sourceUri = typeof value.source_uri === "string" ? value.source_uri.slice(0, 2048) : null;
  const license = typeof value.license === "string" ? value.license.slice(0, 256) : null;
  const checksum = typeof value.checksum === "string" ? value.checksum.slice(0, 128) : null;
  return {
    symbol,
    asset_class: assetClass,
    currency,
    price,
    observed_at: new Date(observedAt).toISOString(),
    retrieved_at: new Date(retrievedAt).toISOString(),
    source_uri: sourceUri,
    license,
    checksum,
    metadata,
  };
}

function deduplicateObservations(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  const unique = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const key = [row.symbol, row.asset_class, row.observed_at].join("|");
    const previous = unique.get(key);
    if (!previous || Date.parse(String(row.retrieved_at)) >= Date.parse(String(previous.retrieved_at))) {
      unique.set(key, row);
    }
  }
  return [...unique.values()];
}

Deno.serve(async (request: Request): Promise<Response> => {
  const cors = corsHeaders(request);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const origin = request.headers.get("origin");
  if (origin && ALLOWED_ORIGINS.length > 0 && !ALLOWED_ORIGINS.includes("*") &&
    !ALLOWED_ORIGINS.includes(origin)) {
    return errorResponse(request, 403, "Origin not allowed.");
  }
  if (request.method !== "POST") return errorResponse(request, 405, "Method not allowed.");
  if (!SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY) {
    return errorResponse(request, 503, "Ingestion service is not configured.");
  }
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 5_000_000) return errorResponse(request, 413, "Upload exceeds the 5 MB limit.");

  const authorization = request.headers.get("authorization");
  if (!authorization?.toLowerCase().startsWith("bearer ")) {
    return errorResponse(request, 401, "Authentication required.");
  }

  let runId: string | null = null;
  try {
    const authResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: PUBLISHABLE_KEY, Authorization: authorization },
    });
    if (!authResponse.ok) return errorResponse(request, 401, "Invalid or expired access token.");
    const user = await authResponse.json();
    if (typeof user.id !== "string" || !UUID_PATTERN.test(user.id)) {
      return errorResponse(request, 401, "Invalid authentication response.");
    }

    const url = new URL(request.url);
    const prefix = "/functions/v1/nexus-ingest";
    const route = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : url.pathname;
    const segments = route.split("/").filter(Boolean);
    if (
      segments.length !== 3 || segments[0] !== "workspaces" ||
      segments[2] !== "market-observations" || !UUID_PATTERN.test(segments[1])
    ) {
      return errorResponse(request, 404, "Route not found.");
    }
    const workspaceId = segments[1];
    let body: unknown;
    try {
      const rawBody = await request.text();
      if (new TextEncoder().encode(rawBody).byteLength > 5_000_000) {
        return errorResponse(request, 413, "Upload exceeds the 5 MB limit.");
      }
      body = JSON.parse(rawBody);
    } catch {
      return errorResponse(request, 400, "A valid JSON body is required.");
    }
    if (!isObject(body) || typeof body.source_key !== "string" ||
      !SOURCE_PATTERN.test(body.source_key)) {
      return errorResponse(request, 422, "Source key is invalid.");
    }
    if (!Array.isArray(body.observations) || body.observations.length < 1 ||
      body.observations.length > 1000) {
      return errorResponse(request, 422, "Provide between 1 and 1000 observations.");
    }

    // First authorize with the caller's JWT. Never trust a client-supplied workspace ID alone.
    const membership = await userRequest(
      `workspace_members?workspace_id=eq.${workspaceId}&user_id=eq.${user.id}&select=role`,
      authorization,
    );
    if (!Array.isArray(membership) || membership.length === 0) {
      return errorResponse(request, 404, "Workspace not found.");
    }
    const role = (membership[0] as Record<string, unknown>).role;
    if (!["owner", "admin", "analyst"].includes(String(role))) {
      return errorResponse(request, 403, "Your workspace role cannot ingest data.");
    }

    let normalized: Record<string, unknown>[];
    try {
      normalized = body.observations.map(normalizeObservation);
    } catch {
      return errorResponse(request, 422, "One or more observations are invalid.");
    }
    const observations = deduplicateObservations(normalized);
    const sourceKey = body.source_key;
    const retrievedAt = new Date().toISOString();

    const dataSources = await serviceRequest(
      "data_sources?on_conflict=workspace_id,name",
      "POST",
      [{
        workspace_id: workspaceId,
        name: sourceKey,
        source_type: "manual_csv",
        status: "active",
        configuration: { ingestion_mode: "csv_upload", last_imported_at: retrievedAt },
        created_by: user.id,
      }],
      "resolution=merge-duplicates,return=representation",
    );
    if (!Array.isArray(dataSources) || !dataSources[0]?.id) {
      throw new Error("NEXUS_SOURCE_WRITE_FAILED");
    }
    const dataSourceId = dataSources[0].id;

    const runs = await serviceRequest(
      "ingestion_runs",
      "POST",
      [{
        workspace_id: workspaceId,
        data_source_id: dataSourceId,
        status: "running",
        started_at: retrievedAt,
        records_seen: normalized.length,
        metadata: { source_key: sourceKey, format: "csv", deduplicated: normalized.length - observations.length },
      }],
      "return=representation",
    );
    if (!Array.isArray(runs) || !runs[0]?.id) throw new Error("NEXUS_RUN_CREATE_FAILED");
    runId = runs[0].id;

    const assetMap = new Map<string, Record<string, unknown>>();
    for (const row of observations) {
      const key = `${row.symbol}|${row.asset_class}`;
      if (!assetMap.has(key)) {
        assetMap.set(key, {
          workspace_id: workspaceId,
          symbol: row.symbol,
          asset_class: row.asset_class,
          quote_currency: row.currency,
          metadata: { source_key: sourceKey },
        });
      }
    }
    const assets = await serviceRequest(
      "market_assets?on_conflict=workspace_id,symbol,asset_class",
      "POST",
      [...assetMap.values()],
      "resolution=merge-duplicates,return=representation",
    );
    if (!Array.isArray(assets) || assets.length === 0) throw new Error("NEXUS_ASSET_WRITE_FAILED");
    const assetIds = new Map<string, string>();
    for (const asset of assets as Record<string, unknown>[]) {
      if (typeof asset.id === "string") {
        assetIds.set(`${asset.symbol}|${asset.asset_class}`, asset.id);
      }
    }

    const observationRows = observations.map((row) => {
      const assetId = assetIds.get(`${row.symbol}|${row.asset_class}`);
      if (!assetId) throw new Error("NEXUS_ASSET_MAPPING_FAILED");
      return {
        workspace_id: workspaceId,
        asset_id: assetId,
        source_key: sourceKey,
        observed_at: row.observed_at,
        price: row.price,
        currency: row.currency,
        metadata: {
          ...(row.metadata as Record<string, unknown>),
          retrieved_at: row.retrieved_at,
          source_uri: row.source_uri,
          license: row.license,
          checksum: row.checksum,
        },
      };
    });
    const written = await serviceRequest(
      "market_observations?on_conflict=workspace_id,asset_id,source_key,observed_at",
      "POST",
      observationRows,
      "resolution=merge-duplicates,return=representation",
    );
    const recordsWritten = Array.isArray(written) ? written.length : observations.length;
    await serviceRequest(
      `ingestion_runs?id=eq.${runId}`,
      "PATCH",
      { status: "succeeded", finished_at: new Date().toISOString(), records_written: recordsWritten },
      "return=minimal",
    );
    return jsonResponse(request, {
      status: "succeeded",
      ingestion_run_id: runId,
      records_seen: normalized.length,
      records_deduplicated: normalized.length - observations.length,
      records_written: recordsWritten,
    }, 201);
  } catch (error) {
    if (runId) {
      try {
        await serviceRequest(
          `ingestion_runs?id=eq.${runId}`,
          "PATCH",
          { status: "failed", finished_at: new Date().toISOString(), error_summary: "Ingestion failed." },
          "return=minimal",
        );
      } catch {
        // Preserve the original failure; do not log payloads or credentials.
      }
    }
    const code = error instanceof Error ? error.message : "NEXUS_INGEST_ERROR";
    console.error("nexus-ingest failed", { code, ingestion_run_id: runId });
    return errorResponse(request, 502, "Ingestion could not be completed.");
  }
});
