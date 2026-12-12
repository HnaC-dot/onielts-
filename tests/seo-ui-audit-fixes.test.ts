import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  canonicalizeSkillNavHref,
  DEFAULT_PUBLIC_FOOTER_COLUMNS,
  DEFAULT_PUBLIC_HEADER_MENU,
  publicFooterNavigation,
  publicHeaderNavigation,
} from "@/lib/appearance-shared";
import {
  buildPaginatedHref,
  CATALOG_PAGE_SIZE,
  paginateItems,
  parsePageParam,
} from "@/components/exam/catalog-pagination";
import {
  buildNextMetadata,
  cleanMetaDescription,
  syncDynamicTestCountDescription,
  truncateMetaDescription,
} from "@/lib/seo";

describe("Technical SEO & UI Audit Fixes", () => {
  const root = process.cwd();

  it("canonicalizes /tests?skill=reading and /tests?skill=listening in default and legacy menus", () => {
    expect(canonicalizeSkillNavHref("/tests?skill=reading")).toBe("/tests/reading");
    expect(canonicalizeSkillNavHref("/tests?skill=listening")).toBe("/tests/listening");
    expect(
      canonicalizeSkillNavHref("/tests?skill=reading&source=cambridge&module=academic")
    ).toBe("/tests?skill=reading&source=cambridge&module=academic");

    const defaultHeaderHrefs = DEFAULT_PUBLIC_HEADER_MENU.map((i) => i.href);
    expect(defaultHeaderHrefs).toContain("/tests/reading");
    expect(defaultHeaderHrefs).toContain("/tests/listening");
    expect(defaultHeaderHrefs).not.toContain("/tests?skill=reading");
    expect(defaultHeaderHrefs).not.toContain("/tests?skill=listening");

    const projectedHeader = publicHeaderNavigation([
      {
        id: "legacy-r",
        labelVi: "IELTS Reading",
        labelEn: "IELTS Reading",
        href: "/tests?skill=reading",
        icon: "BookOpen",
        visible: true,
        children: [],
      },
      {
        id: "legacy-l",
        labelVi: "IELTS Listening",
        labelEn: "IELTS Listening",
        href: "/tests?skill=listening",
        icon: "Headphones",
        visible: true,
        children: [],
      },
    ]);
    expect(projectedHeader.map((i) => i.href)).toContain("/tests/reading");
    expect(projectedHeader.map((i) => i.href)).toContain("/tests/listening");

    const footerHrefs = publicFooterNavigation(DEFAULT_PUBLIC_FOOTER_COLUMNS)
      .flatMap((c) => c.links)
      .map((l) => l.href);
    expect(footerHrefs).toContain("/tests/reading");
    expect(footerHrefs).toContain("/tests/listening");
    expect(footerHrefs).not.toContain("/tests?skill=reading");
  });

  it("keeps Flashcards in the account navigation and exposes all CMS links in the responsive drawer", () => {
    const headerSrc = fs.readFileSync(
      path.join(root, "src/components/site-header.tsx"),
      "utf8"
    );
    expect(headerSrc).toContain("!isFlashcardsLink(item.href)");
    expect(headerSrc).toContain('href="/flashcards"');
    expect(headerSrc).toContain('aria-current={active ? "page" : undefined}');
    expect(headerSrc).toContain('id="header-navigation-drawer"');
    expect(headerSrc).toContain("visibleNavItems.map");
    expect(headerSrc).toContain("hasExtraNavItems");
  });

  it("renders /luyen-nghe H1 synchronously before Suspense DB fetch and uses horizontal mobile footer columns", () => {
    const luyenNgheSrc = fs.readFileSync(
      path.join(root, "src/app/luyen-nghe/page.tsx"),
      "utf8"
    );
    const h1Pos = luyenNgheSrc.indexOf("<h1");
    const suspensePos = luyenNgheSrc.indexOf("<Suspense");
    expect(h1Pos).toBeGreaterThan(-1);
    expect(suspensePos).toBeGreaterThan(h1Pos);

    const footerSrc = fs.readFileSync(
      path.join(root, "src/components/site-footer.tsx"),
      "utf8"
    );
    expect(footerSrc).toContain("lg:col-span-3 grid-cols-3");
  });

  it("paginates test catalogs cleanly at 24 tests/page and omits page=1 from canonical hrefs", () => {
    expect(CATALOG_PAGE_SIZE).toBe(24);
    expect(parsePageParam(undefined)).toBe(1);
    expect(parsePageParam("0")).toBe(1);
    expect(parsePageParam("-3")).toBe(1);
    expect(parsePageParam("abc")).toBe(1);
    expect(parsePageParam("3")).toBe(3);

    const sample = Array.from({ length: 55 }, (_, i) => i + 1);
    const p1 = paginateItems(sample, 1);
    expect(p1.pageItems).toHaveLength(24);
    expect(p1.totalPages).toBe(3);
    expect(p1.startIndex).toBe(1);
    expect(p1.endIndex).toBe(24);

    const p3 = paginateItems(sample, 99);
    expect(p3.currentPage).toBe(3);
    expect(p3.pageItems).toHaveLength(7);
    expect(p3.startIndex).toBe(49);
    expect(p3.endIndex).toBe(55);

    expect(buildPaginatedHref("/tests", { skill: "all" }, 1)).toBe("/tests");
    expect(buildPaginatedHref("/tests/reading", { source: "cambridge" }, 1)).toBe(
      "/tests/reading?source=cambridge"
    );
    expect(buildPaginatedHref("/tests/reading", { source: "cambridge" }, 2)).toBe(
      "/tests/reading?source=cambridge&page=2"
    );
  });

  it("eliminates '.…' punctuation artifacts in meta descriptions and syncs dynamic test count in JSON-LD", () => {
    expect(cleanMetaDescription("Historical research by Ulbe Bosma.…")).toBe(
      "Historical research by Ulbe Bosma…"
    );
    expect(cleanMetaDescription("Sample sentence, …")).toBe("Sample sentence…");

    const truncated = truncateMetaDescription(
      "This passage explores the sugar trade according to historian Ulbe Bosma. Further context continues here.",
      73
    );
    expect(truncated.endsWith("…")).toBe(true);
    expect(truncated.endsWith(".…")).toBe(false);

    const meta = buildNextMetadata({
      title: "Cambridge IELTS 21 Academic Reading Test 1",
      description: "Luyện đề Cambridge 21 với bài đọc của Ulbe Bosma.…",
      pathname: "/tests/cambridge-ielts-21-academic-reading-test-1",
    });
    expect(meta.description).toBe("Luyện đề Cambridge 21 với bài đọc của Ulbe Bosma…");
    expect(meta.openGraph?.description).toBe(
      "Luyện đề Cambridge 21 với bài đọc của Ulbe Bosma…"
    );

    expect(
      syncDynamicTestCountDescription(
        "Luyện thi IELTS miễn phí với hơn 770 đề chuẩn máy tính.",
        788
      )
    ).toBe("Luyện thi IELTS miễn phí với 788 đề thi chuẩn máy tính.");
    expect(
      syncDynamicTestCountDescription("Kho 770+ đề thi IELTS trực tuyến.", 788)
    ).toBe("Kho 788 đề thi IELTS trực tuyến.");
  });
});
