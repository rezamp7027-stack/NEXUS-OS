import { constantTimeEqual, normalizeBatchSize } from "./worker_auth.ts";

Deno.test("worker secret comparison accepts only exact matches", () => {
  if (!constantTimeEqual("secret-token-123", "secret-token-123")) {
    throw new Error("equal secrets must match");
  }
  if (constantTimeEqual("secret-token-123", "secret-token-124")) {
    throw new Error("different secrets must not match");
  }
  if (constantTimeEqual("short", "longer")) {
    throw new Error("different length secrets must not match");
  }
});

Deno.test("worker batch size is clamped to the supported range", () => {
  if (normalizeBatchSize(5) !== 5) throw new Error("valid batch size changed");
  if (normalizeBatchSize(99) !== 10) throw new Error("batch size upper bound failed");
  if (normalizeBatchSize(0) !== 1) throw new Error("batch size lower bound failed");
  if (normalizeBatchSize("5") !== 10) throw new Error("non-number should use safe default");
});
