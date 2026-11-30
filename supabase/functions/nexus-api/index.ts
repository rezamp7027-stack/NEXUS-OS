import { withSupabase } from "@supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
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

Deno.serve(
  withSupabase({ auth: "user" }, async (request, ctx) => {
    try {
      const { data: authData, error: authError } = await ctx.supabase.auth.getUser();
      const user = authData.user;
      if (authError || !user) return json({ error: "Authentication required." }, 401);

      const url = new URL(request.url);
      const prefix = "/functions/v1/nexus-api";
      const route = url.pathname.startsWith(prefix)
        ? url.pathname.slice(prefix.length) || "/"
        : url.pathname;
      const segments = route.split("/").filter(Boolean);

      if (request.method === "GET" && route === "/health") {
        return json({ status: "authenticated", service: "nexus-api" });
      }

      if (request.method === "GET" && route === "/me") {
        return json({ id: user.id, email: user.email ?? null });
      }

      if (request.method === "GET" && route === "/workspaces") {
        const { data, error } = await ctx.supabase
          .from("workspaces")
          .select("id,name,slug,created_at")
          .order("created_at", { ascending: false });
        if (error) return json({ error: "Workspace query failed." }, 502);
        return json(data ?? []);
      }

      if (request.method === "POST" && route === "/workspaces") {
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return json({ error: "A valid JSON body is required." }, 400);
        }
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return json({ error: "Workspace name or slug is invalid." }, 422);
        }
        const payload = body as Record<string, unknown>;
        const name = typeof payload.name === "string" ? payload.name.trim() : "";
        const slug = typeof payload.slug === "string" ? payload.slug : "";
        if (!name || name.length > 120 || !SLUG_PATTERN.test(slug)) {
          return json({ error: "Workspace name or slug is invalid." }, 422);
        }
        const { data, error } = await ctx.supabase.rpc("create_workspace", {
          p_name: name,
          p_slug: slug,
        });
        if (error || typeof data !== "string" || !UUID_PATTERN.test(data)) {
          return json({ error: "Workspace provisioning failed." }, 502);
        }
        return json({ id: data, status: "created" }, 201);
      }

      if (
        request.method === "GET" && segments.length === 3 && segments[0] === "workspaces" &&
        segments[2] === "overview"
      ) {
        const workspaceId = segments[1];
        if (!UUID_PATTERN.test(workspaceId)) {
          return json({ error: "Workspace identifier is invalid." }, 422);
        }
        const { data: membership, error: membershipError } = await ctx.supabase
          .from("workspace_members")
          .select("role")
          .eq("workspace_id", workspaceId)
          .eq("user_id", user.id)
          .maybeSingle();
        if (membershipError) return json({ error: "Workspace access check failed." }, 502);
        if (!membership) return json({ error: "Workspace not found." }, 404);

        const [sources, ingestions, alerts] = await Promise.all([
          ctx.supabase.from("data_sources").select("id,status").eq("workspace_id", workspaceId),
          ctx.supabase.from("ingestion_runs").select("id,status").eq("workspace_id", workspaceId),
          ctx.supabase.from("alerts").select("id,status,severity").eq("workspace_id", workspaceId),
        ]);
        const isAdmin = membership.role === "owner" || membership.role === "admin";
        const approvals = isAdmin
          ? await ctx.supabase
            .from("approvals")
            .select("id,status")
            .eq("workspace_id", workspaceId)
          : { data: [], error: null };
        if (sources.error || ingestions.error || alerts.error || approvals.error) {
          return json({ error: "Workspace overview query failed." }, 502);
        }
        return json({
          workspace_id: workspaceId,
          role: membership.role,
          data_sources: countBy(sources.data, "status"),
          ingestion_runs: countBy(ingestions.data, "status"),
          alerts_by_status: countBy(alerts.data, "status"),
          alerts_by_severity: countBy(alerts.data, "severity"),
          approvals: countBy(approvals.data, "status"),
        });
      }

      return json({ error: "Route not found." }, 404);
    } catch (error) {
      console.error("nexus-api request failed", {
        error_type: error instanceof Error ? error.name : "unknown",
      });
      return json({ error: "The request could not be completed." }, 502);
    }
  }),
);
