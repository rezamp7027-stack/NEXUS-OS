import { withSupabase } from "@supabase/server";

type NormalizedObservation = {
  symbol: string;
  asset_class: string;
  currency: string;
  price: string;
  observed_at: string;
  retrieved_at: string;
  source_uri: string | null;
  license: string | null;
  checksum: string | null;
  metadata: Record<string, unknown>;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/;
const ASSET_CLASSES = new Set(["fx", "commodity", "equity", "crypto", "index", "other"]);
const ISO_DATETIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeObservation(value: unknown): NormalizedObservation {
  if (!isObject(value)) throw new Error("invalid_row");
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
  const [wholeDigits, fractionalDigits = ""] = price.split(".");
  if (!symbol || symbol.length > 40 || !ASSET_CLASSES.has(assetClass)) {
    throw new Error("invalid_row");
  }
  if (!currency || currency.length < 3 || currency.length > 8) {
    throw new Error("invalid_row");
  }
  if (
    !/^(?:\d+)(?:\.\d+)?$/.test(price) || wholeDigits.length > 18 ||
    fractionalDigits.length > 10 || !Number.isFinite(Number(price))
  ) {
    throw new Error("invalid_row");
  }
  if (!ISO_DATETIME.test(observedAt) || !Number.isFinite(Date.parse(observedAt))) {
    throw new Error("invalid_row");
  }
  if (!ISO_DATETIME.test(retrievedAt) || !Number.isFinite(Date.parse(retrievedAt))) {
    throw new Error("invalid_row");
  }
  if (value.metadata !== undefined && !isObject(value.metadata)) {
    throw new Error("invalid_row");
  }
  return {
    symbol,
    asset_class: assetClass,
    currency,
    price,
    observed_at: new Date(observedAt).toISOString(),
    retrieved_at: new Date(retrievedAt).toISOString(),
    source_uri: typeof value.source_uri === "string" ? value.source_uri.slice(0, 2048) : null,
    license: typeof value.license === "string" ? value.license.slice(0, 256) : null,
    checksum: typeof value.checksum === "string" ? value.checksum.slice(0, 128) : null,
    metadata: isObject(value.metadata) ? value.metadata : {},
  };
}

function deduplicateObservations(rows: NormalizedObservation[]): NormalizedObservation[] {
  const unique = new Map<string, NormalizedObservation>();
  for (const row of rows) {
    const key = [row.symbol, row.asset_class, row.observed_at].join("|");
    const previous = unique.get(key);
    if (!previous || Date.parse(row.retrieved_at) >= Date.parse(previous.retrieved_at)) {
      unique.set(key, row);
    }
  }
  return [...unique.values()];
}

Deno.serve(
  withSupabase({ auth: "user" }, async (request, ctx) => {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const { data: authData, error: authError } = await ctx.supabase.auth.getUser();
    const user = authData.user;
    if (authError || !user) return json({ error: "Authentication required." }, 401);

    const url = new URL(request.url);
    const prefix = "/functions/v1/nexus-ingest";
    const route = url.pathname.startsWith(prefix)
      ? url.pathname.slice(prefix.length)
      : url.pathname;
    const segments = route.split("/").filter(Boolean);
    if (
      segments.length !== 3 || segments[0] !== "workspaces" ||
      segments[2] !== "market-observations" || !UUID_PATTERN.test(segments[1])
    ) {
      return json({ error: "Route not found." }, 404);
    }
    const workspaceId = segments[1];

    let body: unknown;
    try {
      const rawBody = await request.text();
      if (new TextEncoder().encode(rawBody).byteLength > 5_000_000) {
        return json({ error: "Upload exceeds the 5 MB limit." }, 413);
      }
      body = JSON.parse(rawBody);
    } catch {
      return json({ error: "A valid JSON body is required." }, 400);
    }
    if (!isObject(body) || typeof body.source_key !== "string" ||
      !SOURCE_PATTERN.test(body.source_key)) {
      return json({ error: "Source key is invalid." }, 422);
    }
    if (!Array.isArray(body.observations) || body.observations.length < 1 ||
      body.observations.length > 1000) {
      return json({ error: "Provide between 1 and 1000 observations." }, 422);
    }

    // The user-scoped client applies RLS before any admin write is attempted.
    const { data: membership, error: membershipError } = await ctx.supabase
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", workspaceId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (membershipError) return json({ error: "Workspace access check failed." }, 502);
    if (!membership) return json({ error: "Workspace not found." }, 404);
    if (!["owner", "admin", "analyst"].includes(membership.role)) {
      return json({ error: "Your workspace role cannot ingest data." }, 403);
    }

    let normalized: NormalizedObservation[];
    try {
      normalized = body.observations.map(normalizeObservation);
    } catch {
      return json({ error: "One or more observations are invalid." }, 422);
    }
    const observations = deduplicateObservations(normalized);
    const sourceKey = body.source_key;
    const retrievedAt = new Date().toISOString();
    const admin = ctx.supabaseAdmin;
    let runId: string | null = null;

    try {
      const { data: source, error: sourceError } = await admin
        .from("data_sources")
        .upsert([{
          workspace_id: workspaceId,
          name: sourceKey,
          source_type: "manual_csv",
          status: "active",
          configuration: { ingestion_mode: "csv_upload", last_imported_at: retrievedAt },
          created_by: user.id,
        }], { onConflict: "workspace_id,name" })
        .select("id")
        .single();
      if (sourceError || !source) throw new Error("source_write_failed");

      const { data: run, error: runError } = await admin
        .from("ingestion_runs")
        .insert({
          workspace_id: workspaceId,
          data_source_id: source.id,
          status: "running",
          started_at: retrievedAt,
          records_seen: normalized.length,
          metadata: {
            source_key: sourceKey,
            format: "csv",
            deduplicated: normalized.length - observations.length,
          },
        })
        .select("id")
        .single();
      if (runError || !run) throw new Error("run_create_failed");
      runId = run.id;

      const assetMap = new Map<string, Record<string, unknown>>();
      for (const row of observations) {
        const key = row.symbol + "|" + row.asset_class;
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
      const { data: assets, error: assetError } = await admin
        .from("market_assets")
        .upsert([...assetMap.values()], { onConflict: "workspace_id,symbol,asset_class" })
        .select("id,symbol,asset_class");
      if (assetError || !assets?.length) throw new Error("asset_write_failed");
      const assetIds = new Map(
        assets.map((asset) => [asset.symbol + "|" + asset.asset_class, asset.id]),
      );

      const observationRows = observations.map((row) => {
        const assetId = assetIds.get(row.symbol + "|" + row.asset_class);
        if (!assetId) throw new Error("asset_mapping_failed");
        return {
          workspace_id: workspaceId,
          asset_id: assetId,
          source_key: sourceKey,
          observed_at: row.observed_at,
          price: row.price,
          currency: row.currency,
          metadata: {
            ...row.metadata,
            retrieved_at: row.retrieved_at,
            source_uri: row.source_uri,
            license: row.license,
            checksum: row.checksum,
          },
        };
      });
      const { data: written, error: observationError } = await admin
        .from("market_observations")
        .upsert(observationRows, {
          onConflict: "workspace_id,asset_id,source_key,observed_at",
        })
        .select("id");
      if (observationError) throw new Error("observation_write_failed");
      const recordsWritten = written?.length ?? observations.length;
      const { error: finishError } = await admin
        .from("ingestion_runs")
        .update({
          status: "succeeded",
          finished_at: new Date().toISOString(),
          records_written: recordsWritten,
        })
        .eq("id", runId);
      if (finishError) throw new Error("run_update_failed");

      return json({
        status: "succeeded",
        ingestion_run_id: runId,
        records_seen: normalized.length,
        records_deduplicated: normalized.length - observations.length,
        records_written: recordsWritten,
      }, 201);
    } catch (error) {
      if (runId) {
        await admin.from("ingestion_runs").update({
          status: "failed",
          finished_at: new Date().toISOString(),
          error_summary: "Ingestion failed.",
        }).eq("id", runId);
      }
      console.error("nexus-ingest failed", {
        error_type: error instanceof Error ? error.name : "unknown",
        ingestion_run_id: runId,
      });
      return json({ error: "Ingestion could not be completed." }, 502);
    }
  }),
);
