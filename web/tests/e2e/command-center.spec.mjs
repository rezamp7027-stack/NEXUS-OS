import { test, expect } from "@playwright/test";

const supabaseMock = [
"let currentSession = null;",
"export function createClient() {",
"  return {",
"    auth: {",
"      getSession: async () => ({ data: { session: currentSession }, error: null }),",
"      signInWithPassword: async () => { currentSession = { access_token: 'e2e-access-token', user: { id: '00000000-0000-4000-8000-0000000000aa', email: 'operator@nexus.test' } }; return { data: { session: currentSession }, error: null }; },",
"      signUp: async ({ email }) => email === \"blocked@nexus.test\" ? ({ data: {}, error: { code: \"email_address_not_authorized\", message: \"Email address not authorized\" } }) : ({ data: { session: null, user: { identities: [{ id: 'new-user' }] } }, error: null }),",
"      resend: async () => ({ error: null }),",
"      resetPasswordForEmail: async () => ({ error: null }),",
"      updateUser: async () => ({ error: null }),",
"      refreshSession: async () => ({ data: { session: currentSession }, error: null }),",
"      signOut: async () => { currentSession = null; return { error: null }; },",
"      onAuthStateChange: (callback) => { globalThis.__nexusAuthCallback = callback; return { data: { subscription: { unsubscribe() {} } } }; }",
"    },",
"    from: () => ({ select: async () => ({ data: [], error: null, count: 0 }) })",
"  };",
"}"
].join("\n");

async function mockBackend(page) {
  let hasImportedMarketData = false;
  await page.route("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/+esm", route =>
    route.fulfill({ status: 200, contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: supabaseMock })
  );
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.route("https://fonts.gstatic.com/**", route => route.abort());
  await page.route("**/functions/v1/**", async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    console.log("[mock api]", method, path);
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, apikey, content-type, x-client-info", "access-control-allow-methods": "GET, POST, OPTIONS" };
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    let body = {};
    if (path.endsWith("/workspaces") && method === "GET") {
      body = [{ id: "00000000-0000-4000-8000-000000000001", name: "Demo Workspace", slug: "demo", created_at: "2026-12-01T10:00:00Z" }];
    } else if (path.endsWith("/overview")) {
      body = { role: "owner", data_sources: { active: 2 }, ingestion_runs: { completed: 3 }, alerts_by_status: { open: 1 } };
    } else if (path.endsWith("/data-sources")) {
      body = [{ id: "source-001", name: "Market Feed", source_type: "csv", status: "active", created_at: "2026-12-01T10:00:00Z" }];
    } else if (path.endsWith("/ingestion-runs")) {
      body = [{ id: "ingest-001", status: "completed", records_seen: 25, records_written: 24, created_at: "2026-12-01T10:00:00Z" }];
    } else if (path.endsWith("/market-observations") && method === "GET") {
      body = hasImportedMarketData ? [
        { id: "obs-001", observed_at: "2026-12-01T10:00:00Z", price: 2350.25, currency: "USD", source_key: "test-feed", market_assets: { symbol: "XAUUSD", asset_class: "commodity" } },
        { id: "obs-002", observed_at: "2026-12-01T10:05:00Z", price: 2352.10, currency: "USD", source_key: "test-feed", market_assets: { symbol: "XAUUSD", asset_class: "commodity" } }
      ] : [{ id: "obs-001", observed_at: "2026-12-01T10:00:00Z", price: 2350.25, currency: "USD", source_key: "test-feed", market_assets: { symbol: "XAUUSD", asset_class: "commodity" } }];
    } else if (path.endsWith("/alerts")) {
      body = [{ id: "alert-001", title: "Feed delay detected", body: "Source latency above threshold", severity: "warning", status: "open", created_at: "2026-12-01T10:00:00Z" }];
    } else if (path.endsWith("/approvals")) {
      body = [];
    } else if (path.endsWith("/strategy-lab-runs")) {
      body = [{ id: "run-001", strategy_key: "liquidity-test", symbol: "XAUUSD", entry_timeframe: "5m", metrics: { trades: 100, win_rate_pct: 42, profit_factor: 1.2, expectancy_R: 0.1 }, status: "completed" }];
    } else if (path.endsWith("/strategy-backtests/backtest-001/trades")) {
      body = [{ side: "Long", leg: "target", entry_time: "2026-12-01T10:00:00Z", exit_time: "2026-12-01T10:15:00Z", entry_price: 2300, stop_price: 2290, target_price: 2320, exit_price: 2320, result_r: 2, exit_reason: "target_hit" }];
    } else if (path.endsWith("/strategy-backtests")) {
      body = [{ id: "backtest-001", strategy_key: "liquidity-v2", symbol: "XAUUSD", entry_timeframe: "5m", structure_timeframe: "1h", metrics: { trades: 25, win_rate_pct: 44, profit_factor: 1.35, expectancy_R: 0.22 }, status: "completed" }];
    } else if (path.endsWith("/market-observations") && method === "POST") {
      hasImportedMarketData = true;
      body = { status: "succeeded", records_written: 2, records_seen: 2 };
      return route.fulfill({ status: 201, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
    } else if (path.endsWith("/health")) {
      body = { status: "authenticated", service: "nexus-api" };
    }
    return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
  });
}

async function signIn(page) {
  await page.goto("/legacy.html");
  await expect(page.locator("#auth-view")).toBeVisible();
  await page.locator("#auth-email").fill("operator@nexus.test");
  await page.locator("#auth-password").fill("StrongPassword123");
  await page.locator("#auth-login").click();
  await expect(page.locator("#app-view")).toBeVisible();
  await page.waitForTimeout(300);
  console.log("[after sign in] toast=", await page.locator("#toast").textContent(), "content=", (await page.locator("#page-content").innerText()).slice(0,250));
  await expect(page.locator("#workspace-pill")).toHaveText("Demo Workspace");
}

test.beforeEach(async ({ page }) => {
  await mockBackend(page);
});

test("sign-in loads the enterprise dashboard and live workspace data", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await signIn(page);
  await expect(page.getByText("XAUUSD").first()).toBeVisible();
  await expect(page.locator(".metric-card")).toHaveCount(4);
  await expect(page.locator(".chart-empty [data-go='markets']")).toBeVisible();
  await page.locator('[data-page="sources"]').click();
  await expect(page.getByText("Market Feed")).toBeVisible();
  expect(pageErrors).toEqual([]);
});


test("first sign-in automatically provisions an owner workspace", async ({ page }) => {
  let createdWorkspace = null;
  let workspaceExists = false;
  await page.route("**/functions/v1/nexus-api/workspaces", async route => {
    const method = route.request().method();
    if (method === "GET") {
      const rows = workspaceExists ? [createdWorkspace] : [];
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) });
    }
    if (method === "POST") {
      const payload = route.request().postDataJSON();
      createdWorkspace = { id: "00000000-0000-4000-8000-000000000099", ...payload, created_at: "2026-12-02T10:00:00Z" };
      workspaceExists = true;
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ id: createdWorkspace.id, status: "created" }) });
    }
    return route.fallback();
  });
  await page.goto("/legacy.html");
  await page.locator("#auth-email").fill("operator@nexus.test");
  await page.locator("#auth-password").fill("StrongPassword123");
  await page.locator("#auth-login").click();
  await expect(page.locator("#app-view")).toBeVisible();
  await expect(page.locator("#workspace-pill")).toHaveText("فضای کاری من");
  expect(createdWorkspace).toMatchObject({ name: "فضای کاری من", slug: "nexus-00000000" });
  await expect(page.locator(".metric-card")).toHaveCount(4);
});

test("new workspace becomes active immediately after creation", async ({ page }) => {
  await signIn(page);
  const original = { id: "00000000-0000-4000-8000-000000000001", name: "Demo Workspace", slug: "demo", created_at: "2026-12-01T10:00:00Z" };
  const created = { id: "00000000-0000-4000-8000-000000000077", name: "Research Workspace", slug: "research-workspace", created_at: "2026-12-02T10:00:00Z" };
  let workspaces = [original];
  await page.route("**/functions/v1/nexus-api/workspaces", async route => {
    if (route.request().method() === "GET") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(workspaces) });
    }
    if (route.request().method() === "POST") {
      workspaces = [created, original];
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ id: created.id, status: "created" }) });
    }
    return route.fallback();
  });
  await page.locator("#workspace-select").selectOption("__create__");
  await page.locator("#workspace-name").fill(created.name);
  await page.locator("#workspace-slug").fill(created.slug);
  await page.locator("#create-workspace").click();
  await expect(page.locator("#workspace-pill")).toHaveText(created.name);
  await expect(page.locator("#workspace-select")).toHaveValue(created.id);
});

test("workspace selector exposes creation of additional workspaces", async ({ page }) => {
  await signIn(page);
  await page.locator("#workspace-select").selectOption("__create__");
  await expect(page.locator("#workspace-name")).toBeVisible();
  await expect(page.locator("#workspace-slug")).toHaveValue("nexus-00000000-2");
  await page.locator("#cancel-workspace-create").click();
  await expect(page.locator("#workspace-pill")).toHaveText("Demo Workspace");
});

test("navigation, search and language switch work", async ({ page }) => {
  await signIn(page);
  await page.locator('[data-page="markets"]').click();
  await expect(page.locator("#table-search")).toBeVisible();
  await page.locator("#table-search").fill("XAUUSD");
  await expect(page.getByText("XAUUSD").first()).toBeVisible();
  await page.locator("#lang-btn").click();
  await expect(page.locator("#page-content")).toContainText("Latest market observations");
});

test("CSV import validates, previews and submits a valid file", async ({ page }) => {
  await signIn(page);
  await page.locator('[data-page="markets"]').click();
  await page.locator("#csv-file").setInputFiles({
    name: "market.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("symbol,asset_class,price,currency,observed_at,retrieved_at\nXAUUSD,commodity,2350.25,USD,2026-12-01T10:00:00Z,2026-12-01T10:01:00Z\nXAUUSD,commodity,2352.10,USD,2026-12-01T10:05:00Z,2026-12-01T10:06:00Z")
  });
  await expect(page.locator("#csv-preview")).toBeVisible();
  await expect(page.locator("#import-csv")).toBeEnabled();
  await page.locator("#import-csv").click();
  await expect(page.locator("#toast")).toContainText("با موفقیت ثبت شدند");
  await page.locator('[data-page="overview"]').click();
  await expect(page.locator(".trend-svg")).toBeVisible();
  await expect(page.locator(".chart-empty [data-go='markets']")).toHaveCount(0);
});

test("mobile navigation opens without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.locator("#mobile-menu").click();
  await expect(page.locator("#sidebar")).toHaveClass(/open/);
  const dimensions = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(dimensions.width).toBeLessThanOrEqual(dimensions.viewport + 1);
});

test("registration validates password confirmation and exposes confirmation guidance", async ({ page }) => {
  await page.goto("/legacy.html");
  await page.locator("#auth-signup").click();
  await expect(page.locator("#auth-confirm-password")).toBeVisible();
  await page.locator("#auth-email").fill("new-user@nexus.test");
  await page.locator("#auth-password").fill("StrongPassword123");
  await page.locator("#auth-confirm-password").fill("DifferentPassword123");
  await page.locator("#auth-login").click();
  await expect(page.locator("#auth-feedback")).toContainText("تکرار رمز عبور یکسان نیست");
  await page.locator("#auth-confirm-password").fill("StrongPassword123");
  await page.locator("#auth-login").click();
  await expect(page.locator("#auth-feedback")).toContainText("لینک ارسال‌شده به ایمیل");
  await expect(page.locator("#auth-resend")).toBeVisible();
});

test("password recovery requires matching confirmation before updating", async ({ page }) => {
  await page.goto("/legacy.html");
  await page.evaluate(() => globalThis.__nexusAuthCallback("PASSWORD_RECOVERY", null));
  await expect(page.locator("#auth-title")).toContainText("تنظیم رمز عبور جدید");
  await expect(page.locator("#auth-confirm-password")).toBeVisible();
  await page.locator("#auth-password").fill("NewStrongPassword123");
  await page.locator("#auth-confirm-password").fill("NotTheSame123");
  await page.locator("#auth-login").click();
  await expect(page.locator("#auth-feedback")).toContainText("تکرار رمز عبور یکسان نیست");
  await page.locator("#auth-confirm-password").fill("NewStrongPassword123");
  await page.locator("#auth-login").click();
  await expect(page.locator("#auth-title")).toContainText("ورود به NEXUS OS");
  await expect(page.locator("#auth-feedback")).toContainText("رمز عبور با موفقیت تغییر کرد");
});

test("confirmation resend and password reset requests return inline status", async ({ page }) => {
  await page.goto("/legacy.html");
  await page.locator("#auth-email").fill("operator@nexus.test");
  await page.locator("#auth-resend").click();
  await expect(page.locator("#auth-feedback")).toContainText("لینک تازه ارسال می‌شود");
  await page.locator("#auth-reset").click();
  await expect(page.locator("#auth-feedback")).toContainText("لینک بازیابی ارسال می‌شود");
});

test("SMTP restrictions are explained instead of showing an opaque provider error", async ({ page }) => {
  await page.goto("/legacy.html");
  await page.locator("#auth-signup").click();
  await page.locator("#auth-email").fill("blocked@nexus.test");
  await page.locator("#auth-password").fill("StrongPassword123");
  await page.locator("#auth-confirm-password").fill("StrongPassword123");
  await page.locator("#auth-login").click();
  await expect(page.locator("#auth-feedback")).toContainText("SMTP اختصاصی");
});

test("sign-out returns the user to the authentication screen", async ({ page }) => {
  await signIn(page);
  await expect(page.locator("#logout-btn")).toBeVisible();
  await expect(page.locator("#logout-btn")).toContainText("خروج");
  await page.locator("#logout-btn").click();
  await expect(page.locator("#auth-view")).toBeVisible();
  await expect(page.locator("#app-view")).toBeHidden();
  await expect(page.locator("#auth-title")).toContainText("ورود");
});

test("strategy page exposes persisted XAUUSD backtests and their trade ledger", async ({ page }) => {
  await signIn(page);
  await page.locator('[data-page="strategy"]').click();
  await expect(page.getByText("بک‌تست‌های XAUUSD")).toBeVisible();
  await page.locator(".view-backtest-trades").click();
  await expect(page.locator("#detail-modal")).toBeVisible();
  await expect(page.locator("#detail-body")).toContainText("Long");
  await expect(page.locator("#detail-body")).toContainText("target_hit");
});
