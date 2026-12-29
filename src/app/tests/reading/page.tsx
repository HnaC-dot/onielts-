import { catalogMetadata, catalogSelection } from "@/lib/catalog-seo";
import { cache } from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { getIeltsTestSummaries } from "@/lib/db";
import {
  buildBreadcrumbJsonLd,
  buildCollectionItemListJsonLd,
  buildFaqPageJsonLd,
  serializeJsonLd,
} from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { READING_TESTS_HUB } from "@/lib/public-navigation";
import { getTestSource, parseTestSource, TEST_SOURCE_LABELS, type TestSource } from "@/lib/test-sources";
import { sortTestsByCollection } from "@/lib/test-ordering";
import {
  CATALOG_PAGE_SIZE,
  CatalogPagination,
} from "@/components/exam/catalog-pagination";
import { ObjectiveCatalogGrid, ObjectiveCatalogHeader } from "@/components/exam/objective-test-catalog";
import { PracticeGuideLinks } from "@/components/exam/practice-guide-links";
import { ForecastClusterStrip } from "@/components/seo/forecast-cluster-strip";
import { PublicBreadcrumb, PublicPageShell } from "@/components/public/page-shell";

const pathname = READING_TESTS_HUB;

const publishedReading = cache(async () =>
  (await getIeltsTestSummaries(false)).filter((test) => test.skill === "reading")
);

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ source?: string | string[]; page?: string | string[] }>;
}) {
  const [tests, locale, query] = await Promise.all([publishedReading(), getLocale(), searchParams]);
  const en = locale === "en";
  const selected = catalogSelection(tests, getTestSource, query ?? {}, "source", pathname);
  const source = parseTestSource(selected.filter);
  const collection = source === "all" ? "" : TEST_SOURCE_LABELS[source][en ? "en" : "vi"];
  return buildPublicPageMetadata({
    ...catalogMetadata("Reading", selected, en, collection),
    keywords: [
      "đề thi IELTS Reading có đáp án",
      "luyện đề IELTS Reading online",
      "Cambridge IELTS Reading 10-21",
      "IELTS Reading Forecast 2026",
      "IELTS Reading Recent Actual Test",
      "luyện thi IELTS Reading chuẩn máy tính",
    ],
  });
}

const COLLECTION_ORDER: TestSource[] = [
  "cambridge",
  "forecast",
  "official-guide",
  "trainer",
  "collins",
  "practice-test-plus",
  "recent-actual",
  "road-to-ielts",
  "official-practice",
  "ielts-vol",
  "other",
];

export default async function ReadingTestsPage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string | string[]; page?: string | string[] }>;
}) {
  const [tests, locale, query] = await Promise.all([
    publishedReading(),
    getLocale(),
    searchParams,
  ]);
  const isEn = locale === "en";
  const title = isEn
    ? "IELTS Reading Practice Tests with Answers"
    : "Kho đề luyện thi IELTS Reading có đáp án";
  const description = isEn
    ? `Practise ${tests.length} computer-delivered IELTS Reading tests from Cambridge IELTS 10–21, Forecast 2026, IELTS Trainer, Collins, Practice Test Plus, Recent Actual, and IELTS Vol 1–9 with instant Band scoring and bilingual explanations.`
    : `Luyện tập ${tests.length} đề thi IELTS Reading chuẩn máy tính đầy đủ 40 câu từ Cambridge IELTS 10–21, Forecast 2026, IELTS Trainer, Collins, Practice Test Plus, Recent Actual và IELTS Vol 1–9 — tự động chấm điểm Band và giải thích chi tiết Việt–Anh.`;

  const breadcrumb = buildBreadcrumbJsonLd([
    { name: isEn ? "Home" : "Trang chủ", pathname: "/" },
    { name: isEn ? "IELTS Tests" : "Kho đề IELTS", pathname: "/tests" },
    { name: title, pathname },
  ]);

  const sortedItems = sortTestsByCollection(
    tests.map((test) => ({ test, source: getTestSource(test) }))
  );

  const countBySource = new Map<TestSource, number>();
  for (const { source } of sortedItems) {
    countBySource.set(source, (countBySource.get(source) ?? 0) + 1);
  }
  const availableCollections = COLLECTION_ORDER.filter(
    (k) => (countBySource.get(k) ?? 0) > 0
  ).map((source) => ({
    source,
    label: TEST_SOURCE_LABELS[source][isEn ? "en" : "vi"],
    count: countBySource.get(source) ?? 0,
  }));

  const { filter: selectedSource, canonical, pagination } = catalogSelection(sortedItems, item => item.source, query, "source", pathname);

  const itemListJsonLd = buildCollectionItemListJsonLd({
    name: title,
    description,
    pathname: canonical,
    items: pagination.pageItems.map(({ test }) => ({
      name: isEn ? test.title_en : test.title_vi,
      pathname: `/tests/${test.slug}`,
    })),
    maxItems: CATALOG_PAGE_SIZE,
  });

  const faqs = isEn
    ? [
        {
          question: "How many IELTS Reading tests are available on Ôn IELTS?",
          answer: `There are currently ${tests.length} full 40-question IELTS Reading tests across Cambridge IELTS 10–21, Forecast 2026, IELTS Trainer, Collins, Practice Test Plus, Recent Actual, Road to IELTS, and IELTS Vol 1–9.`,
        },
        {
          question: "Do the Reading tests include answers and explanations?",
          answer:
            "Yes. Every test provides instant Band 0.0–9.0 scoring and detailed Vietnamese–English explanations with exact passage evidence for all 40 questions.",
        },
      ]
    : [
        {
          question: "Ôn IELTS hiện có bao nhiêu đề luyện thi IELTS Reading?",
          answer: `Hệ thống hiện có ${tests.length} đề IELTS Reading đủ 40 câu từ các bộ nổi tiếng nhất: Cambridge IELTS 10–21, Forecast 2026, Official Guide, IELTS Trainer, Collins, Practice Test Plus, Recent Actual, Road to IELTS và IELTS Vol 1–9.`,
        },
        {
          question: "Các đề Reading có đáp án và giải thích tiếng Việt không?",
          answer:
            "Có. Toàn bộ 100% câu hỏi đều có đáp án chuẩn kèm lời giải thích song ngữ Việt – Anh trích dẫn nguyên văn từ bài đọc, hiển thị ngay sau khi nộp bài.",
        },
      ];
  const faqJsonLd = buildFaqPageJsonLd(faqs);

  return (
    <PublicPageShell pattern="catalog">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumb) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemListJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />

      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "IELTS Tests" : "Kho đề IELTS", href: "/tests" },
          { label: "Reading" },
        ]}
      />

      <ObjectiveCatalogHeader
        title={title}
        description={description}
        links={[
          { href: "/vocabulary", label: isEn ? "Reading Vocabulary" : "Săn từ cùng Onie" },
          { href: "/tests", label: isEn ? "All IELTS tests" : "Tất cả đề IELTS" },
          {
            href: "/blog/ielts-reading-forecast-quy-1-2027-de-thi-va-dap-an",
            label: isEn ? "Reading Forecast Q1 2027" : "Forecast Q1 2027",
          },
          { href: "/band-calculator", label: isEn ? "Band Calculator" : "Tính Band" },
        ]}
        collections={[
          { href: pathname, label: isEn ? "All collections" : "Tất cả bộ đề", active: selectedSource === "all" },
          ...availableCollections.map(({ source, label, count }) => ({
            href: `${pathname}?source=${source}`,
            label,
            count,
            active: selectedSource === source,
          })),
        ]}
        count={pagination.totalItems}
        isEn={isEn}
      />
      <ObjectiveCatalogGrid
        entries={pagination.pageItems.map(({ test, source }) => ({
          test,
          label: TEST_SOURCE_LABELS[source][isEn ? "en" : "vi"],
        }))}
        skill="reading"
        isEn={isEn}
      />

      <CatalogPagination
        currentPage={pagination.currentPage}
        totalPages={pagination.totalPages}
        totalItems={pagination.totalItems}
        startIndex={pagination.startIndex}
        endIndex={pagination.endIndex}
        basePath={pathname}
        queryParams={{
          source: selectedSource !== "all" ? selectedSource : undefined,
        }}
        isEn={isEn}
      />

      {selectedSource === "all" && pagination.currentPage === 1 && (
        <PracticeGuideLinks
          tests={tests.map((test) => ({ slug: test.slug, title: isEn ? test.title_en : test.title_vi }))}
          skill="reading"
          isEn={isEn}
        />
      )}

      <ForecastClusterStrip activeSkill="reading" isEn={isEn} variant="hub" />

      {/* Visible FAQ section matching FAQPage JSON-LD (Google Structured Data policy compliance) */}
      <section aria-labelledby="reading-hub-faq" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 id="reading-hub-faq" className="text-lg font-bold text-slate-900 dark:text-white">
          {isEn ? "Frequently Asked Questions — IELTS Reading" : "Câu hỏi thường gặp về luyện đề IELTS Reading"}
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {faqs.map((faq) => (
            <div key={faq.question} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {faq.question}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {faq.answer}
              </p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-semibold">
          <Link href="/band-calculator" className="inline-flex min-h-11 items-center text-emerald-700 hover:underline dark:text-emerald-400">
            {isEn ? "Check IELTS Reading Band Conversion Table →" : "Xem bảng quy đổi điểm Reading 0–40 →"}
          </Link>
          <Link href="/blog" className="inline-flex min-h-11 items-center text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-300">
            {isEn ? "IELTS Reading Tips & Strategies →" : "Đọc chiến thuật làm IELTS Reading →"}
          </Link>
        </div>
      </section>
    </PublicPageShell>
  );
}
