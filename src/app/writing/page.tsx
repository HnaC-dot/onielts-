import { catalogMetadata, catalogSelection } from "@/lib/catalog-seo";
import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import {
  buildBreadcrumbJsonLd,
  buildCollectionItemListJsonLd,
  serializeJsonLd,
} from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { getCatalogCards } from "@/lib/catalog-cards";
import { getWritingExercises } from "@/lib/db";
import { CatalogPagination } from "@/components/exam/catalog-pagination";
import { PracticeGuideLinks } from "@/components/exam/practice-guide-links";
import { ForecastClusterStrip } from "@/components/seo/forecast-cluster-strip";
import {
  PublicBreadcrumb,
  PublicFilterPill,
  PublicPageHeader,
  PublicPageShell,
  publicPageStyles as ps,
} from "@/components/public/page-shell";
import {
  UnifiedTestCardGrid,
  type UnifiedTestCardItem,
} from "@/components/exam/unified-test-cards";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ source?: string | string[]; page?: string | string[] }>;
}) {
  const [params, tests, locale] = await Promise.all([
    searchParams,
    getCatalogCards("writing"),
    getLocale(),
  ]);
  const selected = catalogSelection(
    tests,
    (t) => t.source,
    params,
    "source",
    "/writing",
    process.env.IELTS_CATALOG_PAGINATION === "off"
  );
  return buildPublicPageMetadata(
    catalogMetadata("Writing", selected, locale === "en")
  );
}

export default async function WritingCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string | string[]; page?: string | string[] }>;
}) {
  const [locale, params, tests, writingExercises] = await Promise.all([
    getLocale(),
    searchParams,
    getCatalogCards("writing"),
    getWritingExercises(false),
  ]);
  const isEn = locale === "en";
  const {
    filter: selectedSource,
    canonical,
    pagination,
  } = catalogSelection(
    tests,
    (t) => t.source,
    params,
    "source",
    "/writing",
    process.env.IELTS_CATALOG_PAGINATION === "off"
  );
  const cards = pagination.pageItems;

  const sourceCounts = new Map<string, number>();
  for (const t of tests) {
    sourceCounts.set(t.source, (sourceCounts.get(t.source) ?? 0) + 1);
  }
  const collections = Array.from(sourceCounts.entries()).map(([source, count]) => ({
    source,
    count,
  }));

  const breadcrumb = buildBreadcrumbJsonLd([
    { name: isEn ? "Home" : "Trang chủ", pathname: "/" },
    { name: isEn ? "IELTS Tests" : "Kho đề IELTS", pathname: "/tests" },
    { name: isEn ? "IELTS Writing Tests" : "Kho đề IELTS Writing", pathname: "/writing" },
  ]);
  const itemList = buildCollectionItemListJsonLd({
    name: isEn ? "IELTS Writing Practice Tests" : "Kho đề luyện thi IELTS Writing",
    description: isEn
      ? "IELTS Academic Writing Task 1 & Task 2 practice tests with Onie Band scoring."
      : "Kho đề thi IELTS Writing Task 1 & Task 2 chuẩn máy tính kèm chấm điểm với Onie theo 4 tiêu chí.",
    pathname: canonical,
    items: cards.map((t) => ({ name: t.title, pathname: `/writing/${t.slug}` })),
    maxItems: 80,
  });

  const cardItems: UnifiedTestCardItem[] = cards.map((test) => ({
    id: test.slug,
    slug: test.slug,
    skill: "writing",
    title: test.title,
    description: test.previewPrompt ?? "IELTS Academic Writing Task 1 & Task 2",
    sourceLabel: test.source.replace(/\s+Academic$/i, ""),
    moduleLabel: test.module === "academic" ? "Academic" : "General",
    durationMinutes: test.durationMinutes,
    metaSummary: `${test.taskCount} ${isEn ? "tasks" : "phần"}`,
    primaryHref: `/writing/${test.slug}`,
    secondaryAction: {
      href: `/writing/${test.slug}?part=1`,
      label: isEn ? "By Part" : "Luyện từng phần",
    },
  }));

  return (
    <PublicPageShell pattern="catalog">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumb) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemList) }}
      />

      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "IELTS Tests" : "Kho đề IELTS", href: "/tests" },
          { label: "Writing" },
        ]}
      />

      <PublicPageHeader
        title={
          isEn
            ? "IELTS Writing Practice Tests (Computer-Delivered)"
            : "Kho đề luyện thi IELTS Writing"
        }
        description={
          isEn
            ? "Select a Writing test to practise Task 1 & Task 2 on a computer-delivered interface with the original Task 1 visual."
            : "Chọn đề thi IELTS Writing (Task 1 & Task 2) để luyện viết chuẩn máy tính, kèm biểu đồ Task 1 và nhận xét chi tiết từ Onie."
        }
        headingClassName="ht-tests-h1 text-2xl sm:text-3xl font-bold"
        actions={
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full sm:flex-wrap sm:overflow-visible">
            {writingExercises.length > 0 && (
              <Link href="/writing/exercises" prefetch={false} className={ps.utilityLink}>
                {isEn ? "Sentence Upgrades" : "Nâng cấp câu"}
              </Link>
            )}
            <Link href="/writing/generator" prefetch={false} className={ps.utilityLink}>
              {isEn ? "Band 9 Generator" : "Tạo bài mẫu Band 9"}
            </Link>
            <Link
              href="/blog/forecast-writing-quy-1-2027-de-thi-va-bai-mau-band-8"
              prefetch={false}
              className={ps.utilityLink}
            >
              Forecast Q1 2027
            </Link>
            <Link href="/band-calculator" prefetch={false} className={ps.utilityLink}>
              {isEn ? "Band Calculator" : "Tính Band"}
            </Link>
          </div>
        }
      />

      <section className={ps.filterRow} aria-labelledby="writing-collection-heading">
        <div className={ps.filterMeta}>
          <h2
            id="writing-collection-heading"
            className="text-xs font-semibold text-slate-600 dark:text-slate-400"
          >
            {isEn ? "Collections" : "Bộ đề"}
          </h2>
          <span className="text-xs font-medium text-slate-600 tabular-nums dark:text-slate-400">
            {isEn ? `${pagination.totalItems} tests` : `${pagination.totalItems} đề`}
          </span>
        </div>

        <nav aria-labelledby="writing-collection-heading" className={ps.filterRail}>
          <PublicFilterPill
            href="/writing"
            label={isEn ? "All collections" : "Tất cả bộ đề"}
            active={selectedSource === "all"}
          />
          {collections.map(({ source, count }) => (
            <PublicFilterPill
              key={source}
              href={`/writing?source=${encodeURIComponent(source)}`}
              label={source.replace(/\s+Academic$/i, "")}
              count={count}
              active={selectedSource === source}
            />
          ))}
        </nav>
      </section>

      <UnifiedTestCardGrid
        items={cardItems}
        isEn={isEn}
        emptyLabel={
          isEn
            ? "No Writing tests match this filter."
            : "Không có đề Writing phù hợp với bộ lọc này."
        }
      />

      <CatalogPagination
        {...pagination}
        basePath="/writing"
        queryParams={{ source: selectedSource }}
        isEn={isEn}
      />
      {selectedSource === "all" && (
        <PracticeGuideLinks tests={tests} skill="writing" isEn={isEn} />
      )}
      <ForecastClusterStrip activeSkill="writing" isEn={isEn} variant="hub" />
    </PublicPageShell>
  );
}
