import { catalogMetadata, catalogSelection } from "@/lib/catalog-seo";
import { CatalogDisclosure } from "@/components/exam/catalog-disclosure";
import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight, Clock, PenTool } from "lucide-react";
import { buildBreadcrumbJsonLd, buildCollectionItemListJsonLd, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { getCatalogCards } from "@/lib/catalog-cards";
import { getWritingExercises } from "@/lib/db";
import { CatalogPagination } from "@/components/exam/catalog-pagination";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CompletedTestBadge } from "@/components/exam/completed-test-badge";
import { PracticeGuideLinks } from "@/components/exam/practice-guide-links";
import { ForecastClusterStrip } from "@/components/seo/forecast-cluster-strip";

export async function generateMetadata({ searchParams }: {
  searchParams: Promise<{ source?: string | string[]; page?: string | string[] }>;
}) {
  const [params, tests, locale] = await Promise.all([searchParams, getCatalogCards("writing"), getLocale()]);
  const selected = catalogSelection(tests, t => t.source, params, "source", "/writing", process.env.IELTS_CATALOG_PAGINATION === "off");
  return buildPublicPageMetadata(catalogMetadata("Writing", selected, locale === "en"));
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
  const { filter: selectedSource, canonical, pagination } = catalogSelection(tests, t => t.source, params, "source", "/writing", process.env.IELTS_CATALOG_PAGINATION === "off");
  const cards = pagination.pageItems;

  const sourceCounts = new Map<string, number>();
  for (const t of tests) {
    sourceCounts.set(t.source, (sourceCounts.get(t.source) ?? 0) + 1);
  }
  const collections = Array.from(sourceCounts.entries()).map(([source, count]) => ({
    source,
    count,
  }));

  const collectionLinkClass = (active: boolean) =>
    `inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-emerald-700 ${
      active
        ? "border-emerald-700 bg-emerald-700 text-white"
        : "border-slate-300 bg-white text-slate-700 hover:border-emerald-600 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-emerald-300"
    }`;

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

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:py-10 sm:px-6 space-y-4 sm:space-y-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumb) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemList) }} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="ht-tests-h1 text-balance text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isEn
              ? "IELTS Writing Practice Tests (Computer-Delivered)"
              : "Kho đề luyện thi IELTS Writing"}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {isEn
              ? "Select a Writing test to practise Task 1 & Task 2 on a computer-delivered interface with the original Task 1 visual."
              : "Chọn đề thi IELTS Writing (Task 1 & Task 2) để luyện viết chuẩn máy tính, với ảnh biểu đồ Task 1."}
          </p>
        </div>

        <CatalogDisclosure label={isEn ? "Helpful tools" : "Công cụ hỗ trợ"}>
          <div className="flex flex-wrap items-center gap-2">
            {writingExercises.length > 0 && (
              <Link href="/writing/exercises" className={collectionLinkClass(false)}>
                {isEn ? "Sentence Upgrades" : "Nâng cấp câu"}
              </Link>
            )}
            <Link href="/blog/forecast-writing-quy-1-2027-de-thi-va-bai-mau-band-8" className={collectionLinkClass(false)}>
              {isEn ? "Forecast Q1 2027" : "Forecast Q1 2027"}
            </Link>
            <Link href="/band-calculator" className={collectionLinkClass(false)}>
              {isEn ? "Band Calculator" : "Tính Band"}
            </Link>
          </div>
        </CatalogDisclosure>
      </div>

      {/* Collection Filters */}
      <section className="flex flex-col-reverse gap-2 sm:flex-col" aria-labelledby="writing-collection-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="writing-collection-heading"
            className="max-sm:sr-only text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            {isEn ? "Test collections" : "Bộ đề"}
          </h2>
          <span className="text-xs text-slate-600 dark:text-slate-300">
            {isEn ? `${pagination.totalItems} tests` : `${pagination.totalItems} đề`}
          </span>
        </div>

        <CatalogDisclosure label={isEn ? "Collection" : "Bộ đề"} value={selectedSource === "all" ? (isEn ? "All collections" : "Tất cả bộ đề") : selectedSource.replace(/\s+Academic$/i, "")}>
          <nav
            aria-labelledby="writing-collection-heading"
            className="flex flex-wrap gap-2"
          >
            <Link
              href="/writing"
              aria-current={selectedSource === "all" ? "page" : undefined}
              className={collectionLinkClass(selectedSource === "all")}
            >
              {isEn ? "All collections" : "Tất cả bộ đề"}
            </Link>
            {collections.map(({ source, count }) => {
              const active = selectedSource === source;
              return (
                <Link
                  key={source}
                  href={`/writing?source=${encodeURIComponent(source)}`}
                  rel="nofollow"
                  prefetch={false}
                  aria-current={active ? "page" : undefined}
                  className={collectionLinkClass(active)}
                >
                  {source.replace(/\s+Academic$/i, "")}
                  <span className="text-xs opacity-80">({count})</span>
                </Link>
              );
            })}
          </nav>
        </CatalogDisclosure>
      </section>

      {pagination.totalItems === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 p-6 text-sm dark:border-slate-700">
          {isEn
            ? "No Writing tests match this filter."
            : "Không có đề Writing phù hợp với bộ lọc này."}
        </p>
      )}

      {/* Writing Tests Grid */}
      <div className="grid gap-4 sm:gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((test) => {
          const previewPrompt =
            test.previewPrompt ??
            "IELTS Academic Writing Task 1 & Task 2";

          return (
            <Card
              key={test.slug}
              className="flex min-w-0 flex-col justify-between p-4 sm:p-6 transition hover:border-emerald-300 hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge className="inline-flex items-center gap-1 border-amber-200/80 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/70 dark:text-amber-300">
                      <PenTool className="h-3.5 w-3.5" />
                      Writing
                    </Badge>
                    <Badge variant="secondary">
                      {test.source.replace(/\s+Academic$/i, "")}
                    </Badge>
                    <CompletedTestBadge slug={test.slug} isEn={isEn} />
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs text-slate-500">
                    <Clock className="h-3.5 w-3.5" />
                    {test.durationMinutes} {isEn ? "min" : "phút"}
                  </span>
                </div>

                <h2 className="mt-3 [overflow-wrap:anywhere] text-base font-bold sm:mt-3.5 text-slate-900 dark:text-white">
                  <Link href={`/writing/${test.slug}`} prefetch={false} className="hover:underline">
                    {test.title}
                  </Link>
                </h2>
                <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {previewPrompt}
                </p>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 sm:mt-5 sm:pt-4 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>{test.module === "academic" ? "Academic" : "General"}</span>
                  <span>·</span>
                  <span>
                    {test.taskCount} {isEn ? "tasks" : "phần"}
                  </span>
                </div>
                <div className="grid w-full grid-cols-[repeat(auto-fit,minmax(112px,1fr))] items-stretch gap-2 sm:flex sm:w-auto sm:items-center sm:gap-3">
                  <Link
                    href={`/writing/${test.slug}?part=1`}
                    rel="nofollow"
                    prefetch={false}
                    className="max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:justify-center max-sm:rounded-xl max-sm:border max-sm:border-slate-200 max-sm:px-2 max-sm:text-center max-sm:dark:border-slate-700 text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-400 dark:hover:text-emerald-400"
                  >
                    {isEn ? "By Part" : "Luyện từng phần"}
                  </Link>
                  <Link
                    href={`/writing/${test.slug}`}
                    className="inline-flex items-center gap-1 text-xs font-bold max-sm:min-h-11 max-sm:justify-center max-sm:rounded-xl max-sm:bg-emerald-700 max-sm:px-3 max-sm:text-center max-sm:text-white sm:text-emerald-700 hover:underline sm:dark:text-emerald-400"
                  >
                    {isEn ? "Start Test" : "Vào phòng thi"}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      <CatalogPagination {...pagination} basePath="/writing" queryParams={{ source: selectedSource }} isEn={isEn} />
      {selectedSource === "all" && <PracticeGuideLinks tests={tests} skill="writing" isEn={isEn} />}
      <ForecastClusterStrip activeSkill="writing" isEn={isEn} variant="hub" />
    </div>
  );
}
