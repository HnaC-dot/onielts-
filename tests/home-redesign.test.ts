import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTranslator } from "next-intl";
import HomePage from "@/app/page";
import { publicDesktopLinks, siteHeaderVariant } from "@/components/site-navigation";
import { DEFAULT_PUBLIC_HEADER_MENU } from "@/lib/appearance-runtime";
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

it("applies the public navigation header across non-exam public routes while preserving admin and exam workspaces", () => {
  for (const pub of [
    "/",
    "/pricing",
    "/auth",
    "/profile",
    "/progress",
    "/tests",
    "/tests/reading",
    "/tests/listening",
    "/writing",
    "/writing/exercises",
    "/writing/generator",
    "/speaking",
    "/speaking/generator",
    "/vocabulary",
    "/vocabulary/cam-21-t1",
    "/blog",
    "/blog/sample-post",
    "/band-calculator",
  ]) {
    expect(siteHeaderVariant(pub), pub).toBe("public");
  }

  for (const exam of [
    "/tests/cam-20-t1",
    "/writing/task-2-sample",
    "/speaking/part-1-sample",
    "/mock-test",
    "/daily-exam",
    "/demo/writing",
  ]) {
    expect(siteHeaderVariant(exam), exam).toBe("exam");
  }

  expect(siteHeaderVariant("/admin")).toBe("admin");
  expect(siteHeaderVariant("/admin/appearance")).toBe("admin");
});

it("collapses adjacent default skills in publicDesktopLinks and appends /he-ielts once", () => {
  const visible = DEFAULT_PUBLIC_HEADER_MENU.filter((i) => i.href !== "/flashcards");
  const links = publicDesktopLinks(visible);
  expect(links[0]?.id).toBe("public-skills");
  expect(links[0]?.children?.map((c) => c.id)).toEqual([
    "hdr-ielts-r",
    "hdr-ielts-l",
    "hdr-ielts-w",
    "hdr-ielts-s",
  ]);
  expect(links.filter((l) => l.href === "/he-ielts")).toHaveLength(1);
  // Does not duplicate /he-ielts if CMS already includes it
  const withQuiz = publicDesktopLinks([
    ...visible,
    { id: "custom-quiz", labelVi: "Quiz", labelEn: "Quiz", href: "/he-ielts", icon: "Sparkles", visible: true },
  ]);
  expect(withQuiz.filter((l) => l.href === "/he-ielts")).toHaveLength(1);
});

it("portals Admin toasts into active AdminDialog top layer and ref-counts dialog scroll lock", () => {
  const toastSrc = fs.readFileSync(path.join(process.cwd(), "src/components/admin/toast-provider.tsx"), "utf8");
  expect(toastSrc).toContain("createPortal");
  expect(toastSrc).toContain("subscribeTopAdminDialog");
  expect(toastSrc).toContain("getTopAdminDialog");

  const dialogSrc = fs.readFileSync(path.join(process.cwd(), "src/components/admin/admin-dialog.tsx"), "utf8");
  expect(dialogSrc).toContain("openDialogs");
  expect(dialogSrc).toContain("savedBodyOverflow");
  expect(dialogSrc).toContain("subscribeTopAdminDialog");
});
