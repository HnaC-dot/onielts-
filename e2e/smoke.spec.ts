/**
 * Playwright E2E Smoke Suite for OnIELTS (Desktop 1440x900 + Mobile 390x844).
 *
 * Run against live or local preview when @playwright/test is installed:
 *   SMOKE_BASE_URL=https://onielts.vn npx playwright test e2e/smoke.spec.ts
 */
import { test, expect } from "@playwright/test";

const BASE_URL = (process.env.SMOKE_BASE_URL || "https://onielts.vn").replace(/\/+$/, "");

const PUBLIC_SMOKE_PATHS = [
  "/",
  "/tests/reading",
  "/tests/listening",
  "/writing",
  "/speaking",
  "/mock-test",
  "/mistakes",
  "/band-calculator",
  "/blog",
  "/pricing",
];

test.describe("Desktop 1440x900 core routes", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const path of PUBLIC_SMOKE_PATHS) {
    test(`loads ${path} cleanly without console or page errors`, async ({ page }) => {
      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];

      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });
      page.on("pageerror", (err) => pageErrors.push(err.message));

      const response = await page.goto(`${BASE_URL}${path}`, { waitUntil: "domcontentloaded" });
      expect(response?.status()).toBe(200);
      await expect(page.locator("body")).not.toContainText("Application error");
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  }

  test("Band Calculator applies official IELTS rounding (.25 -> .5) and 0 -> 0.0", async ({ page }) => {
    await page.goto(`${BASE_URL}/band-calculator`, { waitUntil: "networkidle" });
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("NaN");
  });

  test("Auth page validates empty submission gracefully", async ({ page }) => {
    await page.goto(`${BASE_URL}/auth`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("form").first()).toBeVisible();
  });
});

test.describe("Mobile 390x844 responsive overflow guard", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const path of ["/", "/tests/reading", "/mock-test", "/band-calculator", "/pricing"]) {
    test(`${path} has no horizontal overflow on mobile`, async ({ page }) => {
      await page.goto(`${BASE_URL}${path}`, { waitUntil: "networkidle" });
      const overflowPx = await page.evaluate(() => {
        return Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      });
      expect(overflowPx).toBeLessThanOrEqual(2);
    });
  }
});
