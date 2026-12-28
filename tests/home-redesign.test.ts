import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTranslator } from "next-intl";
import HomePage from "@/app/page";
import {
  applyUiTextOverrides,
  DEFAULT_APPEARANCE_CONFIG,
  DEFAULT_HOME_SECTIONS,
  type HomeSectionId,
} from "@/lib/appearance-shared";
import en from "../messages/en.json";
import viMessages from "../messages/vi.json";

const request = vi.hoisted(() => ({
  locale: "vi",
  user: null as { id: string; isPremium: boolean } | null,
  readTests: vi.fn(() => []),
}));
let config: typeof DEFAULT_APPEARANCE_CONFIG;
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getAuthState: () => ({ user: request.user }) }));
vi.mock("@/lib/cms-appearance", () => ({ getEffectiveAppearance: () => ({ config }) }));
vi.mock("next-intl/server", () => ({
  getLocale: () => request.locale,
  getTranslations: () => createTranslator({
    locale: request.locale, namespace: "home",
    messages: applyUiTextOverrides(request.locale === "en" ? en : viMessages, config.uiTexts, request.locale),
  }),
}));
vi.mock("@/lib/db", () => ({
  getIeltsTestSummaries: request.readTests,
  getDailyLeaderboardForDate: () => [],
  getDictationLessons: () => [],
  getLearnVideos: () => [],
  getBlogPosts: () => [],
  getPronunciationSounds: () => [],
  getWritingExercises: () => [],
}));

beforeEach(() => {
  request.user = null;
  request.locale = "vi";
  request.readTests.mockClear();
  config = structuredClone(DEFAULT_APPEARANCE_CONFIG);
  vi.stubEnv("WRITING_DEMO_ENABLED", "on");
});
afterEach(() => vi.unstubAllEnvs());

function section(id: HomeSectionId) {
  return { ...DEFAULT_HOME_SECTIONS.find(item => item.id === id)!, enabled: true };
}

async function render() {
  return renderToStaticMarkup(await HomePage());
}

it("renders the sample and free action for guests, and progress without upgrade links for members", async () => {
  const guest = await render();
  expect(guest).toContain('id="hero-free-test-cta"');
  expect(guest).toContain('href="/demo/writing?from=home"');
  expect(guest).toContain("<del>");
  expect(guest).toContain("<ins>");
  request.user = { id: "learner", isPremium: true };
  const member = await render();
  expect(member).toContain('href="/progress"');
  expect(member).not.toContain('href="/pricing');
});

it("keeps custom actions and the CMS order when Writing demo is disabled", async () => {
  vi.stubEnv("WRITING_DEMO_ENABLED", "off");
  config.homepage.sections = [
    { ...section("dailyExam"), titleVi: "Thử thách hôm nay" },
    { ...section("hero"), titleVi: "Chọn đề của bạn", ctaPrimaryVi: "Mở thư viện đọc", ctaPrimaryHref: "/tests/reading" },
  ];
  const html = await render();
  expect(html).toMatch(/Thử thách hôm nay[\s\S]*Chọn đề của bạn/);
  expect(html).toMatch(/href="\/tests\/reading"[^>]*><span>Mở thư viện đọc/);
  expect(html).not.toContain("/demo/writing");
  expect(html).toContain('href="/speaking"');
});

it("respects English UI overrides for partial drafts and explicit titles over UI defaults", async () => {
  request.locale = "en";
  config.uiTexts["home.heroTitle"] = { vi: "", en: "Find your next test" };
  config.homepage.sections = [{ ...section("hero"), titleEn: "", ctaSecondaryEn: "" }];
  const html = await render();
  expect(html).toContain("Find your next test");
  expect(html).toContain(en.home.ctaSecondary);
  config.homepage.sections[0].titleEn = "Today’s Writing practice";
  expect(await render()).toContain("Today’s Writing practice");
});

it("does not fetch tests for hidden sections or expose unavailable legacy routes", async () => {
  config.features.tools = false;
  config.homepage.sections = [
    { ...section("hero"), enabled: false },
    section("tools"), section("courses"), section("conversations"), section("videos"), section("featuredBlog"),
  ];
  const html = await render();
  expect(html).toContain("Trang chủ hiện chưa có nội dung");
  expect(html).not.toMatch(/href="\/(tools|courses|conversations|mentor|demo|blog)/);
  expect(request.readTests).not.toHaveBeenCalled();
});

it("leaves a readable empty list and leaderboard without advertising invented data", async () => {
  config.homepage.sections = [section("latestTests"), section("dailyExam")];
  const html = await render();
  expect(html).toContain("Hiện chưa có đề thi được đăng.");
  expect(html).toContain("Chưa có lượt nộp bài nào hôm nay.");
  expect(request.readTests).toHaveBeenCalledWith(false);
});
