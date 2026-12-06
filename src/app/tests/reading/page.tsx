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
import { LISTENING_TESTS_HUB, READING_TESTS_HUB } from "@/lib/public-navigation";
import { getTestSource, TEST_SOURCE_LABELS, type TestSource } from "@/lib/test-sources";
import { sortTestsByCollection } from "@/lib/test-ordering";
import type { IeltsTest } from "@/lib/types";

const pathname = READING_TESTS_HUB;

const publishedReading = cache(async () =>
  (await getIeltsTestSummaries(false)).filter((test) => test.skill === "reading")
);

export async function generateMetadata() {
  const count = (await publishedReading()).length;
  return buildPublicPageMetadata({
    title: count
      ? `${count} đề luyện thi IELTS Reading có đáp án & giải thích chi tiết`
      : "Đề luyện thi IELTS Reading có đáp án & giải thích chi tiết",
    description: `Tổng hợp ${count || 250}+ đề thi IELTS Reading chuẩn máy tính: Cambridge IELTS 10–21, Forecast 2026, IELTS Trainer, Collins, Practice Test Plus, Recent Actual và IELTS Vol 1–9. Chấm điểm Band tự động, giải thích Việt–Anh chi tiết.`,
    pathname,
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

export default async function ReadingTestsPage() {
  const [tests, locale] = await Promise.all([publishedReading(), getLocale()]);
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

  const grouped = new Map<TestSource, IeltsTest[]>();
  for (const { test, source } of sortedItems) {
    const list = grouped.get(source) ?? [];
    list.push(test);
    grouped.set(source, list);
  }

  const orderedGroups = COLLECTION_ORDER.filter((k) => (grouped.get(k)?.length ?? 0) > 0).map(
    (source) => ({
      source,
      label: TEST_SOURCE_LABELS[source][isEn ? "en" : "vi"],
      entries: grouped.get(source) ?? [],
    })
  );

  const itemListJsonLd = buildCollectionItemListJsonLd({
    name: title,
    description,
    pathname,
    items: sortedItems.map(({ test }) => ({
      name: isEn ? test.title_en : test.title_vi,
      pathname: `/tests/${test.slug}`,
    })),
    maxItems: 80,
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
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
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

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-4 text-sm font-semibold">
          <Link href="/tests" className="text-emerald-700 hover:underline dark:text-emerald-300">
            {isEn ? "← All IELTS tests" : "← Tất cả đề IELTS"}
          </Link>
          <Link href={LISTENING_TESTS_HUB} className="text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-300">
            {isEn ? "IELTS Listening Tests →" : "Kho đề IELTS Listening →"}
          </Link>
          <Link href="/writing" className="text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-300">
            {isEn ? "IELTS Writing →" : "Kho đề IELTS Writing →"}
          </Link>
          <Link href="/speaking" className="text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-300">
            {isEn ? "IELTS Speaking →" : "Kho đề IELTS Speaking →"}
          </Link>
          <Link href="/band-calculator" className="text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-300">
            {isEn ? "Band Calculator" : "Tính điểm Band"}
          </Link>
        </div>
        <h1 className="ht-tests-h1 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          {title}
        </h1>
        <p className="max-w-3xl text-sm leading-6 text-slate-600 dark:text-slate-300">
          {description}
        </p>

        {/* Quick Jump Nav to Collections */}
        <nav aria-label={isEn ? "Reading collections" : "Mục lục bộ đề Reading"} className="flex flex-wrap gap-2 pt-2">
          {orderedGroups.map(({ source, label, entries }) => (
            <a
              key={source}
              href={`#collection-${source}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {label}
              <span className="text-[11px] opacity-75">({entries.length})</span>
            </a>
          ))}
        </nav>
      </header>

      {orderedGroups.map(({ source, label, entries }) => (
        <section key={source} id={`collection-${source}`} className="space-y-3 scroll-mt-20">
          <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {label} IELTS Reading ({entries.length} {isEn ? "tests" : "đề"})
            </h2>
            <Link
              href={`/tests?skill=reading&source=${source}&module=academic`}
              className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              {isEn ? "Filter view →" : "Xem dạng lọc →"}
            </Link>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {entries.map((test) => (
              <li key={test.slug}>
                <Link
                  href={`/tests/${test.slug}`}
                  prefetch={false}
                  className="block h-full rounded-xl border border-slate-200 bg-white p-4 transition hover:border-emerald-600 hover:shadow-sm dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-emerald-500"
                >
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {isEn ? test.title_en : test.title_vi}
                  </p>
                  {(test.description_vi || test.description_en) && (
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {isEn ? test.description_en : test.description_vi}
                    </p>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {/* Visible FAQ section matching FAQPage JSON-LD (Google Structured Data policy compliance) */}
      <section aria-labelledby="reading-hub-faq" className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-6 dark:border-slate-800 dark:bg-slate-900/50">
        <h2 id="reading-hub-faq" className="text-lg font-bold text-slate-900 dark:text-white">
          {isEn ? "Frequently Asked Questions — IELTS Reading" : "Câu hỏi thường gặp về luyện đề IELTS Reading"}
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {faqs.map((faq) => (
            <div key={faq.question} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {faq.question}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {faq.answer}
              </p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-semibold">
          <Link href="/band-calculator" className="text-emerald-700 hover:underline dark:text-emerald-400">
            {isEn ? "Check IELTS Reading Band Conversion Table →" : "Xem bảng quy đổi điểm Reading 0–40 →"}
          </Link>
          <Link href="/blog" className="text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-300">
            {isEn ? "IELTS Reading Tips & Strategies →" : "Đọc chiến thuật làm IELTS Reading →"}
          </Link>
        </div>
      </section>
    </div>
  );
}
