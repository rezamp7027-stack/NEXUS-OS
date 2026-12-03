import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const api = await readFile(new URL("../../../supabase/functions/nexus-api/index.ts", import.meta.url), "utf8");
const market = await readFile(new URL("../../../supabase/functions/nexus-market/index.ts", import.meta.url), "utf8");
const ingest = await readFile(new URL("../../../supabase/functions/nexus-ingest/index.ts", import.meta.url), "utf8");
const webApi = await readFile(new URL("../../src/lib/backend.ts", import.meta.url), "utf8");
const app = await readFile(new URL("../../src/App.tsx", import.meta.url), "utf8");
const marketPage = await readFile(new URL("../../src/features/markets/MarketsPage.tsx", import.meta.url), "utf8");
const marketClient = await readFile(new URL("../../market.js", import.meta.url), "utf8");

test("workspace overview is authenticated, membership-scoped and reports persisted operational metrics", () => {
  assert.match(api, /auth:\s*"user"/);
  assert.match(api, /workspace_members/);
  for (const table of ["data_sources", "ingestion_runs", "alerts", "strategy_lab_runs", "strategy_backtest_runs", "market_observations"]) {
    assert.ok(api.includes(`from("${table}")`), `Missing workspace metric source: ${table}`);
  }
  for (const field of ["saved_strategies", "backtest_runs", "stored_market_observations"]) {
    assert.ok(api.includes(field), `Missing overview response field: ${field}`);
  }
});

test("market candle history contract validates symbols, all five timeframes and bounded history", () => {
  assert.match(api, /allowedTimeframes=\["1m","5m","10m","30m","1h"\]/);
  assert.match(api, /Math\.min\(1000/);
  assert.match(api, /market_candles/);
  assert.match(webApi, /Authorization/);
});

test("market candle history returns the newest bounded window in chronological order", () => {
  assert.match(api, /order\("open_time",\{ascending:false\}\)\.limit\(limit\)/);
  assert.match(api, /return json\(\(data\?\?\[\]\)\.reverse\(\)\)/);
});

test("market synchronization is authenticated, workspace-role checked and persists provider results", () => {
  assert.match(market, /withSupabase\(\{auth:"user"\}/);
  assert.match(market, /\["owner","admin","analyst"\]/);
  assert.match(market, /nexus_upsert_market_candles/);
  assert.match(market, /symbols_succeeded/);
  assert.match(market, /symbols_failed/);
  assert.match(market, /aggregate10m/);
});

test("CSV ingestion preserves the 5 MB and 1,000-row server limits and workspace authorization", () => {
  assert.match(ingest, /5_000_000/);
  assert.match(ingest, /body\.observations\.length\s*>\s*1000/);
  assert.match(ingest, /workspace_members/);
  assert.match(ingest, /nexus_ingest_market_observations/);
  assert.match(app, /5_000_000/);
  assert.match(app, /maxRows:1000/);
});

test("strategy and XAUUSD backtest history and trade ledgers use the existing API contracts", () => {
  for (const route of ["strategy-backtests", "strategy-lab-runs", "market-candles"]) assert.ok(api.includes(route));
  assert.match(api, /strategy_backtest_trades/);
  assert.match(api, /strategy_lab_trades/);
  assert.match(api, /XAUUSD.*5m.*1h.*bid_ask/);
});

test("authenticated API client retries POST and other requests after one successful token refresh", () => {
  assert.match(webApi, /if \(response\.status === 401\)/);
  assert.match(webApi, /if \(refreshed\.data\.session\)/);
  assert.doesNotMatch(webApi, /options\.method !== "POST"/);
  assert.match(webApi, /retryHeaders\.set\("Authorization", `Bearer \$\{refreshed\.data\.session\.access_token\}`\)/);
});

test("frontend never puts privileged Supabase credentials in browser configuration", () => {
  assert.doesNotMatch(webApi, /service_role|SUPABASE_SERVICE_ROLE_KEY|postgres(?:ql)?:\/\//i);
});

test("market terminal loads persisted history before marking exchange websocket state as live",()=>{
 assert.match(marketPage,/loadPersisted:\s*async/);
 assert.match(marketPage,/market-candles/);
 assert.match(marketClient,/options\.loadPersisted/);
 assert.match(marketClient,/Supabase history \+ /);
 assert.match(marketClient,/setFeed\(false,text\.offline\)/);
});
