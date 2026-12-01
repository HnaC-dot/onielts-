import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight, Headphones, Mic, Play, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { YouTubeDictationFeedPanel } from "@/components/dictation/youtube-dictation-feed-panel";
import { getDictationLessons, getLearnVideos } from "@/lib/db";
import { buildListeningCatalog, filterListeningCatalog, listeningTab } from "@/lib/listening-catalog";
import { LISTENING_HUB, listeningHubHref } from "@/lib/public-navigation";
import { buildBreadcrumbJsonLd, getAppBaseUrl, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { fetchYouTubeChannelFeeds } from "@/lib/youtube-dictation-server";

function pageText(isEn: boolean) {
  return {
    name: isEn ? "Listening Practice" : "Luyện nghe IELTS",
    description: isEn
      ? "Practice with dictation, shadowing, and YouTube / IELTS videos with interactive transcripts."
      : "Luyện nghe IELTS bằng bài chép chính tả, nói đuổi Shadowing và video YouTube (CNBC, CNN...) có phụ đề tương tác.",
  };
}

export async function generateMetadata() {
  const text = pageText((await getLocale()) === "en");
  return buildPublicPageMetadata({ title: text.name, description: text.description, pathname: LISTENING_HUB });
}

type Query = Record<string, string | string[] | undefined>;

function scalar(query: Query, key: string) {
  const value = query[key];
  return typeof value === "string" ? value.trim().slice(0, 140) : "";
}

export default async function ListeningHubPage({ searchParams }: { searchParams: Promise<Query> }) {
  const [locale, query] = await Promise.all([getLocale(), searchParams]);
  const isEn = locale === "en";
  const text = pageText(isEn);
  const tab = listeningTab(scalar(query, "tab"));
  const [lessons, videos, ytFeed] = await Promise.all([
    tab === "video" ? [] : getDictationLessons(),
    tab === "video" ? getLearnVideos() : [],
    tab === "video"
      ? fetchYouTubeChannelFeeds("all").catch(() => ({
          videos: [],
          channels: [],
          partialError: undefined,
        }))
      : Promise.resolve({ videos: [], channels: [], partialError: undefined }),
  ]);
  const catalog = buildListeningCatalog(tab, lessons, videos, isEn);
  const filters = Object.fromEntries(["q", "topic", "level", "access"].map((key) => [key, scalar(query, key)]));
  const items = filterListeningCatalog(catalog, filters);
  const choices = [
    { name: isEn ? "Topic" : "Chủ đề", key: "topic", values: [...new Set(catalog.map((item) => item.topic).filter(Boolean))].sort() },
    { name: isEn ? "Level" : "Mức độ", key: "level", values: [...new Set(catalog.map((item) => item.level).filter(Boolean))].sort() },
  ];
  const tabs = [
    { id: "dictation", label: isEn ? "Dictation" : "Chép chính tả", Icon: Headphones },
    { id: "shadowing", label: "Shadowing", Icon: Mic },
    { id: "video", label: "Video", Icon: Play },
  ] as const;
  const home = isEn ? "Home" : "Trang chủ";
  const schema = [
    buildBreadcrumbJsonLd([{ name: home, pathname: "/" }, { name: text.name, pathname: LISTENING_HUB }]),
    { "@context": "https://schema.org", "@type": "CollectionPage", name: text.name,
      description: text.description, url: new URL(LISTENING_HUB, getAppBaseUrl()).href,
      inLanguage: isEn ? "en" : "vi" },
  ];
  const inputClass = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900";

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-9 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(schema) }} />
      <nav aria-label={isEn ? "Breadcrumb" : "Đường dẫn"} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
        <Link href="/" className="hover:underline">{home}</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{text.name}</span>
      </nav>
      <header className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-7 dark:border-emerald-900 dark:bg-emerald-950/50 sm:px-8">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{text.name}</h1>
        <p className="mt-2 text-slate-700 dark:text-slate-200">{text.description}</p>
      </header>
      <nav aria-label={isEn ? "Listening practice modes" : "Hình thức luyện nghe"} className="flex flex-wrap gap-2">
        {tabs.map(({ id, label, Icon }) => (
          <Link key={id} href={listeningHubHref(id)} aria-current={tab === id ? "page" : undefined}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold sm:px-5 ${tab === id
              ? "border-emerald-700 bg-emerald-700 text-white"
              : "border-slate-200 bg-white hover:border-emerald-600 dark:border-slate-700 dark:bg-slate-900"}`}>
            <Icon className="size-4" aria-hidden="true" />{label}
          </Link>
        ))}
      </nav>

      {tab === "video" && (
        <YouTubeDictationFeedPanel
          initialVideos={ytFeed.videos}
          initialFeedError={ytFeed.partialError}
        />
      )}

      {(tab !== "video" || catalog.length > 0) && (
        <>
          {tab === "video" && catalog.length > 0 && (
            <h2 className="pt-2 text-lg font-bold text-slate-900 dark:text-white">
              {isEn ? "Curated IELTS Video Lessons" : "Video bài học IELTS biên soạn"}
            </h2>
          )}
          <form method="get" action={LISTENING_HUB} role="search" aria-label={isEn ? "Listening catalog" : "Kho bài luyện nghe"}
            className="grid items-end gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
            <input type="hidden" name="tab" value={tab} />
            <label className="space-y-1 text-sm font-medium">
              <span>{isEn ? "Find a lesson" : "Tìm bài luyện"}</span>
              <input name="q" type="search" maxLength={140} defaultValue={filters.q} className={inputClass} />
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
          <div className="flex items-center justify-between gap-3 text-sm text-slate-600 dark:text-slate-300">
            <p>{items.length} {isEn ? "results" : "kết quả"}</p>
            {Object.values(filters).some(Boolean) && (
              <Link href={listeningHubHref(tab)} className="font-medium text-emerald-700 hover:underline dark:text-emerald-300">
                {isEn ? "Clear filters" : "Xóa bộ lọc"}
              </Link>
            )}
          </div>
          {items.length === 0 ? (
            <p className="rounded-xl border border-slate-200 p-6 dark:border-slate-700">
              {isEn ? "No lessons match these filters." : "Không có bài phù hợp với bộ lọc."}
            </p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <li key={item.id}>
                  <Link href={item.href} className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white hover:border-emerald-600 dark:border-slate-700 dark:bg-slate-900">
                    {item.image && (
                      // YouTube assets are external and already used by the video detail pages.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.image} alt="" loading="lazy" width={480} height={270} className="aspect-video w-full object-cover" />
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
      )}
    </div>
  );
}
