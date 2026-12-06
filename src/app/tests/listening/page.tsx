import { cache } from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { getIeltsTestSummaries } from "@/lib/db";
import { buildBreadcrumbJsonLd, buildCollectionItemListJsonLd, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { LISTENING_TESTS_HUB, READING_TESTS_HUB } from "@/lib/public-navigation";
import type { IeltsTest } from "@/lib/types";

const pathname = LISTENING_TESTS_HUB;
const publishedListening = cache(async () =>
  (await getIeltsTestSummaries(false)).filter(test => test.skill === "listening")
);

export async function generateMetadata() {
  const count = (await publishedListening()).length;
  return buildPublicPageMetadata({
    title: count ? `${count} đề luyện thi IELTS Listening có đáp án` : "Đề luyện thi IELTS Listening có đáp án",
    description: "Luyện IELTS Listening theo đề Cambridge IELTS, IELTS Trainer, Practice Test Plus và các bộ đề khác. Làm bài trực tuyến, xem điểm và giải thích đáp án.",
    pathname,
  });
}

export default async function ListeningTestsPage() {
  const [tests, locale] = await Promise.all([publishedListening(), getLocale()]);
  const isEn = locale === "en";
  const title = isEn ? "IELTS Listening Practice Tests" : "Đề luyện thi IELTS Listening";
  const breadcrumb = buildBreadcrumbJsonLd([
    { name: isEn ? "Home" : "Trang chủ", pathname: "/" },
    { name: isEn ? "IELTS Tests" : "Kho đề IELTS", pathname: "/tests" },
    { name: title, pathname },
  ]);
  const collections = new Map<string, IeltsTest[]>();
  for (const test of tests) {
    const source = test.listening?.source;
    const label = source && /^cambridge\b/i.test(source)
      ? "Cambridge IELTS"
      : source?.replace(/ Academic$/, "") || (isEn ? "Other tests" : "Các đề khác");
    const group = collections.get(label) ?? [];
    group.push(test);
    collections.set(label, group);
  }

  const itemList = buildCollectionItemListJsonLd({
    name: title,
    description: isEn
      ? `Choose from ${tests.length} IELTS Listening tests with audio, transcript, and explanations.`
      : `Chọn trong ${tests.length} đề IELTS Listening có audio, transcript và giải thích đáp án.`,
    pathname,
    items: tests.map((test) => ({
      name: isEn ? test.title_en : test.title_vi,
      pathname: `/tests/${test.slug}`,
    })),
    maxItems: 80,
  });

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumb) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemList) }} />
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-4 text-sm font-semibold">
          <Link href="/tests" className="text-emerald-700 hover:underline dark:text-emerald-300">
            {isEn ? "← All IELTS tests" : "← Tất cả đề IELTS"}
          </Link>
          <Link href={READING_TESTS_HUB} className="text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-300">
            {isEn ? "IELTS Reading Tests →" : "Kho đề IELTS Reading →"}
          </Link>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">{title}</h1>
        <p className="max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">
          {isEn
            ? `Choose from ${tests.length} IELTS Listening tests. Practice a full test or a question type, then review your score and explanations.`
            : `Chọn trong ${tests.length} đề IELTS Listening. Làm cả đề hoặc luyện theo dạng câu hỏi, rồi xem điểm và giải thích đáp án sau khi nộp bài.`}
        </p>
      </header>
      {[...collections].map(([collection, entries]) => (
        <section key={collection} className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{collection}</h2>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {entries.map(test => (
              <li key={test.slug}>
                <Link
                  href={`/tests/${test.slug}`}
                  prefetch={false}
                  className="block h-full rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium text-slate-800 hover:border-emerald-600 hover:text-emerald-800 dark:border-slate-700 dark:text-slate-200 dark:hover:text-emerald-300"
                >
                  {isEn ? test.title_en : test.title_vi}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
