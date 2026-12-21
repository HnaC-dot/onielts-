import { catalogMetadata, catalogSelection } from "@/lib/catalog-seo";
import { CatalogDisclosure } from "@/components/exam/catalog-disclosure";
import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight, Clock, Mic } from "lucide-react";
import { buildBreadcrumbJsonLd, buildCollectionItemListJsonLd, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { getCatalogCards } from "@/lib/catalog-cards";
import { CatalogPagination } from "@/components/exam/catalog-pagination";
import { speakingStudyGuideHref } from "@/lib/practice-guides";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CompletedTestBadge } from "@/components/exam/completed-test-badge";
import { ForecastClusterStrip } from "@/components/seo/forecast-cluster-strip";

export async function generateMetadata({ searchParams }: {
  searchParams: Promise<{ source?: string | string[]; page?: string | string[] }>;
}) {
  const [params, tests, locale] = await Promise.all([searchParams, getCatalogCards("speaking"), getLocale()]);
  const selected = catalogSelection(tests, t => t.source, params, "source", "/speaking", process.env.IELTS_CATALOG_PAGINATION === "off");
  return buildPublicPageMetadata(catalogMetadata("Speaking", selected, locale === "en"));
}

export default async function SpeakingCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string | string[]; page?: string | string[] }>;
}) {
  const [locale, params, tests] = await Promise.all([
    getLocale(),
    searchParams,
    getCatalogCards("speaking"),
  ]);
  const isEn = locale === "en";
  const { filter: selectedSource, canonical, pagination } = catalogSelection(tests, t => t.source, params, "source", "/speaking", process.env.IELTS_CATALOG_PAGINATION === "off");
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
    { name: isEn ? "IELTS Speaking Tests" : "Kho đề IELTS Speaking", pathname: "/speaking" },
  ]);
  const itemList = buildCollectionItemListJsonLd({
    name: isEn ? "IELTS Speaking Practice Tests" : "Kho đề luyện thi IELTS Speaking",
    description: isEn
      ? "IELTS Speaking Parts 1–3 practice tests with examiner TTS and Onie scoring."
      : "Kho đề thi IELTS Speaking Part 1–3 kèm giọng đọc giám khảo và chấm điểm phát âm với Onie.",
    pathname: canonical,
    items: cards.map((t) => ({ name: t.title, pathname: `/speaking/${t.slug}` })),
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
              ? "IELTS Speaking Practice Tests (Parts 1–3)"
              : "Kho đề luyện thi IELTS Speaking"}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {isEn
              ? "Select a Speaking test to practise Parts 1–3 with examiner TTS, live audio recording, word-level IPA pronunciation scoring, and Band 8+ speech upgrades."
              : "Chọn đề thi IELTS Speaking (Part 1, Part 2, Part 3) để luyện nói trực tuyến: nghe câu hỏi TTS, thu âm, chấm phát âm IPA từng từ và nâng cấp bài nói."}
          </p>
        </div>

        <CatalogDisclosure label={isEn ? "Helpful tools" : "Công cụ hỗ trợ"}>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/blog/de-thi-ielts-speaking-forecast-2026-part-1-2-3" className={collectionLinkClass(false)}>
              {isEn ? "Forecast Q3 2026" : "Forecast Quý 3 2026"}
            </Link>
            <Link href="/pronunciation" className={collectionLinkClass(false)}>
              {isEn ? "IPA Pronunciation" : "Phát âm IPA"}
            </Link>
            <Link href="/band-calculator" className={collectionLinkClass(false)}>
              {isEn ? "Band Calculator" : "Tính Band"}
            </Link>
          </div>
        </CatalogDisclosure>
      </div>

      {/* Collection Filters */}
      <section className="flex flex-col-reverse gap-2 sm:flex-col" aria-labelledby="speaking-collection-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="speaking-collection-heading"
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
            aria-labelledby="speaking-collection-heading"
            className="flex flex-wrap gap-2"
          >
            <Link
              href="/speaking"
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
                  href={`/speaking?source=${encodeURIComponent(source)}`}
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
            ? "No Speaking tests match this filter."
            : "Không có đề Speaking phù hợp với bộ lọc này."}
        </p>
      )}

      {selectedSource === "all" && (
        <Link
          href={speakingStudyGuideHref}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
        >
          {isEn ? "How to practise IELTS Speaking at home" : "Lộ trình tự học IELTS Speaking tại nhà"}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}

      {/* Speaking Tests Grid */}
      <div className="grid gap-4 sm:gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((test) => {
          const totalQuestions = test.parts.reduce(
            (sum, part) => sum + part.questionCount,
            0
          );
          const topics = test.parts
            .map((p) => p.topic)
            .filter(Boolean)
            .join(" · ");

          return (
            <Card
              key={test.slug}
              className="flex min-w-0 flex-col justify-between p-4 sm:p-6 transition hover:border-emerald-300 hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge className="inline-flex items-center gap-1 border-rose-200/80 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/70 dark:text-rose-300">
                      <Mic className="h-3.5 w-3.5" />
                      Speaking
                    </Badge>
                    <Badge variant="secondary">
                      {test.source.replace(/\s+Academic$/i, "")}
                    </Badge>
                    <CompletedTestBadge slug={test.slug} isEn={isEn} />
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs text-slate-500">
                    <Clock className="h-3.5 w-3.5" />
                    14 {isEn ? "min" : "phút"}
                  </span>
                </div>

                <h2 className="mt-3 [overflow-wrap:anywhere] text-base font-bold sm:mt-3.5 text-slate-900 dark:text-white">
                  <Link href={`/speaking/${test.slug}`} prefetch={false} className="hover:underline">
                    {test.title}
                  </Link>
                </h2>
                {topics ? (
                  <p className="mt-2 max-sm:line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {topics}
                  </p>
                ) : (
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {isEn
                      ? "Parts 1–3 speaking room with examiner voice, live mic recording, IPA scoring & target-band upgrades."
                      : "Phòng thi nói đủ 3 phần: nghe giám khảo đọc câu hỏi, thu âm trực tiếp, chấm phát âm IPA & nâng cấp bài nói."}
                  </p>
                )}
              </div>

              <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3 sm:mt-5 sm:pt-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <span>Academic</span>
                    <span>·</span>
                    <span>
                      {test.parts.length} {isEn ? "parts" : "phần"} · {totalQuestions}{" "}
                      {isEn ? "questions" : "câu"}
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label={isEn ? "Practice by part" : "Luyện từng phần"}
                    className="hidden sm:flex items-center gap-1"
                  >
                    {test.parts.map((part) => (
                      <Link
                        key={part.partNumber}
                        href={`/speaking/${test.slug}?mode=part&part=${part.partNumber}`}
                        rel="nofollow"
                        prefetch={false}
                        className="inline-flex justify-center items-center rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-emerald-600 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-300"
                        title={`Part ${part.partNumber}${part.topic ? ` — ${part.topic}` : ""} (${part.questionCount} ${isEn ? "questions" : "câu"})`}
                      >
                        {isEn ? `P${part.partNumber}` : `Phần ${part.partNumber}`}
                      </Link>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 sm:hidden" role="group" aria-label={isEn ? "Practice by part" : "Luyện từng phần"}>
                  {test.parts.map((part) => (
                    <Link
                      key={part.partNumber}
                      href={`/speaking/${test.slug}?mode=part&part=${part.partNumber}`}
                      rel="nofollow"
                      prefetch={false}
                      className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs font-bold text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
                    >
                      {isEn ? `Part ${part.partNumber}` : `Phần ${part.partNumber}`}
                    </Link>
                  ))}
                </div>

                <div className="flex items-center justify-end">
                  <Link
                    href={`/speaking/${test.slug}`}
                    prefetch={false}
                    className="inline-flex items-center gap-1 text-xs font-bold max-sm:min-h-11 max-sm:w-full max-sm:justify-center max-sm:rounded-xl max-sm:bg-emerald-700 max-sm:px-3 max-sm:text-center max-sm:text-white sm:text-emerald-700 hover:underline sm:dark:text-emerald-400"
                  >
                    {isEn ? "Start Test" : "Vào phòng thi"}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      <CatalogPagination {...pagination} basePath="/speaking" queryParams={{ source: selectedSource }} isEn={isEn} />
      <ForecastClusterStrip activeSkill="speaking" isEn={isEn} variant="hub" />
    </div>
  );
}
