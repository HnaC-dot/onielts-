import { Suspense } from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CatalogDisclosure } from "@/components/exam/catalog-disclosure";
import { getDictationLessons, getLearnVideos } from "@/lib/db";
import { buildListeningCatalog, filterListeningCatalog } from "@/lib/listening-catalog";
import {
  LISTENING_HUB,
  LISTENING_TABS,
  listeningHubHref,
  type ListeningTab,
} from "@/lib/public-navigation";
import { buildBreadcrumbJsonLd, getAppBaseUrl, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";

function pageText(isEn: boolean) {
  return {
    name: isEn ? "Video Dictation" : "Video chép chính tả",
    description: isEn
      ? "Practice IELTS listening with YouTube videos and synced sentence-by-sentence auto-pause dictation."
      : "Luyện nghe IELTS qua video YouTube có phụ đề đồng bộ — tự dừng cuối mỗi câu để nghe và chép chính tả.",
  };
}

export async function generateMetadata() {
  const text = pageText((await getLocale()) === "en");
  return buildPublicPageMetadata({
    title: text.name,
    description: text.description,
    pathname: LISTENING_HUB,
    keywords: ["video chép chính tả", "luyện nghe IELTS", "IELTS listening dictation"],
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
  const [query, videos, lessons] = await Promise.all([
    searchParams,
    getLearnVideos(),
    getDictationLessons(),
  ]);
  const activeTab = resolveTab(query);
  const catalog = buildListeningCatalog(activeTab, lessons, videos, isEn);
  const filters = Object.fromEntries(["q", "topic", "level", "access"].map((key) => [key, scalar(query, key)]));
  const items = filterListeningCatalog(catalog, filters);
  const choices = [
    { name: isEn ? "Topic" : "Chủ đề", key: "topic", values: [...new Set(catalog.map((item) => item.topic).filter(Boolean))].sort() },
    { name: isEn ? "Level" : "Mức độ", key: "level", values: [...new Set(catalog.map((item) => item.level).filter(Boolean))].sort() },
  ];
  const inputClass = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900";

  const activeFilterCount = Object.values(filters).filter(Boolean).length;
  const tabDefinitions: Array<{ id: ListeningTab; labelVi: string; labelEn: string; count: number }> = [
    { id: "video", labelVi: "Video chép chính tả", labelEn: "Video Dictation", count: videos.length },
    { id: "dictation", labelVi: "Bài mẫu Dictation", labelEn: "Dictation Lessons", count: lessons.length },
    { id: "shadowing", labelVi: "Shadowing (Nói đuổi)", labelEn: "Shadowing", count: lessons.length },
  ];
  const filterSummary =
    activeFilterCount > 0
      ? isEn
        ? `${activeFilterCount} active`
        : `${activeFilterCount} bộ lọc`
      : activeTab === "shadowing"
        ? isEn
          ? "All shadowing"
          : "Tất cả bài Shadowing"
        : activeTab === "dictation"
          ? isEn
            ? "All dictation"
            : "Tất cả bài mẫu"
          : isEn
            ? "All videos"
            : "Tất cả video";

  return (
    <>
      <nav
        aria-label={isEn ? "Listening practice modes" : "Chế độ luyện nghe"}
        className="flex flex-wrap items-center gap-2"
      >
        {tabDefinitions.map((tab) => {
          const isCurrent = tab.id === activeTab;
          return (
            <Link
              key={tab.id}
              href={listeningHubHref(tab.id === "video" ? undefined : tab.id)}
              aria-current={isCurrent ? "page" : undefined}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                isCurrent
                  ? "border-emerald-700 bg-emerald-700 text-white shadow-xs"
                  : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              }`}
            >
              <span>{isEn ? tab.labelEn : tab.labelVi}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                  isCurrent
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {tab.count}
              </span>
            </Link>
          );
        })}
      </nav>
      <CatalogDisclosure
        label={isEn ? "Search & filters" : "Tìm kiếm & bộ lọc"}
        value={filterSummary}
      >
        <form method="get" action={LISTENING_HUB} role="search" aria-label={isEn ? "Listening practice catalog" : "Kho bài luyện nghe"}
          className="grid items-end gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
          {activeTab !== "video" && <input type="hidden" name="tab" value={activeTab} />}
          <label className="space-y-1 text-sm font-medium">
            <span>{isEn ? "Find a lesson or video" : "Tìm bài luyện hoặc video"}</span>
            <input
              name="q"
              type="search"
              maxLength={140}
              defaultValue={filters.q}
              placeholder={isEn ? "Search by title or topic..." : "Nhập tên bài hoặc chủ đề..."}
              className={inputClass}
            />
          </label>
          {choices.map(({ key, name, values }) => (
            <label key={key} className="space-y-1 text-sm font-medium">
              <span>{name}</span>
              <select name={key} defaultValue={filters[key]} className={inputClass}>
                <option value="">{isEn ? "All" : "Tất cả"}</option>
                {values.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          ))}
          <label className="space-y-1 text-sm font-medium">
            <span>{isEn ? "Access" : "Quyền truy cập"}</span>
            <select name="access" defaultValue={filters.access} className={inputClass}>
              <option value="">{isEn ? "All" : "Tất cả"}</option>
              <option value="free">{isEn ? "Free" : "Miễn phí"}</option>
              <option value="premium">Premium</option>
            </select>
          </label>
          <button className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer">
            <Search className="size-4" aria-hidden="true" /> {isEn ? "Apply" : "Lọc"}
          </button>
        </form>
      </CatalogDisclosure>
      <div className="flex items-center justify-between gap-3 text-sm text-slate-600 dark:text-slate-300">
        <p>{items.length} {isEn ? "results" : "kết quả"}</p>
        {Object.values(filters).some(Boolean) && (
          <Link
            href={listeningHubHref(activeTab === "video" ? undefined : activeTab)}
            className="font-medium text-emerald-700 hover:underline dark:text-emerald-300"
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
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, idx) => (
            <li key={item.id}>
              <Link href={item.href} className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white hover:border-emerald-600 dark:border-slate-700 dark:bg-slate-900">
                {item.image && (
                  // YouTube assets are external and already used by the video detail pages.
                  // MASTER-085: Eager + high fetchPriority on above-the-fold LCP thumbnails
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
                <div className="flex grow flex-col gap-3 p-4">
                  <div className="flex flex-wrap gap-2">
                    {item.topic && <Badge>{item.topic}</Badge>}
                    {item.level && <Badge variant="secondary">{item.level}</Badge>}
                    <Badge variant={item.premium ? "amber" : "secondary"}>{item.premium ? "Premium" : isEn ? "Free" : "Miễn phí"}</Badge>
                  </div>
                  <h2 className="text-base font-semibold group-hover:underline">{item.title}</h2>
                  <p className="line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{item.detail}</p>
                  <div className="mt-auto flex items-center justify-between text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                    <span>{item.duration || (isEn ? "Start practice" : "Luyện ngay")}</span><ArrowRight className="size-4" aria-hidden="true" />
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default async function ListeningHubPage({ searchParams }: { searchParams: Promise<Query> }) {
  // Keep H1 + breadcrumb + structured data in immediate SSR HTML (never blocked by DB fetch or RootLoading skeleton)
  const locale = await getLocale();
  const isEn = locale === "en";
  const text = pageText(isEn);
  const home = isEn ? "Home" : "Trang chủ";
  const schema = [
    buildBreadcrumbJsonLd([{ name: home, pathname: "/" }, { name: text.name, pathname: LISTENING_HUB }]),
    { "@context": "https://schema.org", "@type": "CollectionPage", name: text.name,
      description: text.description, url: new URL(LISTENING_HUB, getAppBaseUrl()).href,
      inLanguage: isEn ? "en" : "vi" },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-4 sm:space-y-6 px-4 py-5 sm:py-9 sm:px-6">
      <link rel="preconnect" href="https://i.ytimg.com" crossOrigin="anonymous" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(schema) }} />
      <nav aria-label={isEn ? "Breadcrumb" : "Đường dẫn"} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
        <Link href="/" className="hover:underline">{home}</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{text.name}</span>
      </nav>
      <header className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-5 sm:py-7 dark:border-emerald-900 dark:bg-emerald-950/50 sm:px-8">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{text.name}</h1>
        <p className="mt-2 text-slate-700 dark:text-slate-200">{text.description}</p>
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
            <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <div
                  key={idx}
                  className="h-80 animate-pulse rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900"
                />
              ))}
            </div>
          </div>
        }
      >
        <ListeningCatalogSection searchParams={searchParams} isEn={isEn} />
      </Suspense>
    </div>
  );
}
