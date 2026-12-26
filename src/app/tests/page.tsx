import { onieFeatureText } from "@/lib/onie-copy";
import { CatalogDisclosure } from "@/components/exam/catalog-disclosure";
import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight, BookOpen, Clock, Headphones, Mic, PenTool } from "lucide-react";
import { getTestSource, parseTestModule, parseTestSource, TEST_MODULE_LABELS, TEST_SOURCE_LABELS, type TestSource } from "@/lib/test-sources";
import { sortTestsByCollection } from "@/lib/test-ordering";
import { getIeltsTestSummaries } from "@/lib/db";
import { computeTestCounts } from "@/lib/platform-stats";
import { buildBreadcrumbJsonLd, buildCollectionItemListJsonLd, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { LISTENING_TESTS_HUB, READING_TESTS_HUB } from "@/lib/public-navigation";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CompletedTestBadge } from "@/components/exam/completed-test-badge";
import {
  CATALOG_PAGE_SIZE,
  CatalogPagination,
  paginateItems,
  parsePageParam,
} from "@/components/exam/catalog-pagination";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{
    book?: string;
    skill?: string | string[];
    source?: string | string[];
    module?: string | string[];
    page?: string | string[];
  }>;
}) {
  const [params, published] = await Promise.all([
    searchParams,
    getIeltsTestSummaries(false),
  ]);
  const c = computeTestCounts(published);
  const selectedSkill =
    typeof params.skill === "string" && Object.hasOwn(SKILL_CONFIG, params.skill)
      ? params.skill
      : "all";
  const selectedSource = parseTestSource(params.source);
  const selectedModule = selectedSource === "all" ? "all" : parseTestModule(params.module);
  const hasFilters =
    selectedSkill !== "all" ||
    selectedSource !== "all" ||
    selectedModule !== "all" ||
    Boolean(params.book);
  const totalPages = Math.max(1, Math.ceil(published.length / CATALOG_PAGE_SIZE));
  const currentPage = Math.min(parsePageParam(params.page), totalPages);
  const pageSuffix = !hasFilters && currentPage > 1 ? ` · Trang ${currentPage}` : "";
  const canonicalPath =
    !hasFilters && currentPage > 1 ? `/tests?page=${currentPage}` : "/tests";

  const meta = await buildPublicPageMetadata({
    title: `Kho đề luyện thi IELTS chuẩn máy tính${pageSuffix}`,
    description: `${pageSuffix ? `Trang ${currentPage}/${totalPages}. ` : ""}${c.publishedTestCount} đề luyện IELTS trên Ôn IELTS (onielts.vn): ${c.readingTestCount} Reading, ${c.listeningTestCount} Listening, ${c.writingTestCount} Writing, ${c.speakingTestCount} Speaking có đáp án chi tiết.`,
    pathname: canonicalPath,
    type: "website",
  });
  // MASTER-057: Self-referencing canonical on /tests?page=N; noindex multi-filter combinations
  return hasFilters ? { ...meta, robots: { index: false, follow: true } } : meta;
}

const SKILL_CONFIG = {
  reading: { label: "Reading", icon: BookOpen },
  listening: { label: "Listening", icon: Headphones },
  writing: { label: "Writing", icon: PenTool },
  speaking: { label: "Speaking", icon: Mic },
} as const;

export default async function TestsCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{
    book?: string;
    skill?: string | string[];
    source?: string | string[];
    module?: string | string[];
    page?: string | string[];
  }>;
}) {
  const [locale, params, published] = await Promise.all([
    getLocale(),
    searchParams,
    getIeltsTestSummaries(false),
  ]);
  const isEn = locale === "en";
  const selectedSkill = typeof params.skill === "string" && Object.hasOwn(SKILL_CONFIG, params.skill)
    ? params.skill : "all";
  const selectedSource = parseTestSource(params.source);
  const selectedModule = selectedSource === "all" ? "all" : parseTestModule(params.module);
  const items = published.map((test) => ({
    test,
    source:
      test.listening && /^cambridge\b/i.test(test.listening.source)
        ? ("cambridge" as const)
        : (test.skill === "speaking" || test.skill === "writing") && /cambridge/i.test(test.description_en)
        ? ("cambridge" as const)
        : getTestSource(test),
  }));
  const bookFilter = selectedSkill === "listening" && selectedSource === "cambridge" && /^\d+$/.test(params.book ?? "") ? Number(params.book) : undefined;
  const books = [...new Set(items.flatMap(({test, source}) => test.skill === "listening" && source === "cambridge" && test.listening?.bookNumber ? [test.listening.bookNumber] : []))].sort((a, b) => b - a);
  const byCollection = items.filter(({ test, source }) =>
    (selectedSource === "all" || source === selectedSource) &&
    (selectedModule === "all" || test.module === selectedModule)
  );
  const inSkill = items.filter(({ test }) => selectedSkill === "all" || test.skill === selectedSkill);
  const filtered = sortTestsByCollection(
    byCollection.filter(({ test }) => (selectedSkill === "all" || test.skill === selectedSkill) && (bookFilter === undefined || test.listening?.bookNumber === bookFilter))
  );
  const requestedPage = parsePageParam(params.page);
  const pagination = paginateItems(filtered, requestedPage, CATALOG_PAGE_SIZE);
  const counts = new Map<string, number>();
  for (const { test, source } of inSkill) {
    const key = `${source}:${test.module}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const collections = (Object.keys(TEST_SOURCE_LABELS) as TestSource[]).flatMap((source) =>
    (["academic", "general"] as const).flatMap((module) => {
      const count = counts.get(`${source}:${module}`) ?? 0;
      return count || (selectedSource === source && selectedModule === module) ? [{
        source,
        module,
        count,
        label: `${TEST_SOURCE_LABELS[source][isEn ? "en" : "vi"]} ${TEST_MODULE_LABELS[module]}`,
      }] : [];
    })
  );
  const tabs = [
    { id: "all", label: `${isEn ? "All Skills" : "Tất cả"} (${byCollection.length})` },
    ...Object.entries(SKILL_CONFIG).map(([id, config]) => ({
      id, label: `${config.label} (${byCollection.filter(({ test }) => test.skill === id).length})`,
    })),
  ];

  function catalogLink(skill: string, source = selectedSource, module = selectedModule) {
    if (source === "all") {
      if (skill === "reading") return READING_TESTS_HUB;
      if (skill === "listening") return LISTENING_TESTS_HUB;
      if (skill === "writing") return "/writing";
      if (skill === "speaking") return "/speaking";
      return "/tests";
    }
    const query = new URLSearchParams();
    if (skill !== "all") query.set("skill", skill);
    query.set("source", source);
    if (module !== "all") query.set("module", module);
    return `/tests?${query}`;
  }

  const collectionLinkClass = (active: boolean) => `inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-emerald-700 ${
    active
      ? "border-emerald-700 bg-emerald-700 text-white"
      : "border-slate-300 bg-white text-slate-700 hover:border-emerald-600 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-emerald-300"
  }`;

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: isEn ? "Home" : "Trang chủ", pathname: "/" },
    { name: isEn ? "IELTS Practice Tests" : "Kho đề thi IELTS", pathname: "/tests" },
  ]);
  const hasFilters =
    selectedSkill !== "all" ||
    selectedSource !== "all" ||
    selectedModule !== "all" ||
    bookFilter !== undefined;
  const currentCatalogPath =
    !hasFilters && pagination.currentPage > 1
      ? `/tests?page=${pagination.currentPage}`
      : "/tests";
  const itemListJsonLd = buildCollectionItemListJsonLd({
    name:
      pagination.currentPage > 1 && !hasFilters
        ? isEn
          ? `IELTS Practice Tests — Page ${pagination.currentPage}`
          : `Kho đề luyện thi IELTS — Trang ${pagination.currentPage}`
        : isEn
        ? "IELTS Practice Tests (Computer-Delivered)"
        : "Kho đề luyện thi IELTS chuẩn máy tính",
    description: isEn
      ? "Practise Reading, Listening, Writing, and Speaking with computer-delivered tests."
      : "Luyện Reading, Listening, Writing và Speaking trên máy tính có đáp án và giải thích chi tiết.",
    pathname: currentCatalogPath,
    items: pagination.pageItems.map(({ test }) => ({
      name: isEn ? test.title_en : test.title_vi,
      pathname:
        test.skill === "speaking" && (test.speakingExam || test.speakingSource)
          ? `/speaking/${test.slug}`
          : test.skill === "writing" && (test.writingExam || test.writingSource)
          ? `/writing/${test.slug}`
          : `/tests/${test.slug}`,
    })),
    maxItems: CATALOG_PAGE_SIZE,
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:py-10 sm:px-6 space-y-4 sm:space-y-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemListJsonLd) }}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="ht-tests-h1 text-balance text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isEn ? "IELTS Practice Tests (Computer-Delivered)" : "Kho đề luyện thi IELTS chuẩn máy tính"}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {isEn
              ? "Practise Reading, Listening, Writing, and Speaking with computer-delivered tests from multiple collections."
              : "Luyện Reading, Listening, Writing và Speaking trên máy tính với đề từ nhiều bộ khác nhau."}
          </p>
        </div>
        <div className="hidden flex-wrap gap-2 sm:flex">
          <Link href={READING_TESTS_HUB} className={collectionLinkClass(false)}>
            <BookOpen aria-hidden="true" className="size-4" />
            {isEn ? "IELTS Reading Tests" : "Kho đề IELTS Reading"}
          </Link>
          <Link href={LISTENING_TESTS_HUB} className={collectionLinkClass(false)}>
            <Headphones aria-hidden="true" className="size-4" />
            {isEn ? "IELTS Listening Tests" : "Kho đề IELTS Listening"}
          </Link>
        </div>
      </div>

      <div className="space-y-2 sm:space-y-4">
        <CatalogDisclosure label={isEn ? "Skill" : "Kỹ năng"} value={tabs.find(tab => tab.id === selectedSkill)?.label}>
          <nav aria-label={isEn ? "Skill" : "Kỹ năng"} className="flex flex-wrap gap-2">
            {tabs.map((tab) => {
              const tabHref = catalogLink(tab.id);
              return (
                <Link
                  key={tab.id}
                  href={tabHref}
                  rel={tabHref.includes("?") ? "nofollow" : undefined}
                  prefetch={false}
                  aria-current={selectedSkill === tab.id ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center rounded-xl px-3 py-2 text-xs font-bold transition sm:min-h-0 sm:px-4 ${
                    selectedSkill === tab.id
                      ? "bg-emerald-600 text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  {tab.label}
                </Link>
              );
            })}
          </nav>
        </CatalogDisclosure>

        <CatalogDisclosure label={isEn ? "Collection" : "Bộ đề"}
          value={collections.find(c => c.source === selectedSource && c.module === selectedModule)?.label ??
            (selectedSource === "all" ? (isEn ? "All collections" : "Tất cả bộ đề") : TEST_SOURCE_LABELS[selectedSource][isEn ? "en" : "vi"])}>
          <section className="space-y-2" aria-labelledby="test-collection-heading">
            <div className="hidden flex-wrap items-center justify-between gap-2 sm:flex">
              <h2 id="test-collection-heading" className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {isEn ? "Test collections" : "Bộ đề"}
              </h2>
              <span className="text-xs text-slate-600 dark:text-slate-300">
                {pagination.totalPages > 1
                  ? isEn
                    ? `Showing ${pagination.startIndex}–${pagination.endIndex} of ${filtered.length} tests`
                    : `Hiển thị ${pagination.startIndex}–${pagination.endIndex} / ${filtered.length} đề`
                  : isEn
                  ? `${filtered.length} tests`
                  : `${filtered.length} đề`}
              </span>
            </div>
            <nav aria-labelledby="test-collection-heading" className="flex flex-wrap gap-2">
              <Link href={catalogLink(selectedSkill, "all", "all")}
                aria-current={selectedSource === "all" ? "page" : undefined}
                className={collectionLinkClass(selectedSource === "all")}>
                {isEn ? "All collections" : "Tất cả bộ đề"}
              </Link>
              {collections.map(({ source, module, count, label }) => {
                const active = selectedSource === source && selectedModule === module;
                return (
                  <Link key={`${source}:${module}`} href={catalogLink(selectedSkill, source, module)}
                    rel="nofollow"
                    prefetch={false}
                    aria-current={active ? "page" : undefined}
                    className={collectionLinkClass(active)}>
                    {label}
                    <span className="text-xs opacity-80">({count})</span>
                  </Link>
                );
              })}
            </nav>
          </section>
        </CatalogDisclosure>
        {selectedSkill === "listening" && selectedSource === "cambridge" && books.length > 0 && (
          <CatalogDisclosure label={isEn ? "Book" : "Quyển"}
            value={bookFilter ? "Cambridge " + bookFilter : (isEn ? "All books" : "Tất cả các cuốn")}>
            <nav className="flex flex-wrap gap-2" aria-label="Cambridge books">
              <Link className={collectionLinkClass(!bookFilter)} href={catalogLink("listening")}>{isEn ? "All books" : "Tất cả các cuốn"}</Link>
              {books.map(book => <Link key={book} rel="nofollow" prefetch={false} className={collectionLinkClass(bookFilter === book)} href={`${catalogLink("listening")}&book=${book}`}>Cambridge {book}</Link>)}
            </nav>
          </CatalogDisclosure>
        )}
        <p className="text-xs text-slate-500 sm:hidden dark:text-slate-400">
          {isEn ? `Showing ${filtered.length} tests` : `Hiển thị ${filtered.length} đề`}
        </p>
      </div>
      {filtered.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 p-6 text-sm dark:border-slate-700">
          {isEn ? "No tests match these filters." : "Không có đề phù hợp với bộ lọc này."}
        </p>
      )}

      {/* Tests grid (paginated to keep DOM lean & fast) */}
      <div className="grid gap-4 sm:gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {pagination.pageItems.map(({ test, source }) => {
          const cfg = SKILL_CONFIG[test.skill];
          const Icon = cfg.icon;
          return (
            <Card key={test.id} className="flex min-w-0 flex-col justify-between p-4 sm:p-6 transition hover:border-emerald-300 hover:shadow-md">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                    <Badge className="inline-flex items-center gap-1">
                      <Icon className="h-3.5 w-3.5" />
                      {cfg.label}
                    </Badge>
                    <Badge variant="secondary">{TEST_SOURCE_LABELS[source][isEn ? "en" : "vi"]}</Badge>
                    <CompletedTestBadge slug={test.slug} isEn={isEn} />
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap pt-0.5 text-xs text-slate-500">
                    <Clock className="h-3.5 w-3.5" />
                    {test.duration_minutes} {isEn ? "min" : "phút"}
                  </span>
                </div>
                <h2 className="mt-3 [overflow-wrap:anywhere] text-base font-bold sm:mt-3.5 text-slate-900 dark:text-white">
                  {isEn ? test.title_en : test.title_vi}
                </h2>
                <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {onieFeatureText(isEn ? test.description_en : test.description_vi)}
                </p>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 sm:mt-5 sm:pt-4 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>{test.module === "academic" ? "Academic" : "General"}</span>
                  <span>·</span>
                  <span>
                    {test.skill === "speaking"
                      ? isEn
                        ? `3 parts · ${test.questionCount} questions`
                        : `3 phần · ${test.questionCount} câu`
                      : `${test.questionCount} ${test.skill === "reading" || test.skill === "listening" ? (isEn ? "questions" : "câu") : (isEn ? "tasks" : "phần")}`}
                  </span>
                </div>
                <div className="grid w-full grid-cols-[repeat(auto-fit,minmax(112px,1fr))] items-stretch gap-2 sm:flex sm:w-auto sm:items-center sm:gap-3">
                  {(test.skill === "reading" || test.skill === "listening") && (
                    <Link
                      href={`/tests/${test.slug}?mode=${test.skill === "listening" ? "group" : "part"}&part=1`}
                      rel="nofollow"
                      prefetch={false}
                      className="max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:justify-center max-sm:rounded-xl max-sm:border max-sm:border-slate-200 max-sm:px-2 max-sm:text-center max-sm:dark:border-slate-700 text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-400 dark:hover:text-emerald-400"
                    >
                      {test.skill === "listening" ? (isEn ? "By Question Type" : "Luyện theo dạng") : (isEn ? "By Part" : "Luyện từng phần")}
                    </Link>
                  )}
                  {test.skill === "writing" && (test.writingExam || test.writingSource) && (
                    <Link
                      href={`/writing/${test.slug}?part=1`}
                      rel="nofollow"
                      prefetch={false}
                      className="max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:justify-center max-sm:rounded-xl max-sm:border max-sm:border-slate-200 max-sm:px-2 max-sm:text-center max-sm:dark:border-slate-700 text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-400 dark:hover:text-emerald-400"
                    >
                      {isEn ? "By Part" : "Luyện từng phần"}
                    </Link>
                  )}
                  {test.skill === "speaking" && (test.speakingExam || test.speakingSource) && (
                    <Link
                      href={`/speaking/${test.slug}?mode=part&part=1`}
                      rel="nofollow"
                      prefetch={false}
                      className="max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:justify-center max-sm:rounded-xl max-sm:border max-sm:border-slate-200 max-sm:px-2 max-sm:text-center max-sm:dark:border-slate-700 text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-400 dark:hover:text-emerald-400"
                    >
                      {isEn ? "By Part" : "Luyện từng phần"}
                    </Link>
                  )}
                  <Link
                    href={
                      test.skill === "speaking" && (test.speakingExam || test.speakingSource)
                        ? `/speaking/${test.slug}`
                        : test.skill === "writing" && (test.writingExam || test.writingSource)
                        ? `/writing/${test.slug}`
                        : `/tests/${test.slug}`
                    }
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

      <CatalogPagination
        currentPage={pagination.currentPage}
        totalPages={pagination.totalPages}
        totalItems={pagination.totalItems}
        startIndex={pagination.startIndex}
        endIndex={pagination.endIndex}
        basePath="/tests"
        queryParams={{
          skill: selectedSkill !== "all" ? selectedSkill : undefined,
          source: selectedSource !== "all" ? selectedSource : undefined,
          module: selectedSource !== "all" && selectedModule !== "all" ? selectedModule : undefined,
          book: bookFilter,
        }}
        isEn={isEn}
      />
    </div>
  );
}
