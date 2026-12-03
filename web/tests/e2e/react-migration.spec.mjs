import { test, expect } from "@playwright/test";

test("React 2.0 authentication entry renders at the repository root", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await expect(page).toHaveTitle(/NEXUS OS/);
  await expect(page.locator("#root .auth-card")).toBeVisible();
  await expect(page.locator("#root input[type=email]")).toBeVisible();
  await expect(page.locator("#root .auth-mobile-brand")).toBeHidden();
  expect(errors).toEqual([]);
});

test("React authentication supports registration and RTL mobile layout", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: /Create account|ساخت حساب/ }).click();
  await expect(page.locator("#root input[autocomplete=new-password]")).toHaveCount(2);
  const dimensions = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
    direction: document.documentElement.dir
  }));
  expect(dimensions.width).toBeLessThanOrEqual(dimensions.viewport + 1);
  expect(dimensions.direction).toBe("rtl");
});


test("authenticated dashboard uses workspace-scoped API data and displays real health state", async ({ page }) => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const apiBase = "https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-api";
  const calls = [];
  await page.addInitScript(() => {
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem("nexus-lang", "en");
    localStorage.setItem("sb-zdztrcblgsfkhroupetd-auth-token", JSON.stringify({
      access_token: "e2e-access-token",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: now + 3600,
      refresh_token: "e2e-refresh-token",
      user: {
        id: "22222222-2222-4222-8222-222222222222",
        aud: "authenticated",
        role: "authenticated",
        email: "e2e@nexus.test",
        app_metadata: { provider: "email", providers: ["email"] },
        user_metadata: {},
        created_at: new Date().toISOString()
      }
    }));
  });
  await page.route(apiBase + "/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    calls.push({ path: url.pathname, authorization: request.headers().authorization });
    let body;
    if (url.pathname.endsWith("/workspaces")) {
      body = [{ id: workspaceId, name: "E2E Workspace", slug: "e2e-workspace", created_at: "2026-01-01T00:00:00Z" }];
    } else if (url.pathname.endsWith("/health")) {
      body = { status: "authenticated", service: "nexus-api" };
    } else if (url.pathname.endsWith("/overview")) {
      body = {
        workspace_id: workspaceId, role: "owner",
        data_sources: { active: 2 }, ingestion_runs: { succeeded: 4 },
        alerts_by_status: { open: 1 }, alerts_by_severity: { high: 1 },
        approvals: { pending: 0 }, saved_strategies: 3, backtest_runs: 2, stored_market_observations: 1440
      };
    } else if (url.pathname.endsWith("/market-candles")) {
      const symbol = url.searchParams.get("symbol") || "BTCUSDT";
      body = [
        { symbol, timeframe: "1h", open_time: "2026-12-01T00:00:00Z", close_time: "2026-12-01T00:59:59Z", open: "90000", high: "91000", low: "89500", close: "90500", volume: "10", source_key: "binance-spot", ingested_at: "2026-12-01T01:00:00Z" },
        { symbol, timeframe: "1h", open_time: "2026-12-01T01:00:00Z", close_time: "2026-12-01T01:59:59Z", open: "90500", high: "92000", low: "90000", close: "91500", volume: "12", source_key: "binance-spot", ingested_at: "2026-12-01T02:00:00Z" }
      ];
    } else if (url.pathname.endsWith("/ingestion-runs")) {
      body = [{ id: "ing-1", status: "succeeded", records_seen: 4, records_written: 4, started_at: "2026-12-01T03:00:00Z" }];
    } else if (url.pathname.endsWith("/strategy-lab-runs")) {
      body = [{ id: "strategy-1", strategy_key: "Liquidity Sweep", symbol: "XAUUSD", entry_timeframe: "5m", structure_timeframe: "1h", status: "completed", created_at: "2026-12-01T04:00:00Z" }];
    } else if (url.pathname.endsWith("/strategy-backtests")) {
      body = [{ id: "backtest-1", strategy_key: "XAUUSD M5/H1", status: "completed", created_at: "2026-12-01T05:00:00Z" }];
    } else if (url.pathname.endsWith("/alerts")) {
      body = [{ id: "alert-1", title: "Test market alert", severity: "warning", status: "open", created_at: "2026-12-01T06:00:00Z" }];
    } else {
      body = { error: "Unexpected test route: " + url.pathname };
      await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".workspace-select")).toHaveValue(workspaceId);
  await expect(page.locator(".connection-pill")).toHaveClass(/is-live/);
  await expect(page.getByText(/Persisted market snapshot|نمای بازار ذخیره‌شده/)).toBeVisible();
  await expect(page.locator(".metric-card").filter({ hasText: "Saved strategies" }).locator("strong")).toHaveText("3");
  await expect(page.getByText(/Recent activity|فعالیت‌های اخیر/)).toBeVisible();
  await expect(page.getByText("Liquidity Sweep")).toBeVisible();
  await expect(page.getByText("BTC", { exact: true })).toBeVisible();
  await expect(page.locator(".market-data-foot")).toHaveClass(/is-stale/);
  expect(calls.some(x => x.path.endsWith("/health") && x.authorization === "Bearer e2e-access-token")).toBeTruthy();
  expect(calls.filter(x => x.path.endsWith("/market-candles")).length).toBe(3);
  const dimensions = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(dimensions.width).toBeLessThanOrEqual(dimensions.viewport + 1);
});

test("viewer cannot open approvals by typing the protected route directly", async ({ page }) => {
  const workspaceId = "33333333-3333-4333-8333-333333333333";
  const apiBase = "https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-api";
  await page.addInitScript(() => {
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem("sb-zdztrcblgsfkhroupetd-auth-token", JSON.stringify({
      access_token: "viewer-access-token", token_type: "bearer", expires_in: 3600,
      expires_at: now + 3600, refresh_token: "viewer-refresh-token",
      user: { id: "44444444-4444-4444-8444-444444444444", aud: "authenticated", role: "authenticated", email: "viewer@nexus.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, created_at: new Date().toISOString() }
    }));
  });
  await page.route(apiBase + "/**", async route => {
    const url = new URL(route.request().url());
    const body = url.pathname.endsWith("/workspaces")
      ? [{ id: workspaceId, name: "Viewer Space", slug: "viewer-space", created_at: "2026-01-01T00:00:00Z" }]
      : url.pathname.endsWith("/health")
        ? { status: "authenticated", service: "nexus-api" }
        : url.pathname.endsWith("/overview")
          ? { workspace_id: workspaceId, role: "viewer", data_sources: {}, ingestion_runs: {}, alerts_by_status: {}, alerts_by_severity: {}, approvals: {} }
          : [];
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
  });
  await page.goto("/#/approvals");
  await expect(page.locator(".workspace-select")).toHaveValue(workspaceId);
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole("heading", { name: /Market intelligence|هوشمندی بازار/ })).toBeVisible();
});


test("authentication layout has no horizontal overflow at all required viewport widths", async ({ page }) => {
  await page.goto("/");
  for (const width of [360, 390, 430, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator("#root .auth-card")).toBeVisible();
    const dimensions = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      viewport: window.innerWidth
    }));
    expect(dimensions.width, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(dimensions.viewport + 1);
  }
});


test("market terminal loads persisted workspace candles when exchange REST providers are unavailable", async ({ page }) => {
  const workspaceId = "55555555-5555-4555-8555-555555555555";
  const apiBase = "https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-api";
  await page.addInitScript(() => {
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem("nexus-lang", "en");
    localStorage.setItem("sb-zdztrcblgsfkhroupetd-auth-token", JSON.stringify({
      access_token: "market-access-token", token_type: "bearer", expires_in: 3600,
      expires_at: now + 3600, refresh_token: "market-refresh-token",
      user: { id: "66666666-6666-4666-8666-666666666666", aud: "authenticated", role: "authenticated", email: "market@nexus.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, created_at: new Date().toISOString() }
    }));
  });
  await page.route(apiBase + "/**", async route => {
    const url = new URL(route.request().url());
    let body;
    if (url.pathname.endsWith("/workspaces")) body = [{ id: workspaceId, name: "Market Workspace", slug: "market-workspace", created_at: "2026-01-01T00:00:00Z" }];
    else if (url.pathname.endsWith("/health")) body = { status: "authenticated", service: "nexus-api" };
    else if (url.pathname.endsWith("/overview")) body = { workspace_id: workspaceId, role: "owner", data_sources: {}, ingestion_runs: {}, alerts_by_status: {}, alerts_by_severity: {}, approvals: {}, saved_strategies: 0, backtest_runs: 0, stored_market_observations: 0 };
    else if (url.pathname.endsWith("/market-candles")) {
      const symbol = url.searchParams.get("symbol") || "BTCUSDT";
      const timeframe = url.searchParams.get("timeframe") || "5m";
      const step = timeframe === "1h" ? 3600000 : timeframe === "30m" ? 1800000 : timeframe === "10m" ? 600000 : timeframe === "1m" ? 60000 : 300000;
      body = Array.from({ length: 60 }, (_, i) => {
        const open = 90000 + i * 12;
        const at = Date.parse("2026-12-01T00:00:00Z") + i * step;
        return { symbol, timeframe, open_time: new Date(at).toISOString(), close_time: new Date(at + step - 1).toISOString(), open: String(open), high: String(open + 30), low: String(open - 20), close: String(open + 10), volume: "12", quote_volume: "1080000", source_key: "binance-spot", is_closed: true, ingested_at: new Date(at + step).toISOString() };
      });
    } else body = [];
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
  });
  await page.route("**/api/v3/**", route => route.abort());
  await page.route("**/v5/market/**", route => route.abort());
  await page.goto("/");
  await expect(page.locator(".workspace-select")).toHaveValue(workspaceId);
  await page.locator(".global-search input").fill("ETH");
  await page.locator(".global-search input").press("Enter");
  await expect(page.locator("#mkt-symbol")).toHaveValue("ETHUSDT");
  await expect(page.locator(".market-terminal")).toBeVisible();
  await expect(page.locator("#mkt-provider")).toContainText("Supabase persisted");
  await expect(page.locator("#mkt-chart-status")).toContainText("60 candles");
  await expect(page.locator("#mkt-feed-state")).toContainText("Connection lost");
  await expect(page.locator("#mkt-chart canvas").first()).toBeVisible();
});
