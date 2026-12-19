import { NextResponse } from "next/server";
import {
  getBlogPosts,
  getDictationLessons,
  getIeltsTestSummaries,
  getLearnVideos,
  getPronunciationSounds,
} from "@/lib/db";
import { dictationLessonHref, listeningHubHref } from "@/lib/public-navigation";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";

const QUICK_LINKS = [
  { title: "Luyện nghe IELTS · Chép chính tả, Shadowing, Video", href: listeningHubHref(), category: "Luyện nghe" },
  { title: "Tính điểm Band IELTS", href: "/band-calculator", category: "Tính điểm" },
];

interface SearchCatalogEntry {
  title: string;
  href: string;
  category: string;
  haystack: string;
}

const CATALOG_TTL_MS = 600_000;
let cachedCatalog: { expiresAt: number; entries: SearchCatalogEntry[] } | null = null;

async function getSearchCatalog(): Promise<SearchCatalogEntry[]> {
  const now = Date.now();
  if (cachedCatalog && cachedCatalog.expiresAt > now) {
    return cachedCatalog.entries;
  }

  const [tests, sounds, dictations, videos, posts] =
    await Promise.all([
      getIeltsTestSummaries(false),
      getPronunciationSounds(),
      getDictationLessons(),
      getLearnVideos(),
      getBlogPosts(false),
    ]);

  const entries: SearchCatalogEntry[] = QUICK_LINKS.map((link) => ({
    ...link,
    haystack: link.title.toLowerCase(),
  }));

  for (const t of tests) {
    entries.push({
      title: t.title_vi,
      href: `/tests/${t.slug}`,
      category: `Đề thi ${t.skill.toUpperCase()}`,
      haystack: `${t.title_vi} ${t.title_en} ${t.skill} ${t.slug}`.toLowerCase(),
    });
  }

  for (const p of sounds) {
    entries.push({
      title: `${p.symbol} — ${p.title_vi}`,
      href: `/pronunciation/${p.slug}`,
      category: "Phát âm IPA",
      haystack: `${p.symbol} ${p.title_vi} ${p.slug}`.toLowerCase(),
    });
  }

  for (const d of dictations) {
    entries.push({
      title: d.title_vi,
      href: dictationLessonHref(d.slug),
      category: "Chép chính tả",
      haystack: `${d.title_vi} ${d.title_en} ${d.slug}`.toLowerCase(),
    });
  }

  for (const v of videos) {
    entries.push({
      title: v.title_vi,
      href: `/videos/${v.slug}`,
      category: "Video học IELTS",
      haystack: `${v.title_vi} ${v.title_en} ${v.slug}`.toLowerCase(),
    });
  }

  for (const post of posts) {
    entries.push({
      title: post.title_vi,
      href: `/blog/${post.slug}`,
      category: "Blog IELTS",
      haystack: `${post.title_vi} ${post.title_en} ${post.slug}`.toLowerCase(),
    });
  }

  cachedCatalog = { expiresAt: now + CATALOG_TTL_MS, entries };
  return entries;
}

export async function GET(req: Request) {
  const rate = await checkRateLimit(
    `search:${getRequestClientKey(req)}`,
    45,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Bạn tìm kiếm quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 100);
  if (!q) {
    return NextResponse.json(
      { results: QUICK_LINKS },
      { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } }
    );
  }

  const catalog = await getSearchCatalog();
  const results: { title: string; href: string; category: string }[] = [];
  for (const entry of catalog) {
    if (entry.haystack.includes(q)) {
      results.push({
        title: entry.title,
        href: entry.href,
        category: entry.category,
      });
      if (results.length >= 12) break;
    }
  }

  return NextResponse.json(
    { results },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
  );
}
