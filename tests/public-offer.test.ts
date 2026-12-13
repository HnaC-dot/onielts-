import { renderToStaticMarkup } from "react-dom/server";
import { existsSync, readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_PRICING_PLANS, DEFAULT_PROMO_BANNER } from "@/lib/seed-data";
import PricingPage from "@/app/pricing/page";

const state = vi.hoisted(() => ({ locale: "vi" }));
vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({ getLocale: () => state.locale }));
vi.mock("next-intl", () => ({ useLocale: () => state.locale }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => null }));
vi.mock("@/lib/seo-server", () => ({ buildPublicPageMetadata: vi.fn() }));
vi.mock("@/lib/site-content", () => ({ getPublicFaqs: () => [], getServerNowMs: () => 0 }));
vi.mock("@/lib/db", () => ({
  getStorefrontPlans: () => [{ ...DEFAULT_PRICING_PLANS[0],
    features_vi: ["37 lượt chấm mỗi ngày", "Luyện 4 kỹ năng"],
    features_en: ["37 Writing checks a day", "Practise 4 skills"] }],
  getPromoBanner: () => ({ ...DEFAULT_PROMO_BANNER, is_active: false }),
}));

afterEach(() => vi.unstubAllEnvs());

it.each(["vi", "en"])("keeps monthly Free counts and only the Writing demo on the %s pricing page", async locale => {
  state.locale = locale;
  vi.stubEnv("WRITING_DEMO_ENABLED", "on");
  vi.stubEnv("AI_PREMIUM_DAILY_LIMIT", "37");
  const html = renderToStaticMarkup(await PricingPage({ searchParams: Promise.resolve({}) }));
  expect(html).toContain("/demo/writing?from=pricing");
  expect(html).not.toContain("/demo/speaking");
  expect(html).toContain(locale === "en" ? "Practise 4 skills" : "Luyện 4 kỹ năng");
  expect(html).toContain(locale === "en" ? "2 / month" : "2 lượt/tháng");
  expect(html).toContain(locale === "en" ? "reset daily" : "hạn mức riêng");
  expect(html).not.toMatch(/37 lượt|37 Writing|\d+ lượt\/ngày|\d+ \/ day/);
});

it("removes the public Speaking sample and its recording while keeping Writing", () => {
  expect(existsSync("public/audio/demo/study-v1.mp3")).toBe(false);
  expect(existsSync("src/app/demo/speaking/page.tsx")).toBe(false);
  const home = readFileSync("src/app/page.tsx", "utf8");
  expect(home).toContain("<WritingPreview");
  expect(home).not.toMatch(/SpeakingPreview|getPremiumDailyAiLimit|demo\/speaking/);
});
