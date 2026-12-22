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
import { catalog as vocabularyCatalog, totalEntries } from "@/app/vocabulary/catalog";

const QUICK_LINKS = [
  { title: "Từ vựng IELTS Reading — Săn từ cùng Onie (Cam 21)", href: "/vocabulary", category: "Từ vựng" },
  { title: "VocabLoop — Flashcard FSRS & Lật thẻ 3D", href: "/flashcards", category: "Từ vựng" },
  { title: "Sổ tay từ vựng cá nhân", href: "/vocabulary/so-tay", category: "Từ vựng" },
  { title: "Luyện nghe IELTS · Chép chính tả, Shadowing, Video", href: listeningHubHref(), category: "Luyện nghe" },
  { title: "Tính điểm Band IELTS", href: "/band-calculator", category: "Tính điểm" },
];

function normalizeSearchText(raw: string): string {
  return raw
    .normalize("NFD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("đ", "d")
    .replace(/\s+/g, " ")
    .trim();
}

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

  const entries: SearchCatalogEntry[] = [
    {
      title: `Từ vựng Cambridge IELTS 21 (${totalEntries} từ) — Săn từ cùng Onie`,
      href: "/vocabulary",
      category: "Từ vựng",
      haystack: normalizeSearchText(
        "Từ vựng IELTS Reading vocabulary san tu cung onie cambridge 21 cam21 paraphrase pdf"
      ),
    },
    {
      title: "VocabLoop — Trạm Sạc Từ (FSRS & Lật thẻ 3D)",
      href: "/flashcards",
      category: "Từ vựng",
      haystack: normalizeSearchText(
        "VocabLoop flashcards flashcard fsrs lat the 3d on tu vung tram sac tu"
      ),
    },
    {
      title: "Sổ tay từ vựng cá nhân",
      href: "/vocabulary/so-tay",
      category: "Từ vựng",
      haystack: normalizeSearchText("Sổ tay từ vựng so tay vocabulary notebook da luu"),
    },
    ...QUICK_LINKS.slice(3).map((link) => ({
      ...link,
      haystack: normalizeSearchText(`${link.title} ${link.category}`),
    })),
  ];

  for (const vocab of vocabularyCatalog) {
    entries.push({
      title: `Cam 21 Test ${vocab.testNumber} · P${vocab.p}: ${vocab.label} (${vocab.short})`,
      href: `/vocabulary/${vocab.slug}`,
      category: "Từ vựng Reading",
      haystack: normalizeSearchText(
        `từ vựng vocabulary cambridge 21 cam 21 cam21 test ${vocab.testNumber} passage ${vocab.p} t${vocab.testNumber} p${vocab.p} ${vocab.title} ${vocab.label} ${vocab.short} ${vocab.topicEn ?? ""} ${vocab.slug}`
      ),
    });
  }

  for (const t of tests) {
    entries.push({
      title: t.title_vi,
      href: `/tests/${t.slug}`,
      category: `Đề thi ${t.skill.toUpperCase()}`,
      haystack: normalizeSearchText(`${t.title_vi} ${t.title_en} ${t.skill} ${t.slug}`),
    });
  }

  for (const p of sounds) {
    entries.push({
      title: `${p.symbol} — ${p.title_vi}`,
      href: `/pronunciation/${p.slug}`,
      category: "Phát âm IPA",
      haystack: normalizeSearchText(`${p.symbol} ${p.title_vi} ${p.slug}`),
    });
  }

  for (const d of dictations) {
    entries.push({
      title: d.title_vi,
      href: dictationLessonHref(d.slug),
      category: "Chép chính tả",
      haystack: normalizeSearchText(`${d.title_vi} ${d.title_en} ${d.slug}`),
    });
  }

  for (const v of videos) {
    entries.push({
      title: v.title_vi,
      href: `/videos/${v.slug}`,
      category: "Video học IELTS",
      haystack: normalizeSearchText(`${v.title_vi} ${v.title_en} ${v.slug}`),
    });
  }

  for (const post of posts) {
    entries.push({
      title: post.title_vi,
      href: `/blog/${post.slug}`,
      category: "Blog IELTS",
      haystack: normalizeSearchText(`${post.title_vi} ${post.title_en} ${post.slug}`),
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
  const q = normalizeSearchText((searchParams.get("q") ?? "").slice(0, 100));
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
