import { expect, test, type Page } from "@playwright/test";

const base = (process.env.SMOKE_BASE_URL || "http://127.0.0.1:3417").replace(/\/+$/, "");
const duck = (page: Page) => page.getByRole("button", { name: /^(Nhắn|Message) Onie/ });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("onielts_analytics_consent_v1", "denied");
    sessionStorage.setItem("onielts_mascot_invited", "1");
  });
});

test("dragging pins Onie, every gaze tracks the new center and clicking still opens the menu", async ({ page }) => {
  await page.goto(base + "/");
  const pet = duck(page);
  await expect(pet).toBeVisible();
  const atlas = await pet.locator("[data-pose]").evaluate(async (element) => {
    const image = new Image();
    image.src = getComputedStyle(element).backgroundImage.slice(5, -2);
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  });
  expect(atlas).toEqual([8 * 192, 11 * 208]);
  const start = (await pet.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(400, 340, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const center = (await pet.boundingBox())!;
  expect(center.x + center.width / 2).toBeCloseTo(400, 0);
  expect(center.y + center.height / 2).toBeCloseTo(340, 0);
  const frames = new Set<string>();
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8;
    await page.mouse.move(400 + 200 * Math.sin(angle), 340 - 200 * Math.cos(angle));
    await expect(pet.locator("[data-pose]")).toHaveAttribute("data-pose", "look-" + i);
    frames.add(await pet.locator("[data-pose]").evaluate((el) => getComputedStyle(el).backgroundPosition));
  }
  expect(frames.size).toBe(16);
  await pet.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 320 });
  await expect(pet).toBeInViewport({ ratio: 0.99999 });
  for (let i = 0; i < 3; i++) await pet.press("Shift+ArrowUp");
  // A pet dropped near the top must remain reachable over the sticky navigation.
  await pet.click({ timeout: 1500 });
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto(base + "/demo/writing");
  await expect(pet).toHaveCount(0);
});

test("real quiz answers trigger distinct feedback and a streak jump", async ({ page }) => {
  await page.goto(base + "/he-ielts");
  const sprite = duck(page).locator("[data-pose]");
  await expect(sprite).toBeVisible();
  for (const [choice, pose] of [
    ["B", "wave"],
    ["C", "wave"],
    ["B", "jump"],
    ["A", "oops"],
  ]) {
    await page
      .locator("main button")
      .filter({ has: page.getByText(choice, { exact: true }) })
      .first()
      .click();
    await expect(sprite).toHaveAttribute("data-pose", pose, { timeout: 1200 });
    if (pose !== "oops")
      await page
        .getByRole("button", { name: /Tiếp theo|Next/ })
        .first()
        .click();
  }
});

test.describe("mobile touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Onie returns to the corner instead of lingering over mobile answer buttons", async ({ page }) => {
    await page.clock.install();
    await page.goto(base + "/he-ielts");
    const pet = duck(page);
    await expect(pet).toBeVisible();
    const start = (await pet.boundingBox())!;
    await page.clock.fastForward(7000);
    await expect(pet.locator("[data-pose]")).toHaveAttribute("data-pose", "left");
    await page.clock.fastForward(1800);
    expect((await pet.boundingBox())!.x).toBeLessThan(start.x);
    await page.clock.fastForward(1100);
    await expect(pet.locator("[data-pose]")).toHaveAttribute("data-pose", "right");
    await page.clock.fastForward(1800);
    expect(await pet.boundingBox()).toEqual(start);
  });

  test("a swipe moves Onie without scrolling or opening the menu, taps look or open it", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Touch dragging uses Chromium's input protocol");
    await page.goto(base + "/");
    const pet = duck(page);
    await expect(pet).toBeVisible();
    const box = (await pet.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(56);
    expect(box.width).toBeGreaterThanOrEqual(44);
    const scroll = await page.evaluate(() => window.scrollY);
    const session = await page.context().newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 195, y: 420 }] });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await session.detach();

    const moved = (await pet.boundingBox())!;
    expect(Math.abs(moved.x + moved.width / 2 - 195)).toBeLessThan(1);
    expect(Math.abs(moved.y + moved.height / 2 - 420)).toBeLessThan(1);
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.touchscreen.tap(4, 420);
    await expect(pet.locator("[data-pose]")).toHaveAttribute("data-pose", "look-12");
    await page.touchscreen.tap(195, 420);
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});

test("reduced motion keeps Onie still and keyboard pinning survives reload until released", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto(base + "/");
  const pet = duck(page);
  const sprite = pet.locator("[data-pose]");
  await expect(sprite).toBeVisible();
  const start = (await pet.boundingBox())!;
  await page.mouse.move(200, 200);
  await page.clock.fastForward(13_000);
  await expect(sprite).toHaveAttribute("data-pose", "idle");
  expect(await sprite.evaluate((el) => el.getAnimations().length)).toBe(0);
  expect(await pet.boundingBox()).toEqual(start);

  await pet.press("ArrowLeft");
  await pet.press("Shift+ArrowUp");
  const pinned = (await pet.boundingBox())!;
  expect(pinned.x).toBeLessThan(start.x);
  expect(pinned.y).toBeLessThan(start.y);
  await page.reload();
  await expect(pet).toBeVisible();
  expect(await pet.boundingBox()).toEqual(pinned);
  await pet.press("Enter");
  await page.getByRole("button", { name: /Cho Onie chạy lại|Let Onie roam/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => pet.boundingBox()).toEqual(start);
});

test.describe("Onie's daily routine", () => {
  test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

  test("blinks, crosses the bottom in both directions, waves, jumps and checks in", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-06-04T12:00:00+07:00") });
    await page.goto(base + "/");
    const pet = duck(page);
    const sprite = pet.locator("[data-pose]");
    await expect(sprite).toHaveAttribute("data-pose", "idle");
    const start = (await pet.boundingBox())!;
    await expect
      .poll(() =>
        sprite.evaluate((el) => {
          const effect = el.getAnimations()[0]?.effect as KeyframeEffect | undefined;
          return new Set(effect?.getKeyframes().map((k) => k.backgroundPosition)).size;
        }),
      )
      .toBe(6);

    expect(await sprite.evaluate((el) => el.getAnimations()[0].effect?.getTiming().duration)).toBe(1100);
    await page.clock.fastForward(3100);
    await expect(sprite).toHaveAttribute("data-pose", "peekLeft", { timeout: 1000 });
    await page.clock.fastForward(3900);
    await expect(sprite).toHaveAttribute("data-pose", "left");
    await page.clock.fastForward(550);
    const moving = (await pet.boundingBox())!;
    expect(moving.x).toBeLessThan(start.x);
    expect(moving.y).toBe(start.y);
    await page.clock.fastForward(4600);
    const left = (await pet.boundingBox())!;
    expect(left.x).toBeLessThan(moving.x);
    await page.clock.fastForward(900);
    await expect(sprite).toHaveAttribute("data-pose", "peekRight");
    await page.clock.fastForward(2400);
    await expect(sprite).toHaveAttribute("data-pose", "wave");
    await page.clock.fastForward(7100);
    await expect(sprite).toHaveAttribute("data-pose", "right");
    await page.clock.fastForward(5000);
    expect(await pet.boundingBox()).toEqual(start);
    await page.clock.fastForward(3300);
    await expect(sprite).toHaveAttribute("data-pose", "jump");
    await page.clock.fastForward(31500);
    await expect(sprite).toHaveAttribute("data-pose", "tilt");
    await page.keyboard.press("Shift");
    await page.clock.fastForward(500);
    await expect(sprite).toHaveAttribute("data-pose", "idle");
  });

  test("gets sleepy at night in the student's time zone and responds to movement", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-06-04T23:30:00+07:00") });
    await page.goto(base + "/");
    const sprite = duck(page).locator("[data-pose]");
    await expect(sprite).toHaveAttribute("data-pose", "sleep");
    await page.mouse.move(100, 300);
    await expect(sprite).toHaveAttribute("data-pose", /^look-/);
    await page.clock.fastForward(2000);
    await expect(sprite).toHaveAttribute("data-pose", "sleep");
  });
});

test("play through every animation, hide Onie, then call Onie back from the home page", async ({ page }) => {
  await page.goto(base + "/");
  const pet = duck(page);
  await pet.click();
  const menu = page.getByRole("dialog");
  await expect(menu.getByRole("heading", { name: /Onie đang lắng nghe|Onie is listening/ })).toBeVisible();
  await expect(menu).not.toContainText("Bắp");
  await menu.getByRole("button", { name: /Góp ý trải nghiệm|Share feedback/ }).click();
  await expect(menu.locator("textarea[name='message']")).toHaveAttribute("placeholder", /Onie/);
  await expect(menu.getByRole("button", { name: /Gửi cho Onie|Send to Onie/ })).toBeVisible();
  await menu.getByRole("button", { name: /Quay lại|Back/ }).click();
  await menu.getByRole("button", { name: /Chơi cùng Onie|Play with Onie/ }).click();
  for (const pose of ["wave", "jump", "tilt", "right", "left", "oops", "review", "sleep", "peekLeft"]) {
    await expect(menu.locator("[data-pose]").last()).toHaveAttribute("data-pose", pose);
    await menu.getByRole("button", { name: /Đổi động tác|Next action/ }).click();
  }
  await page.keyboard.press("Escape");
  await pet.hover();
  await page.getByRole("button", { name: /Ẩn Onie|Hide Onie/ }).click();
  await expect(pet).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: /Gọi Onie|Show Onie/ }).click();
  await expect(pet).toBeVisible();
});

test("keyboard actions on Onie never trigger the study page's keyboard shortcuts", async ({ page }) => {
  await page.goto(base + "/");
  const pet = duck(page);
  await expect(pet).toBeVisible();
  await page.evaluate(() => {
    window.addEventListener("keydown", (event) => {
      if (["ArrowLeft", "1", " "].includes(event.key)) document.body.dataset.shortcut = event.key;
    });
  });
  await pet.press("ArrowLeft");
  await pet.press("Space");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("1");
  expect(await page.locator("body").getAttribute("data-shortcut")).toBeNull();
});

test("Onie resumes an interrupted run when the pointer stops moving", async ({ page }) => {
  await page.clock.install();
  await page.goto(base + "/");
  const pet = duck(page);
  const sprite = pet.locator("[data-pose]");
  await expect(pet).toBeVisible();
  await page.clock.fastForward(7000);
  await expect(sprite).toHaveAttribute("data-pose", "left");
  await page.clock.fastForward(2200);
  await page.mouse.move(180, 180);
  await expect(sprite).toHaveAttribute("data-pose", /^look-/);
  const paused = (await pet.boundingBox())!;
  await page.clock.fastForward(850);
  await expect(sprite).toHaveAttribute("data-pose", "left", { timeout: 1000 });
  await page.clock.fastForward(650);
  expect((await pet.boundingBox())!.x).toBeLessThan(paused.x);
});

test("the updated Onie illustrations load in the warm-up, quiz and vocabulary page", async ({ page }) => {
  await page.goto(base + "/");
  const companion = page.locator('img[alt^="Onie —"]').first();
  await expect(companion).toHaveAttribute("src", /mascot\/.*\.webp\?v=4/);
  await companion.evaluate((el: HTMLImageElement) => el.decode());
  await page.goto(base + "/he-ielts");
  await page.locator("main button").filter({ has: page.getByText("B", { exact: true }) }).first().click();
  await expect(page.locator('main img[alt="Onie"]').first()).toHaveAttribute("src", /blush\.webp\?v=4/);
  await page.goto(base + "/vocabulary");
  const hero = page.locator("#vocabulary-app .hero-art .onie");
  await expect(hero).toHaveCSS("background-image", /onie\.webp\?v=4/);
  await expect(duck(page)).toHaveCount(0);
});
