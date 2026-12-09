const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function resolveRequestId(request: Request): string {
  const supplied = request.headers.get("x-request-id")?.trim();
  return supplied && REQUEST_ID_PATTERN.test(supplied) ? supplied : crypto.randomUUID();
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
    // Preserve the existing top-level string error field for current clients.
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
