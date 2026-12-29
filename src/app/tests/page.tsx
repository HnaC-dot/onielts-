import { onieFeatureText } from "@/lib/onie-copy";
import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight, BookOpen, Clock, Headphones, Mic, PenTool } from "lucide-react";
import {
  getTestSource,
  parseTestModule,
  parseTestSource,
  TEST_MODULE_LABELS,
  TEST_SOURCE_LABELS,
  type TestSource,
} from "@/lib/test-sources";
import { sortTestsByCollection } from "@/lib/test-ordering";
import { getIeltsTestSummaries } from "@/lib/db";
import { computeTestCounts } from "@/lib/platform-stats";
import {
  buildBreadcrumbJsonLd,
  buildCollectionItemListJsonLd,
  serializeJsonLd,
} from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { LISTENING_TESTS_HUB, READING_TESTS_HUB } from "@/lib/public-navigation";
import {
  CATALOG_PAGE_SIZE,
  CatalogPagination,
  paginateItems,
  parsePageParam,
} from "@/components/exam/catalog-pagination";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { CompletedTestBadge } from "@/components/exam/completed-test-badge";
import {
  PUBLIC_SKILL_META,
  PublicBreadcrumb,
  PublicFilterPill,
  PublicPageHeader,
  PublicPageShell,
  PublicSkillBadge,
  publicPageStyles as ps,
} from "@/components/public/page-shell";
import type { UnifiedTestCardItem } from "@/components/exam/unified-test-cards";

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
  const selectedSkill =
    typeof params.skill === "string" && Object.hasOwn(SKILL_CONFIG, params.skill)
      ? params.skill
      : "all";
  const selectedSource = parseTestSource(params.source);
  const selectedModule = selectedSource === "all" ? "all" : parseTestModule(params.module);

  const items = published.map((test) => ({
    test,
    source:
      test.listening && /^cambridge\b/i.test(test.listening.source)
        ? ("cambridge" as const)
        : (test.skill === "speaking" || test.skill === "writing") &&
          /cambridge/i.test(test.description_en)
        ? ("cambridge" as const)
        : getTestSource(test),
  }));

  const bookFilter =
    selectedSkill === "listening" &&
    selectedSource === "cambridge" &&
    /^\d+$/.test(params.book ?? "")
      ? Number(params.book)
      : undefined;
  const books = [
    ...new Set(
      items.flatMap(({ test, source }) =>
        test.skill === "listening" &&
        source === "cambridge" &&
        test.listening?.bookNumber
          ? [test.listening.bookNumber]
          : []
      )
    ),
  ].sort((a, b) => b - a);

  const byCollection = items.filter(
    ({ test, source }) =>
      (selectedSource === "all" || source === selectedSource) &&
      (selectedModule === "all" || test.module === selectedModule)
  );
  const inSkill = items.filter(
    ({ test }) => selectedSkill === "all" || test.skill === selectedSkill
  );
  const filtered = sortTestsByCollection(
    byCollection.filter(
      ({ test }) =>
        (selectedSkill === "all" || test.skill === selectedSkill) &&
        (bookFilter === undefined || test.listening?.bookNumber === bookFilter)
    )
  );

  const requestedPage = parsePageParam(params.page);
  const pagination = paginateItems(filtered, requestedPage, CATALOG_PAGE_SIZE);
  const counts = new Map<string, number>();
  for (const { test, source } of inSkill) {
    const key = `${source}:${test.module}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const collections = (Object.keys(TEST_SOURCE_LABELS) as TestSource[]).flatMap(
    (source) =>
      (["academic", "general"] as const).flatMap((module) => {
        const count = counts.get(`${source}:${module}`) ?? 0;
        return count || (selectedSource === source && selectedModule === module)
          ? [
              {
                source,
                module,
                count,
                label: `${TEST_SOURCE_LABELS[source][isEn ? "en" : "vi"]} ${TEST_MODULE_LABELS[module]}`,
              },
            ]
          : [];
      })
  );

  const tabs = [
    {
      id: "all",
      label: isEn ? "All Skills" : "Tất cả",
      count: byCollection.length,
    },
    ...Object.entries(SKILL_CONFIG).map(([id, config]) => ({
      id,
      label: config.label,
      count: byCollection.filter(({ test }) => test.skill === id).length,
    })),
  ];

  function catalogLink(
    skill: string,
    source = selectedSource,
    module = selectedModule
  ) {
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

  const cardItems: UnifiedTestCardItem[] = pagination.pageItems.map(
    ({ test, source }) => {
      const primaryHref =
        test.skill === "speaking" && (test.speakingExam || test.speakingSource)
          ? `/speaking/${test.slug}`
          : test.skill === "writing" && (test.writingExam || test.writingSource)
          ? `/writing/${test.slug}`
          : `/tests/${test.slug}`;

      let secondaryAction: UnifiedTestCardItem["secondaryAction"];
      if (test.skill === "reading" || test.skill === "listening") {
        secondaryAction = {
          href: `/tests/${test.slug}?mode=${test.skill === "listening" ? "group" : "part"}&part=1`,
          label:
            test.skill === "listening"
              ? isEn
                ? "By Type"
                : "Luyện theo dạng"
              : isEn
              ? "By Part"
              : "Luyện từng phần",
        };
      } else if (test.skill === "writing" && (test.writingExam || test.writingSource)) {
        secondaryAction = {
          href: `/writing/${test.slug}?part=1`,
          label: isEn ? "By Part" : "Luyện từng phần",
        };
      } else if (test.skill === "speaking" && (test.speakingExam || test.speakingSource)) {
        secondaryAction = {
          href: `/speaking/${test.slug}?mode=part&part=1`,
          label: isEn ? "By Part" : "Luyện từng phần",
        };
      }

      return {
        id: test.id,
        slug: test.slug,
        skill: test.skill,
        title: isEn ? test.title_en : test.title_vi,
        description: onieFeatureText(isEn ? test.description_en : test.description_vi),
        sourceLabel: TEST_SOURCE_LABELS[source][isEn ? "en" : "vi"],
        moduleLabel: test.module === "academic" ? "Academic" : "General",
        durationMinutes: test.duration_minutes,
        metaSummary:
          test.skill === "speaking"
            ? isEn
              ? `3 parts · ${test.questionCount} questions`
              : `3 phần · ${test.questionCount} câu`
            : `${test.questionCount} ${
                test.skill === "reading" || test.skill === "listening"
                  ? isEn
                    ? "questions"
                    : "câu"
                  : isEn
                  ? "tasks"
                  : "phần"
              }`,
        primaryHref,
        secondaryAction,
      };
    }
  );

  return (
    <PublicPageShell pattern="catalog">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemListJsonLd) }}
      />

      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "IELTS Tests" : "Kho đề thi IELTS" },
        ]}
      />

      <PublicPageHeader
        title={
          isEn
            ? "IELTS Practice Tests (Computer-Delivered)"
            : "Kho đề luyện thi IELTS chuẩn máy tính"
        }
        description={
          isEn
            ? "Practise Reading, Listening, Writing, and Speaking with computer-delivered tests from multiple collections."
            : "Luyện Reading, Listening, Writing và Speaking trên máy tính với đề từ nhiều bộ sách kèm chấm Band và giải thích chi tiết."
        }
        headingClassName="ht-tests-h1 text-2xl sm:text-3xl font-bold"
        actions={
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full sm:flex-wrap sm:overflow-visible">
            <Link href={READING_TESTS_HUB} prefetch={false} className={ps.utilityLink}>
              <BookOpen aria-hidden="true" className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Reading
            </Link>
            <Link href={LISTENING_TESTS_HUB} prefetch={false} className={ps.utilityLink}>
              <Headphones aria-hidden="true" className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              Listening
            </Link>
            <Link href="/mock-test" prefetch={false} className={ps.utilityLink}>
              {isEn ? "Full 4-Skill Mock" : "Thi thử 4 kỹ năng"}
            </Link>
          </div>
        }
      />

      <div className="space-y-4">
        <div className={ps.filterRow}>
          <div className={ps.filterMeta}>
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {isEn ? "Skill" : "Kỹ năng"}
            </span>
            <span className="text-xs font-medium text-slate-600 tabular-nums dark:text-slate-400">
              {pagination.totalPages > 1
                ? isEn
                  ? `${pagination.startIndex}–${pagination.endIndex} of ${filtered.length} tests`
                  : `${pagination.startIndex}–${pagination.endIndex} / ${filtered.length} đề`
                : isEn
                ? `${filtered.length} tests`
                : `${filtered.length} đề`}
            </span>
          </div>
          <nav aria-label={isEn ? "Skill" : "Kỹ năng"} className={ps.filterRail}>
            {tabs.map((tab) => (
              <PublicFilterPill
                key={tab.id}
                href={catalogLink(tab.id)}
                label={tab.label}
                count={tab.count}
                active={selectedSkill === tab.id}
              />
            ))}
          </nav>
        </div>

        <section className={ps.filterRow} aria-labelledby="test-collection-heading">
          <h2
            id="test-collection-heading"
            className="text-xs font-semibold text-slate-600 dark:text-slate-400"
          >
            {isEn ? "Collections" : "Bộ đề"}
          </h2>
          <nav aria-labelledby="test-collection-heading" className={ps.filterRail}>
            <PublicFilterPill
              href={catalogLink(selectedSkill, "all", "all")}
              label={isEn ? "All collections" : "Tất cả bộ đề"}
              active={selectedSource === "all"}
            />
            {collections.map(({ source, module, count, label }) => (
              <PublicFilterPill
                key={`${source}:${module}`}
                href={catalogLink(selectedSkill, source, module)}
                label={label}
                count={count}
                active={selectedSource === source && selectedModule === module}
              />
            ))}
          </nav>
        </section>

        {selectedSkill === "listening" &&
          selectedSource === "cambridge" &&
          books.length > 0 && (
            <section className={ps.filterRow} aria-label="Cambridge books">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {isEn ? "Cambridge Book" : "Quyển Cambridge"}
              </span>
              <nav className={ps.filterRail} aria-label="Cambridge books">
                <PublicFilterPill
                  href={catalogLink("listening")}
                  label={isEn ? "All books" : "Tất cả các cuốn"}
                  active={!bookFilter}
                />
                {books.map((book) => (
                  <PublicFilterPill
                    key={book}
                    href={`${catalogLink("listening")}&book=${book}`}
                    label={`Cambridge ${book}`}
                    active={bookFilter === book}
                  />
                ))}
              </nav>
            </section>
          )}
      </div>

      {cardItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
          {isEn
            ? "No tests match these filters."
            : "Không có đề phù hợp với bộ lọc này."}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cardItems.map((item) => {
            const skillMeta = PUBLIC_SKILL_META[item.skill];
            return (
              <Card
                key={item.id}
                className={`flex min-w-0 flex-col justify-between p-5 transition ${skillMeta.borderHoverCls}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      <PublicSkillBadge skill={item.skill} />
                      <Badge variant="secondary">{item.sourceLabel}</Badge>
                      <CompletedTestBadge slug={item.slug} isEn={isEn} />
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap pt-0.5 text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {item.durationMinutes} {isEn ? "min" : "phút"}
                    </span>
                  </div>

                  <h2 className="mt-3.5 [overflow-wrap:anywhere] text-base font-bold leading-snug text-slate-900 dark:text-white">
                    <Link
                      href={item.primaryHref}
                      prefetch={false}
                      className="hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
                    >
                      {item.title}
                    </Link>
                  </h2>

                  {item.description && (
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.description}
                    </p>
                  )}
                </div>

                <div className="mt-4 space-y-3 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    <span>{item.moduleLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.metaSummary}</span>
                  </div>

                  <div
                    className={
                      item.secondaryAction
                        ? "grid grid-cols-2 items-stretch gap-2"
                        : "flex items-center"
                    }
                  >
                    {item.secondaryAction && (
                      <Link
                        href={item.secondaryAction.href}
                        rel="nofollow"
                        prefetch={false}
                        className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 text-center text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-emerald-300"
                      >
                        {item.secondaryAction.label}
                      </Link>
                    )}
                    <Link
                      href={item.primaryHref}
                      prefetch={false}
                      className={`inline-flex min-h-11 items-center justify-center gap-1 rounded-xl bg-emerald-700 px-3 text-center text-xs font-bold text-white transition hover:bg-emerald-800 ${
                        item.secondaryAction ? "" : "w-full"
                      }`}
                    >
                      <span>{isEn ? "Start Test" : "Vào phòng thi"}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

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
          module:
            selectedSource !== "all" && selectedModule !== "all"
              ? selectedModule
              : undefined,
          book: bookFilter,
        }}
        isEn={isEn}
      />
    </PublicPageShell>
  );
}
