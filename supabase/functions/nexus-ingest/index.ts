import { withSupabase } from "@supabase/server";

import {
  deduplicateObservations,
  isObject,
  normalizeObservation,
  SOURCE_PATTERN,
  UUID_PATTERN,
  type NormalizedObservation,
} from "./validation.ts";

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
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

    // Authorize with the caller-scoped client before using the privileged RPC.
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

    // One database RPC owns the complete write transaction. If an observation
    // write fails, all asset/observation writes roll back and the run is marked failed.
    const { data: result, error: ingestionError } = await ctx.supabaseAdmin.rpc(
      "nexus_ingest_market_observations",
      {
        p_workspace_id: workspaceId,
        p_user_id: user.id,
        p_source_key: body.source_key,
        p_observations: observations,
        p_records_seen: normalized.length,
        p_records_deduplicated: normalized.length - observations.length,
      },
    );

    if (ingestionError || !isObject(result)) {
      console.error("nexus-ingest RPC failed", {
        error_type: ingestionError?.name ?? "unknown",
      });
      return json({ error: "Ingestion could not be completed." }, 502);
    }
    if (result.status !== "succeeded") {
      return json({
        error: "Ingestion could not be completed.",
        ingestion_run_id: result.ingestion_run_id ?? null,
      }, 502);
    }

    return json(result, 201);
  }),
);
