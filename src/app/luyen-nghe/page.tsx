import { Suspense } from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CatalogDisclosure } from "@/components/exam/catalog-disclosure";
import { getLearnVideos } from "@/lib/db";
import { buildListeningCatalog, filterListeningCatalog } from "@/lib/listening-catalog";
import { LISTENING_HUB } from "@/lib/public-navigation";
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

async function ListeningCatalogSection({
  searchParams,
  isEn,
}: {
  searchParams: Promise<Query>;
  isEn: boolean;
}) {
  const [query, videos] = await Promise.all([searchParams, getLearnVideos()]);
  const catalog = buildListeningCatalog("video", [], videos, isEn);
  const filters = Object.fromEntries(["q", "topic", "level", "access"].map((key) => [key, scalar(query, key)]));
  const items = filterListeningCatalog(catalog, filters);
  const choices = [
    { name: isEn ? "Topic" : "Chủ đề", key: "topic", values: [...new Set(catalog.map((item) => item.topic).filter(Boolean))].sort() },
    { name: isEn ? "Level" : "Mức độ", key: "level", values: [...new Set(catalog.map((item) => item.level).filter(Boolean))].sort() },
  ];
  const inputClass = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900";

  const activeFilterCount = Object.values(filters).filter(Boolean).length;
  const filterSummary =
    activeFilterCount > 0
      ? isEn
        ? `${activeFilterCount} active`
        : `${activeFilterCount} bộ lọc`
      : isEn
        ? "All videos"
        : "Tất cả video";

  return (
    <>
      <CatalogDisclosure
        label={isEn ? "Search & filters" : "Tìm kiếm & bộ lọc"}
        value={filterSummary}
      >
        <form method="get" action={LISTENING_HUB} role="search" aria-label={isEn ? "Video dictation catalog" : "Kho video chép chính tả"}
          className="grid items-end gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
          <label className="space-y-1 text-sm font-medium">
            <span>{isEn ? "Find a video" : "Tìm video"}</span>
            <input
              name="q"
              type="search"
              maxLength={140}
              defaultValue={filters.q}
              placeholder={isEn ? "Search by title or topic..." : "Nhập tên video hoặc chủ đề..."}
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
          <button className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">
            <Search className="size-4" aria-hidden="true" /> {isEn ? "Apply" : "Lọc"}
          </button>
        </form>
      </CatalogDisclosure>
      <div className="flex items-center justify-between gap-3 text-sm text-slate-600 dark:text-slate-300">
        <p>{items.length} {isEn ? "results" : "kết quả"}</p>
        {Object.values(filters).some(Boolean) && (
          <Link href={LISTENING_HUB} className="font-medium text-emerald-700 hover:underline dark:text-emerald-300">
            {isEn ? "Clear filters" : "Xóa bộ lọc"}
          </Link>
        )}
      </div>
      {items.length === 0 ? (
        <p className="rounded-xl border border-slate-200 p-6 dark:border-slate-700">
          {isEn ? "No videos match these filters." : "Chưa có video phù hợp với bộ lọc."}
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li key={item.id}>
              <Link href={item.href} className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white hover:border-emerald-600 dark:border-slate-700 dark:bg-slate-900">
                {item.image && (
                  // YouTube assets are external and already used by the video detail pages.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.image} alt={item.title} loading="lazy" decoding="async" width={480} height={270} className="aspect-video w-full object-cover" />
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-64 animate-pulse rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
        }
      >
        <ListeningCatalogSection searchParams={searchParams} isEn={isEn} />
      </Suspense>
    </div>
  );
}
