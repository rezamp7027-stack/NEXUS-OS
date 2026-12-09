const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UUID_PATTERN = REQUEST_ID_PATTERN;

export type WorkspaceRole = "owner" | "admin" | "analyst" | "viewer";

export interface WorkspaceContext {
  workspace_id: string;
  user_id: string;
  role: WorkspaceRole;
  scopes: readonly string[];
}

type MembershipRow = { role: string };
type MembershipLookup = {
  maybeSingle(): Promise<{ data: MembershipRow | null; error: unknown }>;
};
type WorkspaceFilter = {
  eq(column: string, value: string): MembershipLookup;
};
type MembershipClient = {
  from(table: "workspace_members"): {
    select(columns: "role"): {
      eq(column: "workspace_id", value: string): WorkspaceFilter;
    };
  };
};

const ROLE_SCOPES: Record<WorkspaceRole, readonly string[]> = {
  owner: ["workspace:read", "workspace:write", "workspace:admin", "audit:read", "approvals:read", "research:write", "financial:backtest"],
  admin: ["workspace:read", "workspace:write", "workspace:admin", "audit:read", "approvals:read", "research:write", "financial:backtest"],
  analyst: ["workspace:read", "research:write", "financial:backtest"],
  viewer: ["workspace:read"],
};

export function resolveRequestId(request: Request): string {
  const supplied = request.headers.get("x-request-id")?.trim();
  return supplied && REQUEST_ID_PATTERN.test(supplied) ? supplied : crypto.randomUUID();
}

export async function resolveWorkspaceContext(
  client: unknown,
  userId: string,
  workspaceId: string,
): Promise<
  | { ok: true; context: WorkspaceContext }
  | { ok: false; reason: "not_member" | "lookup_failed" | "invalid_context" }
> {
  if (!UUID_PATTERN.test(userId) || !UUID_PATTERN.test(workspaceId)) {
    return { ok: false, reason: "invalid_context" };
  }
  const db = client as MembershipClient;
  const { data, error } = await db
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) return { ok: false, reason: "lookup_failed" };
  if (!data) return { ok: false, reason: "not_member" };
  if (!Object.hasOwn(ROLE_SCOPES, data.role)) {
    return { ok: false, reason: "lookup_failed" };
  }

  const role = data.role as WorkspaceRole;
  return {
    ok: true,
    context: {
      workspace_id: workspaceId,
      user_id: userId,
      role,
      scopes: ROLE_SCOPES[role],
    },
  };
}

function errorCode(status: number): string {
  if (status === 400 || status === 422) return "validation_error";
  if (status === 401) return "authentication_required";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 413) return "payload_too_large";
  if (status === 429) return "rate_limited";
  if (status === 502) return "upstream_error";
  if (status === 503) return "service_unavailable";
  return "request_failed";
}

export function coreResponse(
  body: unknown,
  status: number,
  requestId: string,
): Response {
  let payload = body;
  if (status >= 400) {
    const message =
      body && typeof body === "object" && "error" in body &&
        typeof (body as { error?: unknown }).error === "string"
        ? (body as { error: string }).error
        : "The request could not be completed.";
    payload = {
      error: message,
      code: errorCode(status),
      request_id: requestId,
    };
  }
  return Response.json(payload, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Request-ID": requestId,
    },
  });
}
