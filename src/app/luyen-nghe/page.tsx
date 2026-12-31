import { Suspense } from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight, BookOpen, Headphones, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { filterAndSortCambridgeDictationTests } from "@/lib/cambridge-dictation";
import {
  getDictationLessons,
  getIeltsTestSummaries,
  getLearnVideos,
} from "@/lib/db";
import { buildListeningCatalog, filterListeningCatalog } from "@/lib/listening-catalog";
import {
  cambridgeDictationHref,
  LISTENING_HUB,
  LISTENING_TABS,
  listeningHubHref,
  type ListeningTab,
} from "@/lib/public-navigation";
import { buildBreadcrumbJsonLd, getAppBaseUrl, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import {
  PublicBreadcrumb,
  PublicFilterPill,
  PublicPageShell,
  publicPageStyles as ps,
} from "@/components/public/page-shell";

function pageText(isEn: boolean) {
  return {
    name: isEn ? "Listening Dictation" : "Nghe chép chính tả IELTS",
    description: isEn
      ? "Practice sentence-by-sentence IELTS Listening dictation across Cambridge 10–21 (100% free) and synced YouTube videos."
      : "Luyện nghe chép chính tả từng câu miễn phí trọn bộ Cambridge IELTS 10–21 (48 đề · 192 Part) và kho video YouTube có phụ đề đồng bộ.",
  };
}

export async function generateMetadata() {
  const text = pageText((await getLocale()) === "en");
  return buildPublicPageMetadata({
    title: text.name,
    description: text.description,
    pathname: LISTENING_HUB,
    keywords: [
      "nghe chép chính tả Cambridge IELTS",
      "video chép chính tả",
      "luyện nghe IELTS",
      "IELTS listening dictation",
    ],
  });
}

type Query = Record<string, string | string[] | undefined>;

function scalar(query: Query, key: string) {
  const value = query[key];
  return typeof value === "string" ? value.trim().slice(0, 140) : "";
}

function resolveTab(query: Query): ListeningTab {
  const raw = scalar(query, "tab").toLowerCase();
  if ((LISTENING_TABS as readonly string[]).includes(raw)) {
    return raw as ListeningTab;
  }
  return "video";
}

async function ListeningCatalogSection({
  searchParams,
  isEn,
}: {
  searchParams: Promise<Query>;
  isEn: boolean;
}) {
  const [query, videos, lessons, testSummaries] = await Promise.all([
    searchParams,
    getLearnVideos(),
    getDictationLessons(),
    getIeltsTestSummaries(false),
  ]);
  const cambridgeTests = filterAndSortCambridgeDictationTests(testSummaries);
  const activeTab = resolveTab(query);

  const inputClass =
    "min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

  const tabDefinitions: Array<{
    id: ListeningTab;
    labelVi: string;
    labelEn: string;
    count: number;
  }> = [
    {
      id: "cambridge",
      labelVi: "Cambridge 10–21",
      labelEn: "Cambridge 10–21",
      count: cambridgeTests.length,
    },
    {
      id: "video",
      labelVi: "Video chép chính tả",
      labelEn: "Video Dictation",
      count: videos.length,
    },
    {
      id: "dictation",
      labelVi: "Bài mẫu Dictation",
      labelEn: "Dictation Lessons",
      count: lessons.length,
    },
    {
      id: "shadowing",
      labelVi: "Shadowing (Nói đuổi)",
      labelEn: "Shadowing",
      count: lessons.length,
    },
  ];

  if (activeTab === "cambridge") {
    const q = scalar(query, "q");
    const bookParam = scalar(query, "book");
    const selectedBook = bookParam ? Number(bookParam) : null;
    const availableBooks = Array.from(
      new Set(cambridgeTests.map((entry) => entry.meta.book))
    ).sort((a, b) => b - a);

    const normalizedSearch = q
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/đ/g, "d");

    const filteredCambridge = cambridgeTests.filter(({ test, meta }) => {
      if (selectedBook && meta.book !== selectedBook) return false;
      if (!normalizedSearch) return true;
      const haystack = `${meta.bookLabel} ${meta.testLabel} ${test.title_vi} ${test.title_en} ${test.slug}`
        .toLowerCase()
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .replace(/đ/g, "d");
      return haystack.includes(normalizedSearch);
    });

    const camFilterCount = (q ? 1 : 0) + (selectedBook ? 1 : 0);

    return (
      <div className="space-y-5">
        <nav
          aria-label={isEn ? "Listening practice modes" : "Chế độ luyện nghe"}
          className={ps.filterRail}
        >
          {tabDefinitions.map((tab) => (
            <PublicFilterPill
              key={tab.id}
              href={listeningHubHref(tab.id === "video" ? undefined : tab.id)}
              label={isEn ? tab.labelEn : tab.labelVi}
              count={tab.count}
              active={tab.id === activeTab}
            />
          ))}
        </nav>

        {/* Quick Book Filter Pills (Cam 21 -> Cam 10) */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={listeningHubHref("cambridge")}
            className={`${ps.pill} ${!selectedBook ? ps.pillActive : ""}`}
          >
            {isEn
              ? `All Books (${cambridgeTests.length})`
              : `Tất cả Cam 10–21 (${cambridgeTests.length})`}
          </Link>
          {availableBooks.map((book) => (
            <Link
              key={book}
              href={`${LISTENING_HUB}?tab=cambridge&book=${book}`}
              className={`${ps.pill} tabular-nums ${
                selectedBook === book ? ps.pillActive : ""
              }`}
            >
              Cam {book}
            </Link>
          ))}
        </div>

        <form
          method="get"
          action={LISTENING_HUB}
          role="search"
          aria-label={
            isEn ? "Filter Cambridge dictation tests" : "Tìm đề chép chính tả Cambridge"
          }
          className="grid items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-[2fr_1fr_auto]"
        >
          <input type="hidden" name="tab" value="cambridge" />
          <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>{isEn ? "Find a Cambridge test" : "Tìm đề Cambridge"}</span>
            <input
              name="q"
              type="search"
              maxLength={140}
              defaultValue={q}
              placeholder={
                isEn
                  ? "e.g. Cambridge 20 Test 2..."
                  : "VD: Cambridge 20 Test 2..."
              }
              className={inputClass}
            />
          </label>
          <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>{isEn ? "Book" : "Cuốn sách"}</span>
            <select
              name="book"
              defaultValue={selectedBook ? String(selectedBook) : ""}
              className={inputClass}
            >
              <option value="">{isEn ? "All (Cam 10–21)" : "Tất cả (Cam 10–21)"}</option>
              {availableBooks.map((book) => (
                <option key={book} value={book}>
                  Cambridge {book}
                </option>
              ))}
            </select>
          </label>
          <button className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition hover:bg-emerald-800 cursor-pointer">
            <Search className="h-4 w-4" aria-hidden="true" />
            {isEn ? "Apply" : "Lọc"}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-medium text-slate-600 tabular-nums dark:text-slate-400">
          <p>
            {filteredCambridge.length}{" "}
            {isEn ? "tests · 100% Free · Full sentence-by-sentence dictation" : "đề · Miễn phí 100% · Chép toàn bộ từng câu"}
          </p>
          {camFilterCount > 0 && (
            <Link
              href={listeningHubHref("cambridge")}
              className="inline-flex min-h-9 items-center font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              {isEn ? "Clear filters" : "Xóa bộ lọc"}
            </Link>
          )}
        </div>

        {filteredCambridge.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-base font-bold text-slate-900 dark:text-white">
              {isEn
                ? "No Cambridge tests match your filter."
                : "Chưa có đề Cambridge nào phù hợp với bộ lọc."}
            </p>
            <Link
              href={listeningHubHref("cambridge")}
              className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {isEn ? "Show all Cambridge 10–21" : "Xem tất cả Cam 10–21"}
            </Link>
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredCambridge.map(({ test, meta }) => {
              const title = isEn
                ? test.title_en || test.title_vi
                : test.title_vi || test.title_en;
              return (
                <li key={test.id}>
                  <div className="flex h-full flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-emerald-400 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700">
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge className="border-emerald-200/80 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
                          {meta.bookLabel}
                        </Badge>
                        <Badge variant="secondary">{meta.testLabel}</Badge>
                        <Badge variant="secondary">
                          {isEn ? "Free" : "Miễn phí"}
                        </Badge>
                      </div>

                      <Link
                        href={cambridgeDictationHref(test.slug, 1)}
                        className="block text-base font-bold leading-snug text-slate-900 hover:text-emerald-700 hover:underline dark:text-white dark:hover:text-emerald-400"
                      >
                        {title}
                      </Link>

                      {/* Direct Part 1 - 4 launch buttons */}
                      <div className="grid grid-cols-4 gap-1.5 pt-1">
                        {[1, 2, 3, 4].map((pNum) => (
                          <Link
                            key={pNum}
                            href={cambridgeDictationHref(test.slug, pNum)}
                            className="inline-flex min-h-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-bold text-slate-700 transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-emerald-600 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-300"
                          >
                            Part {pNum}
                          </Link>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                      <Link
                        href={`/tests/${encodeURIComponent(test.slug)}`}
                        className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-sky-700 dark:text-slate-400 dark:hover:text-sky-400"
                      >
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        {isEn ? "Exam mode" : "Làm đề thi"}
                      </Link>
                      <Link
                        href={cambridgeDictationHref(test.slug, 1)}
                        className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                        {isEn ? "Start dictation" : "Nghe chép ngay"}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  const catalog = buildListeningCatalog(activeTab, lessons, videos, isEn);
  const filters = Object.fromEntries(
    ["q", "topic", "level", "access"].map((key) => [key, scalar(query, key)])
  );
  const items = filterListeningCatalog(catalog, filters);
  const choices = [
    {
      name: isEn ? "Topic" : "Chủ đề",
      key: "topic",
      values: [...new Set(catalog.map((item) => item.topic).filter(Boolean))].sort(),
    },
    {
      name: isEn ? "Level" : "Mức độ",
      key: "level",
      values: [...new Set(catalog.map((item) => item.level).filter(Boolean))].sort(),
    },
  ];
  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  return (
    <div className="space-y-5">
      <nav
        aria-label={isEn ? "Listening practice modes" : "Chế độ luyện nghe"}
        className={ps.filterRail}
      >
        {tabDefinitions.map((tab) => (
          <PublicFilterPill
            key={tab.id}
            href={listeningHubHref(tab.id === "video" ? undefined : tab.id)}
            label={isEn ? tab.labelEn : tab.labelVi}
            count={tab.count}
            active={tab.id === activeTab}
          />
        ))}
      </nav>

      <form
        method="get"
        action={LISTENING_HUB}
        role="search"
        aria-label={isEn ? "Listening practice catalog" : "Kho bài luyện nghe"}
        className="grid items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]"
      >
        {activeTab !== "video" && <input type="hidden" name="tab" value={activeTab} />}
        <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <span>{isEn ? "Find a lesson or video" : "Tìm bài luyện hoặc video"}</span>
          <input
            name="q"
            type="search"
            maxLength={140}
            defaultValue={filters.q}
            placeholder={
              isEn ? "Search by title or topic..." : "Nhập tên bài hoặc chủ đề..."
            }
            className={inputClass}
          />
        </label>
        {choices.map(({ key, name, values }) => (
          <label
            key={key}
            className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            <span>{name}</span>
            <select name={key} defaultValue={filters[key]} className={inputClass}>
              <option value="">{isEn ? "All" : "Tất cả"}</option>
              {values.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <span>{isEn ? "Access" : "Quyền truy cập"}</span>
          <select name="access" defaultValue={filters.access} className={inputClass}>
            <option value="">{isEn ? "All" : "Tất cả"}</option>
            <option value="free">{isEn ? "Free" : "Miễn phí"}</option>
            <option value="premium">Premium</option>
          </select>
        </label>
        <button className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition hover:bg-emerald-800 cursor-pointer">
          <Search className="h-4 w-4" aria-hidden="true" />
          {isEn ? "Apply" : "Lọc"}
        </button>
      </form>

      <div className="flex items-center justify-between gap-3 text-xs font-medium text-slate-600 tabular-nums dark:text-slate-400">
        <p>
          {items.length} {isEn ? "results" : "kết quả"}
        </p>
        {activeFilterCount > 0 && (
          <Link
            href={listeningHubHref(activeTab === "video" ? undefined : activeTab)}
            className="inline-flex min-h-11 items-center font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            {isEn ? "Clear filters" : "Xóa bộ lọc"}
          </Link>
        )}
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-base font-bold text-slate-900 dark:text-white">
            {activeFilterCount > 0
              ? isEn
                ? "No lessons match these filters."
                : "Chưa có bài luyện phù hợp với bộ lọc."
              : activeTab === "shadowing"
              ? isEn
                ? "Shadowing lessons are being updated."
                : "Kho bài mẫu Shadowing đang được cập nhật."
              : activeTab === "dictation"
              ? isEn
                ? "Sample Dictation lessons are being updated."
                : "Kho bài mẫu Dictation đang được cập nhật."
              : isEn
              ? "No videos are published yet."
              : "Chưa có video nào được xuất bản."}
          </p>
          <p className="mx-auto max-w-md text-sm text-slate-600 dark:text-slate-400">
            {activeTab !== "video"
              ? isEn
                ? "In the meantime, practice sentence-by-sentence dictation with synced YouTube videos."
                : "Trong lúc chờ bổ sung bài mẫu, bạn có thể luyện nghe chép chính tả từng câu với kho video YouTube có sẵn phụ đề đồng bộ."
              : isEn
              ? "Try clearing your filters or searching with a different keyword."
              : "Hãy thử xóa bộ lọc hoặc tìm kiếm với từ khóa khác."}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {activeFilterCount > 0 && (
              <Link
                href={listeningHubHref(activeTab === "video" ? undefined : activeTab)}
                className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {isEn ? "Clear filters" : "Xóa bộ lọc"}
              </Link>
            )}
            {activeTab !== "video" && (
              <Link
                href={LISTENING_HUB}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                {isEn ? "Explore Video Dictation" : "Mở kho Video chép chính tả"}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, idx) => (
            <li key={item.id}>
              <Link
                href={item.href}
                className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-sky-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-600"
              >
                {item.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.image}
                    alt={item.title}
                    loading={idx < 2 ? "eager" : "lazy"}
                    fetchPriority={idx === 0 ? "high" : undefined}
                    decoding="async"
                    width={480}
                    height={270}
                    className="aspect-video w-full object-cover"
                  />
                )}
                <div className="flex grow flex-col gap-3 p-5">
                  <div className="flex flex-wrap gap-1.5">
                    {item.topic && (
                      <Badge className="border-sky-200/80 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/60 dark:text-sky-300">
                        {item.topic}
                      </Badge>
                    )}
                    {item.level && <Badge variant="secondary">{item.level}</Badge>}
                    <Badge variant={item.premium ? "amber" : "secondary"}>
                      {item.premium ? "Premium" : isEn ? "Free" : "Miễn phí"}
                    </Badge>
                  </div>
                  <h2 className="text-base font-bold leading-snug text-slate-900 group-hover:text-emerald-700 group-hover:underline dark:text-white dark:group-hover:text-emerald-400">
                    {item.title}
                  </h2>
                  <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.detail}
                  </p>
                  <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-bold text-emerald-700 dark:border-slate-800 dark:text-emerald-400">
                    <span className="tabular-nums">
                      {item.duration || (isEn ? "Start practice" : "Luyện ngay")}
                    </span>
                    <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function ListeningHubPage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const locale = await getLocale();
  const isEn = locale === "en";
  const text = pageText(isEn);
  const home = isEn ? "Home" : "Trang chủ";
  const schema = [
    buildBreadcrumbJsonLd([
      { name: home, pathname: "/" },
      { name: text.name, pathname: LISTENING_HUB },
    ]),
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: text.name,
      description: text.description,
      url: new URL(LISTENING_HUB, getAppBaseUrl()).href,
      inLanguage: isEn ? "en" : "vi",
    },
  ];

  return (
    <PublicPageShell pattern="catalog">
      <link rel="preconnect" href="https://i.ytimg.com" crossOrigin="anonymous" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(schema) }}
      />

      <PublicBreadcrumb
        items={[{ label: home, href: "/" }, { label: text.name }]}
        ariaLabel={isEn ? "Breadcrumb" : "Đường dẫn"}
      />

      <header className={ps.header}>
        <div className={ps.headerBody}>
          <h1 className={`ht-tests-h1 text-2xl sm:text-3xl font-bold ${ps.title}`}>
            {text.name}
          </h1>
          <p className={ps.description}>{text.description}</p>
        </div>
        <div className={ps.headerActions}>
          <Link href="/dictation" prefetch={false} className={ps.utilityLink}>
            {isEn ? "Paste YouTube URL" : "Chép chính tả YouTube bất kỳ"}
          </Link>
        </div>
      </header>

      <Suspense
        fallback={
          <div className="space-y-5 min-h-[720px]" aria-busy="true">
            <div className="flex flex-wrap gap-2">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-11 w-40 animate-pulse rounded-xl bg-slate-200/80 dark:bg-slate-800"
                />
              ))}
            </div>
            <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <div
                  key={idx}
                  className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900"
                />
              ))}
            </div>
          </div>
        }
      >
        <ListeningCatalogSection searchParams={searchParams} isEn={isEn} />
      </Suspense>
    </PublicPageShell>
  );
}
