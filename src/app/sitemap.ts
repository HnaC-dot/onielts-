import type { MetadataRoute } from "next";
import {
  getBlogPosts,
  getConversationTopics,
  getCourses,
  getDictationLessons,
  getIeltsTestSummaries,
  getLearnVideos,
  getPronunciationSounds,
  getWritingExercises,
} from "@/lib/db";
import {
  getSiteSeoSettings,
  listPublicStaticPages,
} from "@/lib/site-content";
import { getAppBaseUrl } from "@/lib/seo";
import { getPublishedPublicFeatures } from "@/lib/cms-appearance";
import { dictationLessonHref, LISTENING_HUB, LISTENING_TESTS_HUB, publicFeatureForPath, READING_TESTS_HUB } from "@/lib/public-navigation";
import { GENERAL_AI_TOOLS } from "@/lib/ai-tools-config";

export const dynamic = "force-dynamic";

const STATIC_FALLBACK_DATE = new Date("2026-12-07T00:00:00.000Z");

function safeDate(raw?: string | null, fallback = STATIC_FALLBACK_DATE): Date {
  if (!raw) return fallback;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getAppBaseUrl();
  const staticLastMod = STATIC_FALLBACK_DATE;
  const features = await getPublishedPublicFeatures();
  const [
    seo,
    tests,
    courses,
    sounds,
    dictations,
    videos,
    posts,
    conversations,
    writingExercises,
    staticPages,
  ] = await Promise.all([
    getSiteSeoSettings(),
    getIeltsTestSummaries(false).catch(() => []),
    features.courses ? getCourses(false).catch(() => []) : [],
    getPronunciationSounds(false).catch(() => []),
    getDictationLessons(false).catch(() => []),
    getLearnVideos(false).catch(() => []),
    getBlogPosts(false).catch(() => []),
    features.conversations ? getConversationTopics(false).catch(() => []) : [],
    getWritingExercises(false).catch(() => []),
    listPublicStaticPages().catch(() => []),
  ]);

  const staticPageMap = new Map(staticPages.map((p) => [`/${p.slug}`, p]));

  // Public indexable core pages ONLY (personal pages /profile, /progress, /referral, /flashcards, /auth, /admin excluded)
  const coreRoutes = [
    "",
    "/tests",
    READING_TESTS_HUB,
    LISTENING_TESTS_HUB,
    "/daily-exam",
    "/leaderboard",
    "/band-calculator",
    "/writing",
    "/writing/generator",
    "/writing/exercises",
    "/speaking",
    "/speaking/generator",
    "/conversations",
    "/tools",
    "/tools/text-to-speech",
    "/courses",
    "/pronunciation",
    LISTENING_HUB,
    "/blog",
    "/mentor",
    "/pricing",
    "/contact",
    "/feature-requests",
    "/sitemap-html",
  ];

  const entries: MetadataRoute.Sitemap = coreRoutes.map((path) => ({
    url: `${baseUrl}${path}`,
    lastModified: staticLastMod,
    changeFrequency: path === "" || path === "/daily-exam" ? "daily" : "weekly",
    priority: path === "" ? 1.0 : 0.8,
  }));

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
    }
  }

  // Published courses & their individual lessons
  if (seo.sitemapIncludeCourses) {
    for (const c of courses) {
      if (c.seo_meta?.robotsIndex === false) continue;
      entries.push({
        url: `${baseUrl}/courses/${c.slug}`,
        lastModified: staticLastMod,
        changeFrequency: "weekly",
        priority: 0.8,
      });
      for (const lesson of c.lessons ?? []) {
        if (!lesson.id) continue;
        entries.push({
          url: `${baseUrl}/courses/${c.slug}?lesson=${encodeURIComponent(lesson.id)}`,
          lastModified: staticLastMod,
          changeFrequency: "monthly",
          priority: 0.7,
        });
      }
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
    if (d.seo_meta?.robotsIndex === false || !d.sentences.length) continue;
    entries.push({
      url: `${baseUrl}${dictationLessonHref(d.slug)}`,
      lastModified: staticLastMod,
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }

  // Published AI Conversation topics & Writing Improvement exercises
  for (const conv of conversations) {
    entries.push({
      url: `${baseUrl}/conversations?topic=${encodeURIComponent(conv.slug)}`,
      lastModified: staticLastMod,
      changeFrequency: "monthly",
      priority: 0.65,
    });
  }
  for (const ex of writingExercises) {
    entries.push({
      url: `${baseUrl}/writing/exercises?slug=${encodeURIComponent(ex.slug)}`,
      lastModified: staticLastMod,
      changeFrequency: "monthly",
      priority: 0.65,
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
  for (const entry of entries) {
    const feature = publicFeatureForPath(new URL(entry.url).pathname);
    if (feature && !features[feature]) continue;
    if (!deduped.has(entry.url)) {
      deduped.set(entry.url, entry);
    }
  }
  return Array.from(deduped.values());
}
