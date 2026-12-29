import { Suspense } from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import {
  PublicBreadcrumb,
  PublicFilterPill,
  PublicPageShell,
  publicPageStyles as ps,
} from "@/components/public/page-shell";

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
  const inputClass =
    "min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

  const activeFilterCount = Object.values(filters).filter(Boolean).length;
  const tabDefinitions: Array<{
    id: ListeningTab;
    labelVi: string;
    labelEn: string;
    count: number;
  }> = [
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
