import { catalogMetadata, catalogSelection } from "@/lib/catalog-seo";
import { cache } from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { getIeltsTestSummaries } from "@/lib/db";
import { buildBreadcrumbJsonLd, buildCollectionItemListJsonLd, buildFaqPageJsonLd, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { LISTENING_TESTS_HUB } from "@/lib/public-navigation";
import {
  CATALOG_PAGE_SIZE,
  CatalogPagination,
} from "@/components/exam/catalog-pagination";
import { ObjectiveCatalogGrid, ObjectiveCatalogHeader } from "@/components/exam/objective-test-catalog";
import { PracticeGuideLinks } from "@/components/exam/practice-guide-links";
import { ForecastClusterStrip } from "@/components/seo/forecast-cluster-strip";
import { PublicBreadcrumb, PublicPageShell } from "@/components/public/page-shell";
import { sortTestsByCollection } from "@/lib/test-ordering";
import { getTestSource } from "@/lib/test-sources";
import type { IeltsTest } from "@/lib/types";

const pathname = LISTENING_TESTS_HUB;
const publishedListening = cache(async () =>
  (await getIeltsTestSummaries(false)).filter(test => test.skill === "listening")
);

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ collection?: string | string[]; page?: string | string[] }>;
}) {
  const [tests, locale, query] = await Promise.all([publishedListening(), getLocale(), searchParams]);
  const en = locale === "en";
  const selected = catalogSelection(tests, test => getListeningCollectionLabel(test, en), query ?? {}, "collection", pathname);
  return buildPublicPageMetadata(catalogMetadata("Listening", selected, en));
}

function getListeningCollectionLabel(test: IeltsTest, isEn: boolean): string {
  const source = test.listening?.source;
  return source && /^cambridge\b/i.test(source)
    ? "Cambridge IELTS"
    : source?.replace(/ Academic$/, "") || (isEn ? "Other tests" : "Các đề khác");
}

export default async function ListeningTestsPage({
  searchParams,
}: {
  searchParams: Promise<{ collection?: string | string[]; page?: string | string[] }>;
}) {
  const [tests, locale, query] = await Promise.all([
    publishedListening(),
    getLocale(),
    searchParams,
  ]);
  const isEn = locale === "en";
  const title = isEn ? "IELTS Listening Practice Tests" : "Đề luyện thi IELTS Listening";
  const description = isEn
    ? `Choose from ${tests.length} IELTS Listening tests. Practice a full test or a question type, then review your score and explanations.`
    : `Chọn trong ${tests.length} đề IELTS Listening. Làm cả đề hoặc luyện theo dạng câu hỏi, rồi xem điểm và giải thích đáp án sau khi nộp bài.`;
  const breadcrumb = buildBreadcrumbJsonLd([
    { name: isEn ? "Home" : "Trang chủ", pathname: "/" },
    { name: isEn ? "IELTS Tests" : "Kho đề IELTS", pathname: "/tests" },
    { name: title, pathname },
  ]);

  const countByCollection = new Map<string, number>();
  const taggedTests = sortTestsByCollection(tests.map((test) => {
    const label = getListeningCollectionLabel(test, isEn);
    countByCollection.set(label, (countByCollection.get(label) ?? 0) + 1);
    return { test, label, source: label === "Cambridge IELTS" ? "cambridge" as const : getTestSource(test) };
  }));
  const availableCollections = [...countByCollection.entries()].map(([label, count]) => ({
    label,
    count,
  }));

  const { filter: selectedCollection, canonical, pagination } = catalogSelection(taggedTests, item => item.label, query, "collection", pathname);

  const itemList = buildCollectionItemListJsonLd({
    name: title,
    description: isEn
      ? `Choose from ${tests.length} IELTS Listening tests with audio, transcript, and explanations.`
      : `Chọn trong ${tests.length} đề IELTS Listening có audio, transcript và giải thích đáp án.`,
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
          question: "How many IELTS Listening tests are available on Ôn IELTS?",
          answer: `There are currently ${tests.length} IELTS Listening tests across Cambridge IELTS, IELTS Trainer, Practice Test Plus, and more, complete with audio, synced transcripts, and detailed answers.`,
        },
        {
          question: "Can I practice IELTS Listening by question type or dictation?",
          answer:
            "Yes. Every Listening test supports Full 40-question CBT mode, Question-Type practice, and interactive Listening Dictation with sentence-level audio replay.",
        },
      ]
    : [
        {
          question: "Ôn IELTS hiện có bao nhiêu đề luyện thi IELTS Listening?",
          answer: `Hệ thống hiện có ${tests.length} đề IELTS Listening từ Cambridge IELTS, IELTS Trainer, Practice Test Plus và nhiều bộ đề sát thật, kèm đầy đủ audio, transcript và giải thích đáp án.`,
        },
        {
          question: "Tôi có thể luyện IELTS Listening theo dạng câu hỏi hoặc nghe chép chính tả không?",
          answer:
            "Có. Mỗi đề Listening hỗ trợ chế độ thi đủ 40 câu chuẩn máy tính, luyện riêng từng dạng bài và chế độ Nghe chép chính tả từng câu giúp cải thiện kỹ năng bắt từ khóa.",
        },
      ];
  const faqJsonLd = buildFaqPageJsonLd(faqs);

  return (
    <PublicPageShell pattern="catalog">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumb) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemList) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }} />
      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "IELTS Tests" : "Kho đề IELTS", href: "/tests" },
          { label: "Listening" },
        ]}
      />
      <ObjectiveCatalogHeader
        title={title}
        description={description}
        links={[
          { href: "/tests", label: isEn ? "All IELTS tests" : "Tất cả đề IELTS" },
          {
            href: "/blog/ielts-listening-forecast-quy-1-2027-audio-transcript-dap-an",
            label: isEn ? "Listening Forecast Q1 2027" : "Forecast Q1 2027",
          },
          { href: "/luyen-nghe", label: isEn ? "Video Dictation" : "Video chép chính tả" },
          { href: "/band-calculator", label: isEn ? "Band Calculator" : "Tính Band" },
        ]}
        collections={availableCollections.length > 1 ? [
          { href: pathname, label: isEn ? "All collections" : "Tất cả bộ đề", active: selectedCollection === "all" },
          ...availableCollections.map(({ label, count }) => ({
            href: `${pathname}?collection=${encodeURIComponent(label)}`,
            label,
            count,
            active: selectedCollection === label,
          })),
        ] : []}
        count={pagination.totalItems}
        isEn={isEn}
      />
      <ObjectiveCatalogGrid entries={pagination.pageItems} skill="listening" isEn={isEn} />

      <CatalogPagination
        currentPage={pagination.currentPage}
        totalPages={pagination.totalPages}
        totalItems={pagination.totalItems}
        startIndex={pagination.startIndex}
        endIndex={pagination.endIndex}
        basePath={pathname}
        queryParams={{
          collection: selectedCollection !== "all" ? selectedCollection : undefined,
        }}
        isEn={isEn}
      />

      {selectedCollection === "all" && pagination.currentPage === 1 && (
        <PracticeGuideLinks
          tests={tests.map((test) => ({ slug: test.slug, title: isEn ? test.title_en : test.title_vi }))}
          skill="listening"
          isEn={isEn}
        />
      )}

      <ForecastClusterStrip activeSkill="listening" isEn={isEn} variant="hub" />

      <section aria-labelledby="listening-hub-faq" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 id="listening-hub-faq" className="text-lg font-bold text-slate-900 dark:text-white">
          {isEn ? "Frequently Asked Questions — IELTS Listening" : "Câu hỏi thường gặp về luyện đề IELTS Listening"}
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
          <Link href="/luyen-nghe" className="inline-flex min-h-11 items-center text-emerald-700 hover:underline dark:text-emerald-400">
            {isEn ? "Practice YouTube Dictation & Shadowing →" : "Luyện nghe chép chính tả & Shadowing →"}
          </Link>
          <Link href="/band-calculator" className="inline-flex min-h-11 items-center text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-300">
            {isEn ? "IELTS Listening Band Table →" : "Xem bảng quy đổi điểm Listening →"}
          </Link>
        </div>
      </section>
    </PublicPageShell>
  );
}
