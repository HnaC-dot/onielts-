import { describe, expect, it, vi } from "vitest";
import { getTestSource, parseTestSource } from "@/lib/test-sources";

vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({ getLocale: async () => "vi" }));
vi.mock("@/lib/seo-server", () => ({ buildPublicPageMetadata: vi.fn() }));
vi.mock("@/lib/db", () => ({
  getIeltsTestSummaries: async () => [
    { id: "one", slug: "cambridge-reading-qa", skill: "reading", title_vi: "Cambridge Reading QA", title_en: "" },
    { id: "two", slug: "cambridge-listening-qa", skill: "listening", title_vi: "Cambridge Listening QA", title_en: "", module: "general" },
    { id: "three", slug: "forecast-reading-qa", skill: "reading", title_vi: "Forecast Reading QA", title_en: "" },
    { id: "four", slug: "cambridge-general-reading-qa", skill: "reading", title_vi: "Cambridge General Reading QA", title_en: "", module: "general" },
  ].map((item) => ({ duration_minutes: 60, module: "academic", questionCount: 40, ...item })),
}));

const source = (slug: string, title_en = "", title_vi = "") => getTestSource({ slug, title_en, title_vi });

describe("test catalog sources", () => {
  it("recognizes the imported book collections", () => {
    expect(source("cambridge-ielts-11-academic-reading-test-3")).toBe("cambridge");
    expect(source("legacy-slug", "Official Cambridge Guide to IELTS")).toBe("official-guide");
    expect(source("ielts-recent-actual-1-academic-reading-test-2")).toBe("recent-actual");
    expect(source("ielts-practice-test-plus-1-academic-reading-test-4")).toBe("practice-test-plus");
    expect(source("ielts-vol-3-academic-reading-test-1")).toBe("ielts-vol");
    expect(source("collins-practice-tests-for-ielts-2-academic-reading-test-3")).toBe("collins");
    expect(source("ielts-trainer-1-academic-reading-test-1")).toBe("trainer");
    expect(source("road-to-ielts-test-3")).toBe("road-to-ielts");
    expect(source("official-ielts-practice-materials-test-1")).toBe("official-practice");
  });

  it("groups the exact quarterly import slugs and recognizes explicit forecast titles", () => {
    expect(source("custom-free-online-test-answers-1-10")).toBe("forecast");
    expect(source("menu-unlock-patch")).toBe("forecast");
    expect(source("custom-free-online-test-answers-unknown")).toBe("other");
    expect(source("another-id", "", "Đề dự đoán Reading quý 4")).toBe("forecast");
    expect(source("new-id", "Forecast based on Cambridge themes")).toBe("forecast");
  });

  it("ignores unknown, repeated and inherited query parameters", () => {
    expect(parseTestSource("cambridge")).toBe("cambridge");
    expect(parseTestSource(["forecast", "cambridge"])).toBe("all");
    expect(parseTestSource("constructor")).toBe("all");
    expect(parseTestSource("unknown")).toBe("all");
  });
});

describe("catalog source and skill filters", () => {
  it("filters visible cards and keeps the source when switching a skill", async () => {
    const { default: TestsCatalogPage } = await import("@/app/tests/page");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = renderToStaticMarkup(await TestsCatalogPage({
      searchParams: Promise.resolve({ source: "cambridge", skill: "reading", module: "academic" }),
    }));
    expect(html).toContain("Cambridge Reading QA");
    expect(html).not.toContain("Cambridge Listening QA");
    expect(html).not.toContain("Forecast Reading QA");
    expect(html).not.toContain("Cambridge General Reading QA");
    expect(html).toContain("/tests?skill=listening&amp;source=cambridge&amp;module=academic");
    expect(html).toContain("/tests?skill=reading&amp;source=cambridge&amp;module=general");
    expect(html).toContain("Cambridge Academic");
    expect(html).toContain("Cambridge General");
    expect(html).toContain("Forecast Academic");
    expect(html).not.toContain("Forecast General");
  });
});
