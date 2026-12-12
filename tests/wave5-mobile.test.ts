import { createElement } from "react";
import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CatalogDisclosure } from "@/components/exam/catalog-disclosure";
import { CatalogPagination } from "@/components/exam/catalog-pagination";
import { ExamSeoLandingGate } from "@/components/exam/exam-seo-landing-gate";

vi.mock("server-only", () => ({}));

describe("Mobile catalog and exam entry", () => {
  it("renders a single set of filter links with the selected value outside the collapsed panel", () => {
    const html = renderToStaticMarkup(jsx(CatalogDisclosure, {
      label: "Bộ đề",
      value: "Cambridge Academic",
      children: createElement("a", { href: "/tests?source=cambridge" }, "Cambridge"),
    }));
    const panelId = html.match(/aria-controls="([^"]+)"/)?.[1];
    expect(panelId).toBeTruthy();
    expect(html).toContain(`id="${panelId}"`);
    expect(html).toContain('aria-expanded="false"');
    expect(html.split("</button>")[0]).toContain("Cambridge Academic");
    expect(html.match(/href="\/tests\?source=cambridge"/g)).toHaveLength(1);
  });

  it("names icon-only pagination controls and keeps the selected collection on both sides", () => {
    const html = renderToStaticMarkup(createElement(CatalogPagination, {
      currentPage: 5, totalPages: 12, totalItems: 288, startIndex: 97, endIndex: 120,
      basePath: "/tests", queryParams: { skill: "listening", source: "cambridge", book: 19 },
    }));
    for (const page of [4, 6]) {
      expect(html).toContain(`/tests?skill=listening&amp;source=cambridge&amp;book=19&amp;page=${page}`);
    }
    expect(html).toContain('aria-label="Trang trước"');
    expect(html).toContain('aria-label="Trang sau"');
    expect(html).toMatch(/aria-current="page"[^>]*>5<\/span>/);
  });

  it.each(["reading", "listening", "speaking", "writing"] as const)(
    "preserves the requested %s URL with one accessible link for both breakpoints", (skill) => {
      const pathname = `/${skill === "reading" || skill === "listening" ? "tests" : skill}/sample`;
      const loginHref = "/auth?next=" + encodeURIComponent(pathname + "?mode=part&part=2");
      const html = renderToStaticMarkup(createElement(ExamSeoLandingGate, {
        skill, slug: "sample", titleVi: "Đề mẫu", titleEn: "Sample", descriptionVi: "Mô tả",
        descriptionEn: "Description", module: "academic", durationMinutes: 60,
        questionCount: 40, pathname, loginHref, isEn: false,
      }));
      const links = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? [];
      const loginLinks = links.filter(link => link.includes(`href="${loginHref}"`));
      expect(loginLinks).toHaveLength(1);
      expect(loginLinks[0]).toContain("Đăng nhập để làm bài");
      expect(loginLinks[0]).toContain("whitespace-normal");
      expect(loginLinks[0]).not.toContain("<button");
    }
  );
});
