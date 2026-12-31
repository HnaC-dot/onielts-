import { catalog as vocabularyCatalog } from "./vocabulary/catalog";
import { isNoindexRoutePath } from "@/lib/domain-redirect";
import { unstable_cache } from "next/cache";
import { logError } from "@/lib/logger";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { DEFAULT_SITE_SEO_SETTINGS } from "@/lib/seo-cms-shared";
import { publicFeaturesWithDefaults } from "@/lib/public-navigation";
import type { MetadataRoute } from "next";
import {
  mapTestSummaryRow, isHiddenIncompleteDemoTest,
  getBlogPosts,
  getCourses,
  getDictationLessons,
  getIeltsTestSummaries,
  getLearnVideos,
  getPronunciationSounds,
} from "@/lib/db";
import {
  getSiteSeoSettings,
  listPublicStaticPages,
} from "@/lib/site-content";
import { getAppBaseUrl } from "@/lib/seo";
import { getPublishedPublicFeatures } from "@/lib/cms-appearance";
import { cambridgeDictationHref, dictationLessonHref, LISTENING_HUB, LISTENING_TESTS_HUB, publicFeatureForPath, READING_TESTS_HUB } from "@/lib/public-navigation";
import { parseCambridgeDictationMeta } from "@/lib/cambridge-dictation";
import { GENERAL_AI_TOOLS } from "@/lib/ai-tools-config";

// Keep force-dynamic so offline/CI builds never fail prerendering without live DB;
// runtime responses are cached 15m via both `unstable_cache` (900s) and CDN `s-maxage=900` (next.config.ts).
export const dynamic = "force-dynamic";

const STATIC_FALLBACK_DATE = new Date("2026-12-07T00:00:00.000Z");
const VOCABULARY_LAST_MOD = new Date("2026-12-22T00:00:00.000Z");

function safeDate(raw?: string | null, fallback = STATIC_FALLBACK_DATE): Date {
  if (!raw) return fallback;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

// The general catalog loaders intentionally use demos or empty lists during outages.
// Sitemap generation needs strict reads to avoid caching a partial success.
async function source<T>(name: string, load: () => Promise<T>) {
  try {
    return await load();
  } catch (err) {
    logError("sitemap.source_failed", err, { source: name });
    throw err;
  }
}

async function buildSitemap(baseUrl: string): Promise<MetadataRoute.Sitemap> {
  const staticLastMod = STATIC_FALLBACK_DATE;
  const db = isSupabaseConfigured() ? createSupabaseAdminClient() : null;
  if (!db && (isSupabaseConfigured() || process.env.NODE_ENV === "production")) {
    logError("sitemap.database_unavailable");
    throw new Error("Sitemap database unavailable");
  }
  const settings = db ? await source("site_settings", async () => {
    const { data, error } = await db.from("site_settings").select("key,value")
      .in("key", ["seo", "appearance_published"]);
    if (error || !data) throw new Error("Sitemap settings unavailable");
    return Object.fromEntries(data.map(row => [row.key, row.value]));
  }) : null;
  const seo = settings ? { ...DEFAULT_SITE_SEO_SETTINGS, ...settings.seo } : await getSiteSeoSettings();
  const features = settings ? publicFeaturesWithDefaults(settings.appearance_published?.features)
    : await getPublishedPublicFeatures();

  type LinkRow = {
    slug: string; seo_meta?: { robotsIndex?: boolean }; updated_at?: string; published_at?: string;
    sentences?: unknown[]; first_sentence?: unknown;
  };
  async function rows(table: string, fields: string, local: () => Promise<LinkRow[]>) {
    return source(table, async () => {
      if (!db) return local();
      const all: LinkRow[] = [];
      for (let offset = 0; ; offset += 500) {
        let query = db.from(table).select(fields).order("slug").range(offset, offset + 499);
        if (table === "blog_posts") {
          query = query.or("status.eq.published,and(status.eq.scheduled,scheduled_at.lte." + new Date().toISOString() + ")");
        } else if (table === "static_pages") {
          query = query.eq("status", "published");
        } else {
          query = query.eq("is_published", true);
        }
        const { data, error } = await query;
        if (error || !data) throw new Error("Failed to load " + table);
        all.push(...(data as unknown as LinkRow[]));
        if (data.length < 500) return all;
      }
    });
  }
  const [tests, courses, sounds, dictations, videos, posts, staticPages] =
    await Promise.all([
      !seo.sitemapIncludeTests ? [] : db ? rows("ielts_tests",
        "id,slug,skill,seo_meta,updated_at,created_at,question_count:test_data->>questionCount,writing_source:test_data->writingExam->>source,speaking_source:test_data->speakingExam->>source",
        async () => []).then(list => list.map(mapTestSummaryRow).filter(t => !isHiddenIncompleteDemoTest(t)))
        : source("ielts_tests", () => getIeltsTestSummaries(false)),
      features.courses && seo.sitemapIncludeCourses ? rows("courses", "slug,seo_meta", () => getCourses(false)) : [],
      seo.sitemapIncludePronunciation ? rows("pronunciation_sounds", "slug,seo_meta", () => getPronunciationSounds(false)) : [],
      rows("dictation_lessons", "slug,seo_meta,first_sentence:sentences->0", () => getDictationLessons(false)),
      seo.sitemapIncludeVideos ? rows("learn_videos", "slug,seo_meta", () => getLearnVideos(false)) : [],
      seo.sitemapIncludeBlog ? rows("blog_posts", "slug,seo_meta,updated_at,published_at", () => getBlogPosts(false)) : [],
      seo.sitemapIncludeStaticPages ? rows("static_pages", "slug,seo_meta,updated_at", () => listPublicStaticPages()) : [],
    ]);

  const staticPageMap = new Map(staticPages.map((p) => [`/${p.slug}`, p]));

  // Public indexable core pages ONLY (personal pages excluded; MASTER-056 omits empty hubs
  // and avoids reading unused tables such as writing_exercises / conversation_topics)
  const coreRoutes = [
    "",
    "/tests",
    READING_TESTS_HUB,
    "/vocabulary",
    ...vocabularyCatalog.map((lesson) => "/vocabulary/" + lesson.slug),
    LISTENING_TESTS_HUB,
    "/mock-test",
    "/daily-exam",
    "/leaderboard",
    "/he-ielts",
    "/band-calculator",
    "/writing",
    "/writing/generator",
    "/speaking",
    "/speaking/generator",
    "/tools",
    "/tools/text-to-speech",
    ...(courses.length > 0 ? ["/courses"] : []),
    ...(sounds.length > 0 ? ["/pronunciation"] : []),
    LISTENING_HUB,
    "/blog",
    "/mentor",
    "/pricing",
    "/contact",
    "/feature-requests",
    "/sitemap-html",
  ];

  const entries: MetadataRoute.Sitemap = coreRoutes.map((path) => {
    const isVocabularyRoute = path === "/vocabulary" || path.startsWith("/vocabulary/");
    return {
      url: `${baseUrl}${path}`,
      lastModified: isVocabularyRoute ? VOCABULARY_LAST_MOD : staticLastMod,
      changeFrequency: path === "" || path === "/daily-exam" ? "daily" : "weekly",
      priority: path === "" ? 1.0 : isVocabularyRoute ? 0.85 : 0.8,
    };
  });

  if (seo.sitemapIncludeStaticPages) {
    const defaultStaticSlugs = [
      "/about",
      "/legal/privacy",
      "/legal/terms",
      "/legal/dmca",
      "/legal/disclaimers",
      "/legal/refund-policy",
      "/legal/faqs",
    ];
    const seen = new Set<string>();

    for (const page of staticPages) {
      const path = `/${page.slug}`;
      seen.add(path);
      if (page.seo_meta?.robotsIndex === false) continue;
      entries.push({
        url: `${baseUrl}${path}`,
        lastModified: safeDate(page.updated_at, staticLastMod),
        changeFrequency: "monthly",
        priority: path === "/about" ? 0.75 : 0.6,
      });
    }

    for (const fallbackPath of defaultStaticSlugs) {
      if (seen.has(fallbackPath) || staticPageMap.has(fallbackPath)) continue;
      entries.push({
        url: `${baseUrl}${fallbackPath}`,
        lastModified: staticLastMod,
        changeFrequency: "monthly",
        priority: fallbackPath === "/about" ? 0.75 : 0.6,
      });
    }
  }

  for (const t of features.tools ? GENERAL_AI_TOOLS : []) {
    entries.push({
      url: `${baseUrl}/tools/${t.slug}`,
      lastModified: staticLastMod,
      changeFrequency: "weekly",
      priority: 0.8,
    });
  }

  // Published IELTS tests (route legacy Writing/Speaking tests without CBT exam payload to /tests/[slug] to avoid 404)
  if (seo.sitemapIncludeTests) {
    for (const test of tests) {
      if (test.seo_meta?.robotsIndex === false) continue;
      const routePrefix =
        test.skill === "writing" && (test.writingSource || test.writingExam)
          ? "writing"
          : test.skill === "speaking" && (test.speakingSource || test.speakingExam)
          ? "speaking"
          : "tests";
      entries.push({
        url: `${baseUrl}/${routePrefix}/${test.slug}`,
        lastModified: safeDate(test.updated_at || test.created_at, staticLastMod),
        changeFrequency: "weekly",
        priority: 0.85,
      });

      // Free Cambridge 10–21 Listening sentence-by-sentence dictation pages
      if (
        test.skill === "listening" &&
        parseCambridgeDictationMeta({ ...test, is_published: true })
      ) {
        entries.push({
          url: `${baseUrl}${cambridgeDictationHref(test.slug)}`,
          lastModified: safeDate(test.updated_at || test.created_at, staticLastMod),
          changeFrequency: "weekly",
          priority: 0.8,
        });
      }
    }
  }

  // Lesson, conversation and exercise selectors share their parent canonical URL.
  if (seo.sitemapIncludeCourses) {
    for (const c of courses) {
      if (c.seo_meta?.robotsIndex === false) continue;
      entries.push({
        url: `${baseUrl}/courses/${c.slug}`,
        lastModified: staticLastMod,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
  }

  // Published IPA pronunciation pages
  if (seo.sitemapIncludePronunciation) {
    for (const p of sounds) {
      if (p.seo_meta?.robotsIndex === false) continue;
      entries.push({
        url: `${baseUrl}/pronunciation/${p.slug}`,
        lastModified: staticLastMod,
        changeFrequency: "monthly",
        priority: 0.75,
      });
    }
  }

  // Published Dictation & Shadowing lessons
  for (const d of dictations) {
    if (d.seo_meta?.robotsIndex === false || !(d.sentences?.length || ("first_sentence" in d && d.first_sentence))) continue;
    entries.push({
      url: `${baseUrl}${dictationLessonHref(d.slug)}`,
      lastModified: staticLastMod,
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }

  // Published interactive videos
  if (seo.sitemapIncludeVideos) {
    for (const v of videos) {
      if (v.seo_meta?.robotsIndex === false) continue;
      entries.push({
        url: `${baseUrl}/videos/${v.slug}`,
        lastModified: staticLastMod,
        changeFrequency: "weekly",
        priority: 0.75,
      });
    }
  }

  // Published blog posts (prefer real updated_at timestamp when available)
  if (seo.sitemapIncludeBlog) {
    for (const post of posts) {
      if (post.seo_meta?.robotsIndex === false) continue;
      entries.push({
        url: `${baseUrl}/blog/${post.slug}`,
        lastModified: safeDate(post.updated_at || post.published_at, staticLastMod),
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
  }

  const deduped = new Map<string, MetadataRoute.Sitemap[number]>();
  const blocked = (seo.robotsDisallowPaths ?? []).map((path: string) => path.trim())
    .filter((path: string) => path.startsWith("/") && path !== "/" && !/[*$]/.test(path));
  for (const entry of entries) {
    const { pathname, search } = new URL(entry.url);
    if (isNoindexRoutePath(pathname) || pathname.startsWith("/demo/") ||
        blocked.some((path: string) => (pathname + search).startsWith(path))) continue;
    const feature = publicFeatureForPath(pathname);
    if (feature && !features[feature]) continue;
    if (!deduped.has(entry.url)) {
      deduped.set(entry.url, entry);
    }
  }
  return Array.from(deduped.values());
}

// Only successful, complete snapshots enter Next's data cache. Failed refreshes
// retain the previous result; on a cold miss propagate an error instead of a partial XML.
const cachedSitemap = unstable_cache(buildSitemap, ["sitemap-v5", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"], {
  revalidate: 900,
});

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getAppBaseUrl();
  return isSupabaseConfigured() ? cachedSitemap(baseUrl) : buildSitemap(baseUrl);
}
