export type NormalizedObservation = {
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

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const SOURCE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/;
const ASSET_CLASSES = new Set(["fx", "commodity", "equity", "crypto", "index", "other"]);
const ISO_DATETIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeObservation(value: unknown): NormalizedObservation {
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

export function deduplicateObservations(
  rows: NormalizedObservation[],
): NormalizedObservation[] {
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
