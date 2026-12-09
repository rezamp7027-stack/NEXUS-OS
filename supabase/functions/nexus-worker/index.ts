import { withSupabase } from "npm:@supabase/server@1.9.2";
import { constantTimeEqual, normalizeBatchSize } from "./worker_auth.ts";

type Job = {
  id: string;
  workspace_id: string;
  requested_by: string;
  job_type: string;
  payload: Record<string, unknown>;
  attempts: number;
  timeout_seconds: number;
};

class NonRetryableJobError extends Error {}

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function handleWorkerRequest(req: Request, ctx: any): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const suppliedSecret = req.headers.get("x-nexus-worker-secret") ?? "";
  const { data: expectedSecret, error: secretError } =
    await ctx.supabaseAdmin.rpc("nexus_get_worker_secret");

  if (secretError || typeof expectedSecret !== "string" || expectedSecret.length < 32) {
    console.error("worker secret lookup failed", secretError?.code ?? "invalid_secret_state");
    return json({ error: "Worker authentication is unavailable." }, 503);
  }
  if (!constantTimeEqual(suppliedSecret, expectedSecret)) {
    return json({ error: "Unauthorized." }, 401);
  }

  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await req.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }

  const batchSize = normalizeBatchSize(body.batch_size);
  const workerId = `nexus-edge-${crypto.randomUUID()}`;
  const { data: jobs, error: claimError } = await ctx.supabaseAdmin.rpc(
    "nexus_claim_jobs",
    {
      p_worker_id: workerId,
      p_batch_size: batchSize,
      p_lease_seconds: 120,
    },
  );

  if (claimError) {
    console.error("worker claim failed", claimError.code ?? "unknown");
    return json({ error: "Unable to claim queue jobs." }, 503);
  }

  const claimed = Array.isArray(jobs) ? jobs as Job[] : [];
  let succeeded = 0;
  let failed = 0;

  for (const job of claimed) {
    try {
      let result: Record<string, unknown>;
      switch (job.job_type) {
        case "system.worker_health":
          result = {
            status: "ok",
            worker: "supabase-edge-worker",
            worker_id: workerId,
            job_id: job.id,
            workspace_id: job.workspace_id,
            attempt: job.attempts,
            deno_version: Deno.version.deno,
            region: Deno.env.get("SB_REGION") ?? "unknown",
            checked_at: new Date().toISOString(),
          };
          break;
        default:
          throw new NonRetryableJobError(
            `No Edge Worker handler registered for ${job.job_type}`,
          );
      }

      const { error: completeError } = await ctx.supabaseAdmin.rpc(
        "nexus_complete_job",
        {
          p_job_id: job.id,
          p_worker_id: workerId,
          p_result: result,
        },
      );
      if (completeError) throw new Error("Job acknowledgement failed.");

      succeeded += 1;
    } catch (error) {
      const retryable = !(error instanceof NonRetryableJobError);
      const message = error instanceof Error ? error.message : "Unknown worker error.";
      const { error: failError } = await ctx.supabaseAdmin.rpc("nexus_fail_job", {
        p_job_id: job.id,
        p_worker_id: workerId,
        p_error: {
          code: retryable ? "edge_worker_error" : "handler_not_registered",
          message: message.slice(0, 1000),
        },
        p_retryable: retryable,
      });
      if (failError) {
        console.error("worker failure acknowledgement failed", failError.code ?? "unknown");
      }
      failed += 1;
    }
  }

  return json({
    worker_id: workerId,
    claimed: claimed.length,
    succeeded,
    failed,
    processed_at: new Date().toISOString(),
  });
}

Deno.serve(
  withSupabase(
    { auth: "publishable" },
    async (req, ctx) => await handleWorkerRequest(req, ctx),
  ),
);
