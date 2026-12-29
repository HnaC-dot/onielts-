import { expect, test } from "@playwright/test";

// Run only against a disposable Next dev server with no Supabase connection.
const base = process.env.ADMIN_DEMO_URL;
test.skip(!base || !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base), "Requires a local demo server");
test.use({ baseURL: base, reducedMotion: "reduce" });

test.beforeEach(async ({ page }) => {
  const response = await page.request.post("/api/auth/session", {
    headers: { origin: base! },
    data: { action: "demo_switch", userId: "demo-admin-003" },
  });
  expect(response.ok()).toBeTruthy();
});

test("tablet reorder retains focus and a failed save leaves the draft editable", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto("/admin/appearance");
  const picker = page.getByLabel("Khu vực tùy chỉnh");
  await expect(picker.locator("option")).toHaveCount(11);
  const moves = page.getByRole("button", { name: /^Di chuyển .+ xuống$/ });
  const firstMove = await moves.first().getAttribute("aria-label");
  await moves.first().press("Enter");
  await expect(moves.nth(1)).toHaveAttribute("aria-label", firstMove!);
  await expect(moves.nth(1)).toBeFocused();

  await page.route("**/api/admin/appearance", route =>
    route.fulfill({ status: 500, json: { error: "Lưu nháp thất bại." } }));
  await page.getByRole("button", { name: "Lưu nháp", exact: true }).click();
  await expect(page.getByText("Lưu nháp thất bại.").first()).toBeVisible();
  await expect(moves.nth(1)).toHaveAttribute("aria-label", firstMove!);
  await page.getByRole("button", { name: "Xuất bản", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Xuất bản", exact: true })).toBeFocused();
});

test("blog content survives HTML mode, mobile preview and the media dialog", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/admin/blog/new");
  await page.locator("#blog-title").fill("Bài thử IELTS");
  const editor = page.locator('[contenteditable="true"]').first();
  await editor.fill("IELTS editor test");
  await page.getByRole("button", { name: "HTML", exact: true }).click();
  await page.getByRole("button", { name: "Trực quan", exact: true }).click();
  await expect(editor).toContainText("IELTS editor test");
  await page.getByRole("button", { name: "Xem trước", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("IELTS editor test");
  await page.keyboard.press("Escape");
  const image = page.getByTitle("Chèn ảnh từ Thư viện Media");
  await image.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.keyboard.press("Escape");
  await expect(image).toBeFocused();
  await expect(editor).toContainText("IELTS editor test");
});
