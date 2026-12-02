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
