import {
  deduplicateObservations,
  normalizeObservation,
  SOURCE_PATTERN,
} from "./validation.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertThrows(callback: () => unknown): void {
  let thrown = false;
  try {
    callback();
  } catch {
    thrown = true;
  }
  assert(thrown, "Expected callback to throw");
}

function observation(retrievedAt: string, price = "65000") {
  return normalizeObservation({
    symbol: "btc-usd",
    asset_class: "crypto",
    currency: "usd",
    price,
    observed_at: "2026-01-01T00:00:00Z",
    retrieved_at: retrievedAt,
    source_uri: "https://example.test/market.csv",
    license: "CC-BY-4.0",
    checksum: "sha256:example",
  });
}

Deno.test("normalizes symbols, currencies and preserves provenance", () => {
  const row = observation("2026-01-01T00:01:00Z");
  assert(row.symbol === "BTC-USD", "symbol should be normalized");
  assert(row.currency === "USD", "currency should be normalized");
  assert(row.license === "CC-BY-4.0", "license should be retained");
  assert(row.checksum === "sha256:example", "checksum should be retained");
});

Deno.test("rejects invalid prices and naive timestamps", () => {
  assertThrows(() => observation("2026-01-01T00:01:00Z", "-1"));
  assertThrows(() => normalizeObservation({
    symbol: "BTC-USD",
    asset_class: "crypto",
    currency: "USD",
    price: "1",
    observed_at: "2026-01-01T00:00:00",
    retrieved_at: "2026-01-01T00:01:00Z",
  }));
});

Deno.test("deduplicates on symbol/class/time and keeps latest retrieval", () => {
  const older = observation("2026-01-01T00:01:00Z", "64000");
  const newer = observation("2026-01-01T00:02:00Z", "65000");
  const result = deduplicateObservations([older, newer]);
  assert(result.length === 1, "duplicate observation should be collapsed");
  assert(result[0].price === "65000", "latest retrieval should win");
});

Deno.test("source keys follow the safe identifier contract", () => {
  assert(SOURCE_PATTERN.test("coingecko.demo"), "valid source key should pass");
  assert(!SOURCE_PATTERN.test("bad source key"), "spaces should be rejected");
});
