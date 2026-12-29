import "server-only";
import { logError } from "./logger";
import { cache } from "react";
import { revalidateTag, unstable_cache } from "next/cache";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
  isSupabaseConfigured,
} from "./supabase/server";
import {
  writingTask2GuideSchema,
  type CachedWritingTask2GuideRecord,
  type WritingTask2Guide,
} from "./writing-task2-guide";
import { readStore, updateStore } from "./store";
import { invalidateServerCache, withServerTtlCache } from "./server-ttl-cache";
import {
  DEFAULT_BAND_CONVERSIONS,
  DEFAULT_FEATURE_REQUESTS,
  DEFAULT_PRICING_PLANS,
  DEFAULT_PROMO_BANNER,
  DEFAULT_PROMO_CODES,
  DEFAULT_TESTIMONIALS,
} from "./seed-data";
import { FULL_SEED_TESTS } from "./seed-tests";
import {
  filterOutDeletedSeedTests,
  getDeletedSeedTestSlugs,
  readDeletedSeedTestSlugsStrict,
} from "./seed-test-tombstones";
import { sortIeltsTestsForCatalog } from "./test-ordering";
import {
  computeExtendedPremiumExpiry,
  generateSafeOrderCode,
} from "./payments/payos";
import { DEFAULT_REFERRAL_CONFIG } from "./system-cms-shared";
import { computeNextSm2 } from "./srs";
import { isBlogPostPubliclyVisible } from "./blog-shared";
import { computeNextStreak } from "./progress-shared";
import { getVietnamDateString } from "./utils";
import type { GradedTestResult } from "./test-grader";
import {
  mapConversationRow,
  mapCourseRow,
  mapDictationRow,
  mapPronunciationRow,
  mapVideoRow,
  mapWritingExerciseRow,
} from "./learning-mappers";
import type {
  AiUsageLog,
  BandConversionRow,
  BlogPost,
  ContactMessageItem,
  ConversationTopic,
  CourseItem,
  CourseProgress,
  DailyExamAttempt,
  DictationLesson,
  FeatureRequestItem,
  FlashcardItem,
  FlashcardSet,
  IeltsTest,
  LearnVideo,
  OrderRecord,
  PricingPlan,
  PromoBanner,
  PromoCode,
  PronunciationSound,
  UserReferralItem,
  SeoMeta,
  SpeakingEvaluation,
  SpeakingSubmission,
  TestAttempt,
  TestimonialItem,
  UserProfile,
  WritingEvaluation,
  WritingExercise,
  WritingSubmission,
} from "./types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

/**
 * Returns the best available server Supabase client for public/system data access.
 * Prefers admin client for system catalog seeding and webhook operations,
 * falls back to cookie-scoped server client for RLS-enforced queries.
 */
async function getReadSupabase() {
  const admin = createSupabaseAdminClient();
  if (admin) return admin;
  return createSupabaseServerClient();
}

// =============================================================================
// ONE-TIME CONTENT AUTO-SEED FOR SUPABASE (Runs once per server instance)
// Never seeds fake users or fake leaderboard entries into Postgres!
// =============================================================================
let seedPromise: Promise<void> | null = null;

export async function ensureSupabaseCatalogSeeded(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_AUTO_SEED !== "1") {
    return;
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return;

  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        // Fast parallel probe across all catalog tables (avoids 11 sequential cold-start round-trips
        // and avoids pulling megabytes of full ielts_tests.test_data JSONB on every instance boot).
        const [
          bandRes,
          planRes,
          bannerRes,
          codeRes,
          testsMetaRes,
          deletedSeedSlugs,
        ] = await Promise.all([
          admin.from("band_conversion_tables").select("id", { count: "exact", head: true }),
          admin.from("pricing_plans").select("id", { count: "exact", head: true }),
          admin.from("promo_banners").select("id", { count: "exact", head: true }),
          admin.from("promo_codes").select("id", { count: "exact", head: true }),
          admin.from("ielts_tests").select("id, slug, skill, is_published, question_count:test_data->>questionCount"),
          readDeletedSeedTestSlugsStrict().catch(() => null),
        ]);

        const seedTasks: Promise<unknown>[] = [];

        if (!bandRes.count || bandRes.count === 0) {
          seedTasks.push(
            Promise.resolve(
              admin.from("band_conversion_tables").insert(
                DEFAULT_BAND_CONVERSIONS.map((r) => ({
                  skill: r.skill,
                  min_raw: r.min_raw,
                  max_raw: r.max_raw,
                  band_score: r.band_score,
                }))
              )
            )
          );
        }

        if (!planRes.count || planRes.count === 0) {
          seedTasks.push(
            Promise.resolve(
              admin.from("pricing_plans").upsert(
                DEFAULT_PRICING_PLANS.map((p) => ({
                  slug: p.slug,
                  name_vi: p.name_vi,
                  name_en: p.name_en,
                  duration_months: p.duration_months,
                  price_vnd: p.price_vnd,
                  original_price_vnd: p.original_price_vnd,
                  is_popular: p.is_popular,
                  features_vi: p.features_vi,
                  features_en: p.features_en,
                  is_active: p.is_active,
                  sort_order: p.sort_order,
                })),
                { onConflict: "slug", ignoreDuplicates: true }
              )
            )
          );
        }

        if (!bannerRes.count || bannerRes.count === 0) {
          seedTasks.push(
            Promise.resolve(
              admin.from("promo_banners").upsert(
                [
                  {
                    key: DEFAULT_PROMO_BANNER.key,
                    title_vi: DEFAULT_PROMO_BANNER.title_vi,
                    title_en: DEFAULT_PROMO_BANNER.title_en,
                    badge_vi: DEFAULT_PROMO_BANNER.badge_vi,
                    badge_en: DEFAULT_PROMO_BANNER.badge_en,
                    ends_at: DEFAULT_PROMO_BANNER.ends_at,
                    cta_vi: DEFAULT_PROMO_BANNER.cta_vi,
                    cta_en: DEFAULT_PROMO_BANNER.cta_en,
                    is_active: DEFAULT_PROMO_BANNER.is_active,
                  },
                ],
                { onConflict: "key", ignoreDuplicates: true }
              )
            )
          );
        }

        if (!codeRes.count || codeRes.count === 0) {
          seedTasks.push(
            Promise.resolve(
              admin.from("promo_codes").upsert(
                DEFAULT_PROMO_CODES.map((c) => ({
                  code: c.code,
                  discount_percent: c.discount_percent,
                  max_discount_vnd: c.max_discount_vnd ?? null,
                  max_uses: c.max_uses ?? null,
                  current_uses: 0,
                  expires_at: c.expires_at ?? null,
                  is_active: c.is_active,
                })),
                { onConflict: "code", ignoreDuplicates: true }
              )
            )
          );
        }

        // 4. IELTS Tests — only seed built-in samples on a brand-new empty table (consistent
        // with every other catalog table), and NEVER resurrect sample slugs an admin deleted.
        // Existing seeded Reading/Listening rows with <40 questions are still upgraded in place.
        const existingTests = (testsMetaRes.data ?? []) as Array<{
          id: string;
          slug: string;
          skill: string;
          is_published?: boolean;
          question_count?: string | number | null;
        }>;
        const existingBySlug = new Map(
          existingTests.map((r) => [String(r.slug), r])
        );
        const shouldSeedEmptyCatalog =
          !testsMetaRes.error && existingTests.length === 0 && deletedSeedSlugs !== null;

        const missingTests: Record<string, unknown>[] = [];
        for (const t of FULL_SEED_TESTS) {
          const testDataPayload = {
            questionCount: t.questionCount,
            sections: t.sections,
            writingExam: t.writingExam,
            writingPrompt: t.writingPrompt ?? null,
            speakingExam: t.speakingExam,
            speakingPrompts: t.speakingPrompts ?? null,
          };
          const existing = existingBySlug.get(t.slug);
          if (!existing) {
            if (!shouldSeedEmptyCatalog || !deletedSeedSlugs || deletedSeedSlugs.has(t.slug)) continue;
            missingTests.push({
              slug: t.slug,
              skill: t.skill,
              module: t.module,
              title_vi: t.title_vi,
              title_en: t.title_en,
              description_vi: t.description_vi,
              description_en: t.description_en,
              duration_minutes: t.duration_minutes,
              difficulty: t.difficulty,
              audio_url: t.sections[0]?.audioUrl ?? null,
              test_data: testDataPayload,
              is_published: t.is_published,
              is_daily_eligible: Boolean(t.is_daily_eligible),
            });
          } else if (
            (t.skill === "reading" || t.skill === "listening") &&
            Number(existing.question_count ?? 0) < t.questionCount
          ) {
            seedTasks.push(
              Promise.resolve(
                admin
                  .from("ielts_tests")
                  .update({
                    title_vi: t.title_vi,
                    title_en: t.title_en,
                    description_vi: t.description_vi,
                    description_en: t.description_en,
                    audio_url: t.sections[0]?.audioUrl ?? null,
                    test_data: testDataPayload,
                  })
                  .eq("id", existing.id)
              )
            );
          }
        }
        if (missingTests.length > 0) {
          seedTasks.push(
            Promise.resolve(
              admin
                .from("ielts_tests")
                .upsert(missingTests, { onConflict: "slug", ignoreDuplicates: true })
            )
          );
        }

        // Auto-hide legacy incomplete demo test "custom-reading-demo-04" only if still published
        const legacyDemo = existingBySlug.get("custom-reading-demo-04");
        if (legacyDemo?.is_published) {
          seedTasks.push(
            Promise.resolve(
              admin
                .from("ielts_tests")
                .update({ is_published: false })
                .eq("id", legacyDemo.id)
            )
          );
        }

        // Editorial & learning catalog tables (courses, blog_posts, dictation_lessons,
        // pronunciation_sounds, learn_videos, conversation_topics, writing_exercises) are
        // managed solely by Admin CMS — never auto-reseed sample rows after an admin deletes them.

        if (seedTasks.length > 0) {
          await Promise.all(seedTasks);
        }
      } catch (err) {
        console.error("[ensureSupabaseCatalogSeeded] error:", err);
        seedPromise = null;
      }
    })();
  }
  await seedPromise;
}

// =============================================================================
// ROW MAPPERS
// =============================================================================
// Narrow detail select that omits `test_data->listeningImport` (~190 KB raw duplicate on Listening tests),
// cutting Supabase uncached egress in half for exam pages and dictation grading.
const TEST_DETAIL_SELECT =
  "id, slug, skill, module, title_vi, title_en, description_vi, description_en, duration_minutes, difficulty, is_published, is_daily_eligible, is_premium, seo_meta, created_at, updated_at, sections:test_data->sections, question_count:test_data->>questionCount, listening:test_data->listening, writing_exam:test_data->writingExam, writing_prompt:test_data->writingPrompt, speaking_exam:test_data->speakingExam, speaking_prompts:test_data->speakingPrompts";

function mapTestRow(row: Record<string, unknown>): IeltsTest {
  const td = (row.test_data as Record<string, unknown> | null) ?? {};
  const rawSections = row.sections !== undefined ? row.sections : td.sections;
  const sections = Array.isArray(rawSections) ? (rawSections as IeltsTest["sections"]) : [];
  const counted = sections.reduce((sum, s) => sum + (s.questions?.length ?? 0), 0);
  const rawQuestionCount = row.question_count !== undefined ? row.question_count : td.questionCount;
  return {
    id: String(row.id),
    slug: String(row.slug),
    skill: row.skill as IeltsTest["skill"],
    module: (row.module as IeltsTest["module"]) ?? "academic",
    title_vi: String(row.title_vi ?? ""),
    title_en: String(row.title_en ?? row.title_vi ?? ""),
    description_vi: String(row.description_vi ?? ""),
    description_en: String(row.description_en ?? ""),
    duration_minutes: Number(row.duration_minutes ?? 60),
    difficulty: (row.difficulty as IeltsTest["difficulty"]) ?? "band_6_7",
    questionCount: counted > 0 ? counted : Number(rawQuestionCount ?? 0),
    is_published: Boolean(row.is_published),
    is_daily_eligible: Boolean(row.is_daily_eligible),
    is_premium: Boolean(row.is_premium),
    seo_meta:
      row.seo_meta && typeof row.seo_meta === "object"
        ? (row.seo_meta as SeoMeta)
        : {},
    listening: (row.listening !== undefined ? row.listening : td.listening) as IeltsTest["listening"],
    sections,
    writingExam: ((row.writing_exam !== undefined ? row.writing_exam : td.writingExam) as IeltsTest["writingExam"]) ?? undefined,
    writingPrompt: ((row.writing_prompt !== undefined ? row.writing_prompt : td.writingPrompt) as IeltsTest["writingPrompt"]) ?? undefined,
    speakingExam: ((row.speaking_exam !== undefined ? row.speaking_exam : td.speakingExam) as IeltsTest["speakingExam"]) ?? undefined,
    speakingPrompts: ((row.speaking_prompts !== undefined ? row.speaking_prompts : td.speakingPrompts) as IeltsTest["speakingPrompts"]) ?? undefined,
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

// =============================================================================
// 0. CROSS-INSTANCE DATA CACHE HELPERS (Public read-only catalog & CMS tables)
// =============================================================================
const CATALOG_CACHE_REVALIDATE_SECONDS = 3600;
const CATALOG_MEMORY_TTL_MS = 300_000;

function safeRevalidateTag(tag: string): void {
  try {
    if (typeof revalidateTag === "function") {
      revalidateTag(tag, { expire: 0 });
    }
  } catch {
    // ignore outside Next request context (e.g. unit tests / scripts)
  }
}

function canUseCrossInstanceCatalogCache(): boolean {
  return (
    process.env.NODE_ENV !== "test" &&
    typeof unstable_cache === "function" &&
    isSupabaseConfigured() &&
    Boolean(createSupabaseAdminClient())
  );
}

// =============================================================================
// 1. BAND CONVERSION TABLES
// =============================================================================
async function loadBandConversionTablesCrossInstance(): Promise<BandConversionRow[]> {
  const sb = createSupabaseAdminClient();
  if (!sb) throw new Error("Band conversion tables unavailable");
  const { data, error } = await sb
    .from("band_conversion_tables")
    .select("id, skill, min_raw, max_raw, band_score")
    .order("skill")
    .order("band_score", { ascending: false });
  if (error || !data || data.length === 0) {
    throw new Error(error?.message || "Failed to load band conversion tables");
  }
  return data.map((r) => ({
    id: String(r.id),
    skill: r.skill as BandConversionRow["skill"],
    min_raw: Number(r.min_raw),
    max_raw: Number(r.max_raw),
    band_score: Number(r.band_score),
  }));
}

export async function getBandConversionTables(options?: { skipSeed: boolean; strict?: boolean }): Promise<BandConversionRow[]> {
  if (!isSupabaseConfigured()) {
    return readStore().band_conversion_tables;
  }
  if (!options?.strict) {
    return withServerTtlCache(
      "cms:band_tables",
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              loadBandConversionTablesCrossInstance,
              ["cms-band-tables-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["cms-band-tables"] }
            );
            return await cached();
          } catch {
            // Fall through to direct query / default fallback if Data Cache is unavailable
          }
        }
        if (!options?.skipSeed) await ensureSupabaseCatalogSeeded();
        const sb = await getReadSupabase();
        if (!sb) return DEFAULT_BAND_CONVERSIONS;
        const { data, error } = await sb
          .from("band_conversion_tables")
          .select("id, skill, min_raw, max_raw, band_score")
          .order("skill")
          .order("band_score", { ascending: false });
        if (error) {
          logError("db.band_conversion_tables_read_failed", error, {
            code: error.code ?? null,
          });
        }
        if (error || !data || data.length === 0) return DEFAULT_BAND_CONVERSIONS;
        return data.map((r) => ({
          id: String(r.id),
          skill: r.skill as BandConversionRow["skill"],
          min_raw: Number(r.min_raw),
          max_raw: Number(r.max_raw),
          band_score: Number(r.band_score),
        }));
      },
      CATALOG_MEMORY_TTL_MS
    );
  }
  if (!options?.skipSeed) await ensureSupabaseCatalogSeeded();
  const sb = await getReadSupabase();
  if (!sb) return DEFAULT_BAND_CONVERSIONS;

  const { data, error } = await sb
    .from("band_conversion_tables")
    .select("id, skill, min_raw, max_raw, band_score")
    .order("skill")
    .order("band_score", { ascending: false });

  if (error && options?.strict) throw error;
  if (error || !data || data.length === 0) return DEFAULT_BAND_CONVERSIONS;
  return data.map((r) => ({
    id: String(r.id),
    skill: r.skill as BandConversionRow["skill"],
    min_raw: Number(r.min_raw),
    max_raw: Number(r.max_raw),
    band_score: Number(r.band_score),
  }));
}

export async function adminUpdateBandRow(
  id: string,
  patch: { min_raw: number; max_raw: number; band_score: number }
): Promise<void> {
  await adminUpdateBandRows([{ id, ...patch }]);
}

export async function adminUpdateBandRows(
  rows: Array<{ id: string; min_raw: number; max_raw: number; band_score: number }>
): Promise<void> {
  if (rows.length === 0) return;
  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      for (const patch of rows) {
        const row = store.band_conversion_tables.find((r) => r.id === patch.id);
        if (row) {
          row.min_raw = patch.min_raw;
          row.max_raw = Math.max(patch.min_raw, patch.max_raw);
          row.band_score = patch.band_score;
        }
      }
    });
    return;
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return;
  const now = new Date().toISOString();
  const CHUNK_SIZE = 10;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    await Promise.all(
      chunk.map((patch) =>
        admin
          .from("band_conversion_tables")
          .update({
            min_raw: patch.min_raw,
            max_raw: Math.max(patch.min_raw, patch.max_raw),
            band_score: patch.band_score,
            updated_at: now,
          })
          .eq("id", patch.id)
      )
    );
  }
  invalidateServerCache("cms:band_tables");
  safeRevalidateTag("cms-band-tables");
}

// =============================================================================
// 2. PRICING PLANS, PROMO BANNER, PROMO CODES
// =============================================================================
// Pricing metadata and page share one read per request. Never advertise seed prices on DB failure.
export const getStorefrontPlans = cache(() => readPricingPlans(false, []));

export async function getPricingPlans(includeInactive = false): Promise<PricingPlan[]> {
  return readPricingPlans(includeInactive, DEFAULT_PRICING_PLANS);
}

function mapPricingPlanRow(p: Record<string, unknown>): PricingPlan {
  return {
    id: String(p.id),
    slug: String(p.slug),
    name_vi: String(p.name_vi),
    name_en: String(p.name_en),
    duration_months: Number(p.duration_months),
    price_vnd: Number(p.price_vnd),
    original_price_vnd: Number(p.original_price_vnd),
    is_popular: Boolean(p.is_popular),
    features_vi: Array.isArray(p.features_vi) ? (p.features_vi as string[]) : [],
    features_en: Array.isArray(p.features_en) ? (p.features_en as string[]) : [],
    is_active: Boolean(p.is_active),
    sort_order: Number(p.sort_order ?? 0),
  };
}

async function loadActivePricingPlansCrossInstance(): Promise<PricingPlan[]> {
  const sb = createSupabaseAdminClient();
  if (!sb) throw new Error("Pricing plans unavailable");
  const { data, error } = await sb
    .from("pricing_plans")
    .select("*")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });
  if (error || !data || data.length === 0) {
    throw new Error(error?.message || "Failed to load active pricing plans");
  }
  return data.map((p) => mapPricingPlanRow(p as Record<string, unknown>));
}

async function readPricingPlans(includeInactive: boolean, fallback: PricingPlan[]): Promise<PricingPlan[]> {
  if (!isSupabaseConfigured()) {
    const list = readStore().pricing_plans;
    return (includeInactive ? list : list.filter((p) => p.is_active)).sort(
      (a, b) => a.sort_order - b.sort_order
    );
  }
  if (!includeInactive) {
    try {
      return await withServerTtlCache(
        "cms:pricing:plans:active",
        async () => {
          if (canUseCrossInstanceCatalogCache()) {
            const cached = unstable_cache(
              loadActivePricingPlansCrossInstance,
              ["cms-pricing-plans-active-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["cms-pricing"] }
            );
            return await cached();
          }
          await ensureSupabaseCatalogSeeded();
          const sb = await getReadSupabase();
          if (!sb) throw new Error("Pricing plans unavailable");
          const { data, error } = await sb
            .from("pricing_plans")
            .select("*")
            .eq("is_active", true)
            .order("sort_order", { ascending: true });
          if (error || !data || data.length === 0) {
            throw new Error(error?.message || "Failed to load active pricing plans");
          }
          return data.map((p) => mapPricingPlanRow(p as Record<string, unknown>));
        },
        CATALOG_MEMORY_TTL_MS
      );
    } catch (err) {
      logError("db.pricing_plans_active_fallback", err);
      return fallback;
    }
  }
  await ensureSupabaseCatalogSeeded();
  const sb = await getReadSupabase();
  if (!sb) return fallback;

  const { data, error } = await sb
    .from("pricing_plans")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) {
    logError("db.pricing_plans_read_failed", error, { code: error.code ?? null });
  }
  if (error || !data || data.length === 0) return fallback;

  return data.map((p) => mapPricingPlanRow(p as Record<string, unknown>));
}

export async function adminUpdatePricingPlan(
  id: string,
  patch: { price_vnd: number; original_price_vnd: number; is_popular: boolean; is_active: boolean }
): Promise<void> {
  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      const plan = store.pricing_plans.find((p) => p.id === id);
      if (plan) {
        plan.price_vnd = patch.price_vnd;
        plan.original_price_vnd = Math.max(patch.price_vnd, patch.original_price_vnd);
        plan.is_popular = patch.is_popular;
        plan.is_active = patch.is_active;
      }
    });
    return;
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return;
  await admin
    .from("pricing_plans")
    .update({
      price_vnd: patch.price_vnd,
      original_price_vnd: Math.max(patch.price_vnd, patch.original_price_vnd),
      is_popular: patch.is_popular,
      is_active: patch.is_active,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  invalidateServerCache("cms:pricing:");
  safeRevalidateTag("cms-pricing");
}

function mapPromoBannerRow(data: Record<string, unknown>): PromoBanner {
  return {
    id: String(data.id),
    key: String(data.key),
    title_vi: String(data.title_vi),
    title_en: String(data.title_en),
    badge_vi: String(data.badge_vi),
    badge_en: String(data.badge_en),
    ends_at: String(data.ends_at),
    cta_vi: String(data.cta_vi),
    cta_en: String(data.cta_en),
    is_active: Boolean(data.is_active),
  };
}

async function loadPromoBannerCrossInstance(): Promise<PromoBanner> {
  const sb = createSupabaseAdminClient();
  if (!sb) throw new Error("Promo banner unavailable");
  const { data, error } = await sb
    .from("promo_banners")
    .select("*")
    .eq("key", "main_pricing_promo")
    .maybeSingle();
  if (error) throw new Error(error.message || "Failed to load promo banner");
  if (!data) return DEFAULT_PROMO_BANNER;
  return mapPromoBannerRow(data as Record<string, unknown>);
}

export async function getPromoBanner(): Promise<PromoBanner> {
  if (!isSupabaseConfigured()) {
    return readStore().promo_banner;
  }
  try {
    return await withServerTtlCache(
      "cms:pricing:banner",
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          const cached = unstable_cache(
            loadPromoBannerCrossInstance,
            ["cms-pricing-banner-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
            { revalidate: 600, tags: ["cms-pricing"] }
          );
          return await cached();
        }
        await ensureSupabaseCatalogSeeded();
        const sb = await getReadSupabase();
        if (!sb) return DEFAULT_PROMO_BANNER;
        const { data, error } = await sb
          .from("promo_banners")
          .select("*")
          .eq("key", "main_pricing_promo")
          .maybeSingle();
        if (error) throw new Error(error.message || "Failed to load promo banner");
        if (!data) return DEFAULT_PROMO_BANNER;
        return mapPromoBannerRow(data as Record<string, unknown>);
      },
      CATALOG_MEMORY_TTL_MS
    );
  } catch {
    return DEFAULT_PROMO_BANNER;
  }
}

export async function adminUpdatePromoBanner(patch: {
  title_vi: string;
  title_en: string;
  ends_at: string;
  is_active: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      store.promo_banner.title_vi = patch.title_vi;
      store.promo_banner.title_en = patch.title_en;
      store.promo_banner.ends_at = patch.ends_at;
      store.promo_banner.is_active = patch.is_active;
    });
    return;
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return;
  await admin
    .from("promo_banners")
    .update({
      title_vi: patch.title_vi,
      title_en: patch.title_en,
      ends_at: patch.ends_at,
      is_active: patch.is_active,
      updated_at: new Date().toISOString(),
    })
    .eq("key", "main_pricing_promo");
  invalidateServerCache("cms:pricing:");
  safeRevalidateTag("cms-pricing");
}

export async function getPromoCodes(): Promise<PromoCode[]> {
  if (!isSupabaseConfigured()) {
    return readStore().promo_codes;
  }
  await ensureSupabaseCatalogSeeded();
  const sb = await getReadSupabase();
  if (!sb) return DEFAULT_PROMO_CODES;

  const { data } = await sb
    .from("promo_codes")
    .select("*")
    .order("created_at", { ascending: false });
  if (!data) return [];
  return data.map((c) => ({
    id: String(c.id),
    code: String(c.code),
    discount_percent: Number(c.discount_percent),
    max_discount_vnd: c.max_discount_vnd != null ? Number(c.max_discount_vnd) : null,
    max_uses: c.max_uses != null ? Number(c.max_uses) : null,
    current_uses: Number(c.current_uses ?? 0),
    expires_at: c.expires_at ? String(c.expires_at) : null,
    is_active: Boolean(c.is_active),
  }));
}

export async function findActivePromoCode(code: string): Promise<PromoCode | null> {
  const upper = code.trim().toUpperCase();
  if (!isSupabaseConfigured()) {
    return (
      readStore().promo_codes.find((c) => c.code.toUpperCase() === upper && c.is_active) ?? null
    );
  }
  await ensureSupabaseCatalogSeeded();
  const sb = await getReadSupabase();
  if (!sb) return null;

  const { data } = await sb
    .from("promo_codes")
    .select("*")
    .eq("code", upper)
    .eq("is_active", true)
    .maybeSingle();

  if (!data) return null;
  return {
    id: String(data.id),
    code: String(data.code),
    discount_percent: Number(data.discount_percent),
    max_discount_vnd: data.max_discount_vnd != null ? Number(data.max_discount_vnd) : null,
    max_uses: data.max_uses != null ? Number(data.max_uses) : null,
    current_uses: Number(data.current_uses ?? 0),
    expires_at: data.expires_at ? String(data.expires_at) : null,
    is_active: Boolean(data.is_active),
  };
}

export async function adminCreatePromoCode(input: {
  code: string;
  discount_percent: number;
  max_discount_vnd?: number | null;
}): Promise<void> {
  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      store.promo_codes.unshift({
        id: `code-${Date.now()}`,
        code: input.code.toUpperCase(),
        discount_percent: input.discount_percent,
        max_discount_vnd: input.max_discount_vnd ?? null,
        max_uses: 500,
        current_uses: 0,
        expires_at: "2027-12-31T16:59:59.000Z",
        is_active: true,
      });
    });
    return;
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return;
  await admin.from("promo_codes").insert({
    code: input.code.toUpperCase(),
    discount_percent: input.discount_percent,
    max_discount_vnd: input.max_discount_vnd ?? null,
    max_uses: 500,
    current_uses: 0,
    expires_at: "2027-12-31T16:59:59.000Z",
    is_active: true,
  });
}

export async function adminTogglePromoCode(id: string, is_active: boolean): Promise<void> {
  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      const c = store.promo_codes.find((item) => item.id === id);
      if (c) c.is_active = is_active;
    });
    return;
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return;
  await admin.from("promo_codes").update({ is_active }).eq("id", id);
}

// =============================================================================
// 3. IELTS TESTS & TEST ATTEMPTS
// =============================================================================
const HIDDEN_LEGACY_DEMO_SLUGS = new Set(["custom-reading-demo-04"]);

export function isHiddenIncompleteDemoTest(test: Pick<IeltsTest, "slug" | "skill" | "sections" | "questionCount">): boolean {
  if (!HIDDEN_LEGACY_DEMO_SLUGS.has(test.slug)) return false;
  if (test.skill === "reading" || test.skill === "listening") {
    const actualQ =
      test.sections.length > 0
        ? test.sections.reduce((s, sec) => s + sec.questions.length, 0)
        : test.questionCount;
    return actualQ < 40;
  }
  return false;
}

export function mapTestSummaryRow(row: Record<string, unknown>): IeltsTest {
  const rawSeo = row.seo_meta;
  return {
    writingSource: (row.writing_source as IeltsTest["writingSource"]) ?? undefined,
    speakingSource: (row.speaking_source as IeltsTest["speakingSource"]) ?? undefined,
    listening: row.listening as IeltsTest["listening"],
    id: String(row.id),
    slug: String(row.slug),
    skill: row.skill as IeltsTest["skill"],
    module: (row.module as IeltsTest["module"]) ?? "academic",
    title_vi: String(row.title_vi ?? ""),
    title_en: String(row.title_en ?? row.title_vi ?? ""),
    description_vi: String(row.description_vi ?? ""),
    description_en: String(row.description_en ?? ""),
    duration_minutes: Number(row.duration_minutes ?? 60),
    difficulty: (row.difficulty as IeltsTest["difficulty"]) ?? "band_6_7",
    questionCount: Number(row.question_count ?? 0),
    is_published: Boolean(row.is_published),
    is_daily_eligible: Boolean(row.is_daily_eligible),
    is_premium: Boolean(row.is_premium),
    seo_meta:
      rawSeo && typeof rawSeo === "object"
        ? (rawSeo as SeoMeta)
        : {},
    sections: [],
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

/** Built-in sample tests used as a code fallback, minus samples an admin deleted. */
async function getSeedFallbackTests(): Promise<IeltsTest[]> {
  const deleted = await getDeletedSeedTestSlugs().catch(() => new Set<string>());
  return filterOutDeletedSeedTests(FULL_SEED_TESTS, deleted);
}

async function findSeedFallbackTestBySlug(slug: string): Promise<IeltsTest | null> {
  const list = await getSeedFallbackTests();
  return list.find((t) => t.slug === slug) ?? null;
}

const getIeltsTestSummariesCached = cache(
  async (includeUnpublished: boolean): Promise<IeltsTest[]> => {
    if (!isSupabaseConfigured()) {
      const list = readStore().ielts_tests;
      return sortIeltsTestsForCatalog(
        includeUnpublished
          ? list
          : list.filter((t) => t.is_published && !isHiddenIncompleteDemoTest(t))
      );
    }
    await ensureSupabaseCatalogSeeded();
    const sb = await getReadSupabase();
    if (!sb) return sortIeltsTestsForCatalog(await getSeedFallbackTests());

    const allRows: Record<string, unknown>[] = [];
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      let query = sb
        .from("ielts_tests")
        .select(
          "id, slug, skill, module, title_vi, title_en, description_vi, description_en, duration_minutes, difficulty, is_published, is_daily_eligible, is_premium, seo_meta, created_at, updated_at, question_count:test_data->>questionCount, listening:test_data->listening, writing_source:test_data->writingExam->>source, speaking_source:test_data->speakingExam->>source"
        )
        .order("created_at", { ascending: true })
        .range(from, from + pageSize - 1);
      if (!includeUnpublished) {
        query = query.eq("is_published", true);
      }
      const { data, error } = await query;
      if (error || !data) {
        if (allRows.length === 0) {
          return sortIeltsTestsForCatalog(await getSeedFallbackTests());
        }
        break;
      }
      allRows.push(...(data as Record<string, unknown>[]));
      if (data.length < pageSize) break;
    }
    const mapped = allRows.map((row) => mapTestSummaryRow(row));
    // Catalog order: Cambridge 21 → 10 (Test 1 → 4) first, other tests keep created_at order.
    return sortIeltsTestsForCatalog(
      includeUnpublished
        ? mapped
        : mapped.filter((t) => !isHiddenIncompleteDemoTest(t))
    );
  }
);

async function loadPublishedIeltsTestSummariesCrossInstance(): Promise<IeltsTest[]> {
  const sb = createSupabaseAdminClient();
  if (!sb) return sortIeltsTestsForCatalog(await getSeedFallbackTests());
  const allRows: Record<string, unknown>[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await sb
      .from("ielts_tests")
      .select(
        "id, slug, skill, module, title_vi, title_en, description_vi, description_en, duration_minutes, difficulty, is_published, is_daily_eligible, is_premium, seo_meta, created_at, updated_at, question_count:test_data->>questionCount, listening:test_data->listening, writing_source:test_data->writingExam->>source, speaking_source:test_data->speakingExam->>source"
      )
      .eq("is_published", true)
      .order("created_at", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error || !data) {
      if (allRows.length === 0) {
        throw new Error(error?.message || "Failed to load published test summaries");
      }
      break;
    }
    allRows.push(...(data as Record<string, unknown>[]));
    if (data.length < pageSize) break;
  }
  const mapped = allRows.map((row) => mapTestSummaryRow(row));
  return sortIeltsTestsForCatalog(mapped.filter((t) => !isHiddenIncompleteDemoTest(t)));
}

/**
 * Lightweight catalog listing for Homepage, /tests, /sitemap.xml, and /api/search.
 * Reads metadata + `test_data->>questionCount` WITHOUT pulling megabytes of passages/questions JSONB.
 * Ordered for display: Cambridge books descending (21 → 10), then all other tests by created_at.
 */
export async function getIeltsTestSummaries(
  includeUnpublished = false
): Promise<IeltsTest[]> {
  if (!includeUnpublished && isSupabaseConfigured()) {
    return withServerTtlCache(
      "catalog:tests:published",
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              loadPublishedIeltsTestSummariesCrossInstance,
              ["catalog-tests-published-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-tests"] }
            );
            return await cached();
          } catch {
            // Fall through to direct query / seed fallback if Next Data Cache is unavailable
          }
        }
        return getIeltsTestSummariesCached(false);
      },
      300_000
    );
  }
  return getIeltsTestSummariesCached(Boolean(includeUnpublished));
}

// Only called with the FK from an owner-filtered attempt.
export async function getAttemptTestById(testId?: string): Promise<IeltsTest | null> {
  if (!isValidUuid(testId)) return null;
  const db = createSupabaseAdminClient();
  if (!db) return null;
  const { data, error } = await db.from("ielts_tests")
    .select("id, slug, skill, module, title_vi, title_en, test_data")
    .eq("id", testId).maybeSingle();
  if (error) throw error;
  return data ? mapTestRow(data) : null;
}

const getIeltsTestsCached = cache(
  async (includeUnpublished: boolean): Promise<IeltsTest[]> => {
    if (!isSupabaseConfigured()) {
      const list = readStore().ielts_tests;
      return sortIeltsTestsForCatalog(
        includeUnpublished
          ? list
          : list.filter((t) => t.is_published && !isHiddenIncompleteDemoTest(t))
      );
    }
    await ensureSupabaseCatalogSeeded();
    const sb = await getReadSupabase();
    if (!sb) return sortIeltsTestsForCatalog(await getSeedFallbackTests());

    let query = sb
      .from("ielts_tests")
      .select("*")
      .order("created_at", { ascending: true });
    if (!includeUnpublished) {
      query = query.eq("is_published", true);
    }
    const { data, error } = await query;
    if (error || !data) {
      return sortIeltsTestsForCatalog(await getSeedFallbackTests());
    }
    const mapped = data.map((row) => mapTestRow(row as Record<string, unknown>));
    return sortIeltsTestsForCatalog(
      includeUnpublished
        ? mapped
        : mapped.filter((t) => !isHiddenIncompleteDemoTest(t))
    );
  }
);

export async function getIeltsTests(includeUnpublished = false): Promise<IeltsTest[]> {
  return getIeltsTestsCached(Boolean(includeUnpublished));
}

const loadPublishedWritingExamsRaw = async (): Promise<IeltsTest[]> => {
  const sb = await getReadSupabase();
  if (!sb) return [];
  const { data, error } = await sb.from("ielts_tests")
    .select("*")
    .eq("skill", "writing")
    .eq("is_published", true)
    .order("title_en")
    .order("slug");
  if (error) throw error;
  return (data ?? []).map((row) => mapTestRow(row)).filter((test) => test.writingExam);
};

async function loadPublishedWritingExamsCrossInstance(): Promise<IeltsTest[]> {
  const sb = createSupabaseAdminClient();
  if (!sb) return [];
  const { data, error } = await sb.from("ielts_tests")
    .select("*")
    .eq("skill", "writing")
    .eq("is_published", true)
    .order("title_en")
    .order("slug");
  if (error) throw error;
  return (data ?? []).map((row) => mapTestRow(row)).filter((test) => test.writingExam);
}

export const getPublishedWritingExams = cache(async (): Promise<IeltsTest[]> => {
  if (!isSupabaseConfigured()) {
    return readStore().ielts_tests.filter((test) => test.skill === "writing" && test.is_published && test.writingExam);
  }
  return withServerTtlCache(
    "catalog:tests:writing",
    async () => {
      if (canUseCrossInstanceCatalogCache()) {
        try {
          const cached = unstable_cache(
            loadPublishedWritingExamsCrossInstance,
            ["catalog-writing-exams-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
            { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-tests"] }
          );
          return await cached();
        } catch {
          // Fall through outside Next cache context
        }
      }
      return loadPublishedWritingExamsRaw();
    },
    300_000
  );
});

const loadPublishedSpeakingExamsRaw = async (): Promise<IeltsTest[]> => {
  const sb = await getReadSupabase();
  if (!sb) return [];
  const { data, error } = await sb.from("ielts_tests")
    .select("*")
    .eq("skill", "speaking")
    .eq("is_published", true)
    .not("test_data->speakingExam", "is", null)
    .order("title_en")
    .order("slug");
  if (error) throw error;
  return (data ?? []).map((row) => mapTestRow(row));
};

async function loadPublishedSpeakingExamsCrossInstance(): Promise<IeltsTest[]> {
  const sb = createSupabaseAdminClient();
  if (!sb) return [];
  const { data, error } = await sb.from("ielts_tests")
    .select("*")
    .eq("skill", "speaking")
    .eq("is_published", true)
    .not("test_data->speakingExam", "is", null)
    .order("title_en")
    .order("slug");
  if (error) throw error;
  return (data ?? []).map((row) => mapTestRow(row));
}

export const getPublishedSpeakingExams = cache(async (): Promise<IeltsTest[]> => {
  if (!isSupabaseConfigured()) {
    return readStore().ielts_tests.filter((test) => test.skill === "speaking" && test.is_published && test.speakingExam);
  }
  return withServerTtlCache(
    "catalog:tests:speaking",
    async () => {
      if (canUseCrossInstanceCatalogCache()) {
        try {
          const cached = unstable_cache(
            loadPublishedSpeakingExamsCrossInstance,
            ["catalog-speaking-exams-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
            { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-tests"] }
          );
          return await cached();
        } catch {
          // Fall through outside Next cache context
        }
      }
      return loadPublishedSpeakingExamsRaw();
    },
    300_000
  );
});

const getIeltsTestBySlugCached = cache(
  async (slug: string, includeUnpublished: boolean): Promise<IeltsTest | null> => {
    if (!isSupabaseConfigured()) {
      const found = readStore().ielts_tests.find((t) => t.slug === slug) ?? null;
      if (!found) return null;
      if (!includeUnpublished && (!found.is_published || isHiddenIncompleteDemoTest(found))) {
        return null;
      }
      return found;
    }
    await ensureSupabaseCatalogSeeded();
    const sb = await getReadSupabase();
    if (!sb) return findSeedFallbackTestBySlug(slug);

    const { data, error } = await sb
      .from("ielts_tests")
      .select(TEST_DETAIL_SELECT)
      .eq("slug", slug)
      .maybeSingle();

    if (error) {
      return findSeedFallbackTestBySlug(slug);
    }
    if (!data) {
      // Deleted or hidden sample tests must 404 instead of being served from code fallback.
      return null;
    }
    const mapped = mapTestRow(data as Record<string, unknown>);
    if (!includeUnpublished && (!mapped.is_published || isHiddenIncompleteDemoTest(mapped))) {
      return null;
    }
    return mapped;
  }
);

async function loadPublishedIeltsTestBySlugCrossInstance(
  slug: string
): Promise<IeltsTest | null> {
  const sb = createSupabaseAdminClient();
  if (!sb) return findSeedFallbackTestBySlug(slug);
  const { data, error } = await sb
    .from("ielts_tests")
    .select(TEST_DETAIL_SELECT)
    .eq("slug", slug)
    .eq("is_published", true)
    .maybeSingle();
  if (error) {
    throw new Error(error.message || "Failed to load published test by slug");
  }
  if (!data) return null;
  const mapped = mapTestRow(data as Record<string, unknown>);
  if (!mapped.is_published || isHiddenIncompleteDemoTest(mapped)) {
    return null;
  }
  return mapped;
}

export async function getIeltsTestBySlug(
  slug: string,
  includeUnpublished = false
): Promise<IeltsTest | null> {
  if (!includeUnpublished && isSupabaseConfigured()) {
    return withServerTtlCache(
      `catalog:tests:slug:${slug}`,
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              () => loadPublishedIeltsTestBySlugCrossInstance(slug),
              ["catalog-test-slug-v1", slug, process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-tests", `test:${slug}`] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context or if entry exceeds cache limit
          }
        }
        return getIeltsTestBySlugCached(slug, false);
      },
      CATALOG_MEMORY_TTL_MS
    );
  }
  return getIeltsTestBySlugCached(slug, Boolean(includeUnpublished));
}

export async function adminToggleTestPublish(id: string, is_published: boolean): Promise<void> {
  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      const t = store.ielts_tests.find((item) => item.id === id);
      if (t) t.is_published = is_published;
    });
    return;
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return;
  await admin.from("ielts_tests").update({ is_published }).eq("id", id);
  invalidateServerCache("catalog:tests");
  safeRevalidateTag("catalog-tests");
}

export async function adminCreateTest(
  parsedTest: Partial<IeltsTest>,
  createdBy?: string
): Promise<{ is_published: boolean; questionCount: number }> {
  const sections = parsedTest.sections ?? [];
  const qCount =
    sections.flatMap((s) => s.questions).length || parsedTest.questionCount || 1;
  const isObjective =
    parsedTest.skill === "reading" || parsedTest.skill === "listening";
  // Never auto-publish Reading/Listening tests with fewer than 40 questions
  const shouldPublish = isObjective ? qCount >= 40 && parsedTest.is_published !== false : parsedTest.is_published !== false;

  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      store.ielts_tests.unshift({
        id: `test-custom-${Date.now()}`,
        slug: parsedTest.slug!,
        skill: parsedTest.skill!,
        module: parsedTest.module ?? "academic",
        title_vi: parsedTest.title_vi!,
        title_en: parsedTest.title_en ?? parsedTest.title_vi!,
        description_vi: parsedTest.description_vi ?? "Đề luyện tập tạo từ bảng quản trị.",
        description_en: parsedTest.description_en ?? "Custom practice test created in admin.",
        duration_minutes: parsedTest.duration_minutes ?? 60,
        difficulty: parsedTest.difficulty ?? "band_6_7",
        questionCount: qCount,
        is_published: shouldPublish,
        is_daily_eligible: Boolean(parsedTest.is_daily_eligible),
        sections,
        created_at: new Date().toISOString(),
      });
    });
    return { is_published: shouldPublish, questionCount: qCount };
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return { is_published: shouldPublish, questionCount: qCount };
  await admin.from("ielts_tests").insert({
    slug: parsedTest.slug!,
    skill: parsedTest.skill!,
    module: parsedTest.module ?? "academic",
    title_vi: parsedTest.title_vi!,
    title_en: parsedTest.title_en ?? parsedTest.title_vi!,
    description_vi: parsedTest.description_vi ?? "Đề luyện tập tạo từ bảng quản trị.",
    description_en: parsedTest.description_en ?? "Custom practice test created in admin.",
    duration_minutes: parsedTest.duration_minutes ?? 60,
    difficulty: parsedTest.difficulty ?? "band_6_7",
    audio_url: sections[0]?.audioUrl ?? null,
    test_data: {
      questionCount: qCount,
      sections,
      writingExam: parsedTest.writingExam,
      writingPrompt: parsedTest.writingPrompt ?? null,
      speakingExam: parsedTest.speakingExam,
      speakingPrompts: parsedTest.speakingPrompts ?? null,
    },
    is_published: shouldPublish,
    is_daily_eligible: Boolean(parsedTest.is_daily_eligible),
    created_by: isValidUuid(createdBy) ? createdBy : null,
  });
  invalidateServerCache("catalog:tests");
  safeRevalidateTag("catalog-tests");
  return { is_published: shouldPublish, questionCount: qCount };
}

export async function saveTestAttempt(input: {
  userId: string | null;
  test: IeltsTest;
  answers: Record<string, string>;
  submissionId?: string;
  result: GradedTestResult;
  durationSeconds: number;
  vnToday: string;
}): Promise<TestAttempt | null> {
  if (!isSupabaseConfigured()) {
    const uid = input.userId ?? "demo-free-001";
    const nowIso = new Date().toISOString();
    return updateStore((draft) => {
      const previous = input.submissionId
        ? draft.test_attempts.find((attempt) => attempt.user_id === uid && attempt.submission_id === input.submissionId)
        : undefined;
      if (previous) {
        if (previous.test_id !== input.test.id) throw new Error("Submission identifier is already in use");
        return previous;
      }
      const record: TestAttempt = {
        id: `att-${crypto.randomUUID()}`,
        submission_id: input.submissionId,
        submission_result: input.result,
        user_id: uid,
        test_id: input.test.id,
        test_slug: input.test.slug,
        test_title: input.test.title_vi,
        skill: input.test.skill,
        answers: input.answers,
        raw_score: input.result.rawScore,
        max_score: input.result.maxScore,
        band_score:
          input.result.maxScore >= 40 &&
          typeof input.result.bandScore === "number" &&
          Number.isFinite(input.result.bandScore)
            ? input.result.bandScore
            : null,
        breakdown_by_type: input.result.breakdownByType,
        duration_seconds: input.durationSeconds,
        section_durations: input.result.sectionDurations,
        completed_at: nowIso,
      };
      draft.test_attempts.unshift(record);
      if (Array.isArray(input.result.details) && input.result.details.length > 0) {
        if (!Array.isArray(draft.test_attempt_answers)) {
          draft.test_attempt_answers = [];
        }
        for (const d of input.result.details) {
          draft.test_attempt_answers.push({
            id: `ans-${record.id}-${d.number}`,
            attempt_id: record.id,
            user_id: uid,
            test_id: input.test.id,
            skill: input.test.skill,
            question_id: d.questionId,
            question_number: d.number,
            question_type: d.type,
            user_answer: d.userAnswer,
            is_correct: d.isCorrect,
            created_at: nowIso,
          });
        }
      }
      const profile = draft.profiles.find((p) => p.id === uid);
      if (profile) {
        const next = computeNextStreak(
          profile.last_active_date,
          profile.streak_count,
          input.vnToday
        );
        if (next.changed) {
          profile.streak_count = next.streakCount;
          profile.last_active_date = input.vnToday;
        }
      }
      return record;
    });
  }

  if (!isValidUuid(input.userId)) return null;
  await ensureSupabaseCatalogSeeded();
  const sb = createSupabaseAdminClient();
  if (!sb) throw new Error("Exam persistence is unavailable");

  let testUuid = isValidUuid(input.test.id) ? input.test.id : null;
  if (!testUuid) {
    const { data: testRow } = await sb
      .from("ielts_tests")
      .select("id")
      .eq("slug", input.test.slug)
      .maybeSingle();
    testUuid = testRow?.id ? String(testRow.id) : null;
  }
  if (!testUuid) return null;

  const { data: response, error } = await sb.rpc("save_objective_exam_submission", {
    p_user_id: input.userId,
    p_test_id: testUuid,
    p_submission_id: input.submissionId ?? null,
    p_result: input.result,
    p_answers: input.answers,
    p_duration_seconds: input.durationSeconds,
  });
  if (error || !response?.attempt) throw new Error("Could not save exam submission", { cause: error });
  const data = response.attempt;
  if (response.inserted) await bumpUserStreak(input.userId, input.vnToday);

  return {
    id: String(data.id),
    submission_id: input.submissionId,
    submission_result: data.submission_result as GradedTestResult,
    user_id: String(data.user_id),
    test_id: String(data.test_id),
    test_slug: input.test.slug,
    test_title: input.test.title_vi,
    skill: data.skill as TestAttempt["skill"],
    answers: (data.answers as Record<string, string>) ?? {},
    raw_score: Number(data.raw_score),
    max_score: Number(data.max_score),
    band_score:
      data.band_score === null || data.band_score === undefined || Number(data.max_score) < 40
        ? null
        : Number(data.band_score),
    breakdown_by_type:
      (data.breakdown_by_type as Record<string, { correct: number; total: number }>) ?? {},
    duration_seconds: Number(data.duration_seconds),
    section_durations:
      (data.section_durations as Record<string, number> | undefined) ??
      input.result.sectionDurations,
    completed_at: String(data.completed_at),
  };
}

// =============================================================================
// 4. DAILY EXAMS & LEADERBOARDS
// =============================================================================
export function pickDailySprintTest(tests: IeltsTest[], vnDate: string): IeltsTest {
  const eligible = tests.filter(
    (t) =>
      t.is_published &&
      t.is_daily_eligible &&
      (t.skill === "reading" || t.skill === "listening") &&
      t.sections.length > 0
  );
  const pool =
    eligible.length > 0
      ? eligible
      : tests.filter((t) => t.sections.length > 0);
  const dayNum = Number(vnDate.replace(/-/g, "")) || 1;
  const chosen = pool[dayNum % pool.length];
  // Daily Exam is a focused 15-minute sprint: use Section 1 (10–14 questions)
  const firstSection = chosen.sections[0];
  return {
    ...chosen,
    duration_minutes: 15,
    questionCount: firstSection.questions.length,
    sections: [firstSection],
  };
}

async function ensureDailyExamRow(vnDate: string, test: IeltsTest): Promise<string | null> {
  const admin = createSupabaseAdminClient();
  if (!admin) return null;

  const { data: existing, error: readError } = await admin
    .from("daily_exams")
    .select("id")
    .eq("exam_date", vnDate)
    .maybeSingle();

  if (readError) throw readError;
  if (existing?.id) return String(existing.id);

  let testUuid = isValidUuid(test.id) ? test.id : null;
  if (!testUuid) {
    const { data: tRow, error: testError } = await admin
      .from("ielts_tests")
      .select("id")
      .eq("slug", test.slug)
      .maybeSingle();
    if (testError) throw testError;
    testUuid = tRow?.id ? String(tRow.id) : null;
  }
  if (!testUuid) return null;

  const { data: inserted, error } = await admin
    .from("daily_exams")
    .upsert(
      {
        exam_date: vnDate,
        test_id: testUuid,
        title_vi: test.title_vi,
        title_en: test.title_en,
        duration_seconds: 900,
      },
      { onConflict: "exam_date" }
    )
    .select("id")
    .single();

  if (error) throw error;
  return inserted?.id ? String(inserted.id) : null;
}

// Single-token names are often generated from an email prefix. Never expose handles.
function leaderboardName(value: unknown) {
  const name = String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ");
  return /^[\p{L}\p{M}]+(?: [\p{L}\p{M}]+){1,6}$/u.test(name) && name.length <= 60
    ? name : "Học viên Ôn IELTS";
}

function getVietnamYesterdayString(vnDate: string): string {
  const baseMs = Date.parse(`${vnDate}T00:00:00+07:00`);
  if (!Number.isFinite(baseMs)) return vnDate;
  return getVietnamDateString(new Date(baseMs - 24 * 60 * 60 * 1000));
}

export async function getPublicLeaderboard(
  vnDate: string,
  viewerUserId: string | null = null
) {
  type Streak = Pick<UserProfile, "id" | "full_name" | "streak_count" | "current_band" | "last_active_date"> & {
    hide_from_leaderboard?: boolean;
  };
  type Score = Pick<DailyExamAttempt, "user_id" | "display_name" | "raw_score" | "max_score" | "duration_seconds">;
  const yesterdayVn = getVietnamYesterdayString(vnDate);
  let profiles: Streak[] = [];
  let scores: Score[] = [];
  let streakIsDemo = false;
  let dailyIsDemo = false;
  if (!isSupabaseConfigured()) {
    const store = readStore();
    // MASTER-039: Only count active streaks (last_active_date >= yesterday_vn) & exclude opted-out users
    const active = store.profiles.filter(
      (p) =>
        p.streak_count > 0 &&
        !p.is_locked &&
        !(p as { hide_from_leaderboard?: boolean }).hide_from_leaderboard &&
        typeof p.last_active_date === "string" &&
        p.last_active_date.slice(0, 10) >= yesterdayVn
    );
    const real = active.filter((p) => !p.id.startsWith("demo-"));
    streakIsDemo = !real.length && active.length > 0;
    profiles = (streakIsDemo ? active : real)
      .sort((a, b) => b.streak_count - a.streak_count || (b.current_band ?? 0) - (a.current_band ?? 0))
      .slice(0, 50);
    const hiddenOrLockedUserIds = new Set(
      store.profiles
        .filter((p) => Boolean(p.hide_from_leaderboard) || Boolean(p.is_locked))
        .map((p) => p.id)
    );
    const finished = store.daily_exam_attempts.filter(
      (a) =>
        a.exam_date === vnDate &&
        a.is_completed &&
        a.duration_seconds >= 45 &&
        !hiddenOrLockedUserIds.has(a.user_id)
    );
    const learners = finished.filter((a) => !a.user_id.startsWith("demo-"));
    dailyIsDemo = !learners.length && finished.length > 0;
    scores = (dailyIsDemo ? finished : learners)
      .sort((a, b) => b.raw_score - a.raw_score || a.duration_seconds - b.duration_seconds)
      .slice(0, 50);
  } else {
    // MASTER-083: Cache raw public leaderboard rows for 120s across requests;
    // viewer-specific `isCurrentUser` is computed strictly OUTSIDE this shared cache.
    const rawBoard = await withServerTtlCache(
      `leaderboard:public:${vnDate}`,
      async () => {
        const db = createSupabaseAdminClient();
        if (!db) throw new Error("Leaderboard unavailable");
        const [streakPrimary, daily] = await Promise.all([
          db
            .from("profiles")
            .select("id, full_name, streak_count, current_band, last_active_date")
            .eq("is_locked", false)
            .eq("hide_from_leaderboard", false)
            .gt("streak_count", 0)
            .gte("last_active_date", yesterdayVn)
            .order("streak_count", { ascending: false })
            .order("current_band", { ascending: false, nullsFirst: false })
            .order("id")
            .limit(50),
          db
            .from("daily_exam_attempts")
            .select(
              "user_id, display_name, raw_score, max_score, duration_seconds, daily_exams!inner(exam_date), profiles!inner(hide_from_leaderboard, is_locked)"
            )
            .eq("daily_exams.exam_date", vnDate)
            .eq("is_completed", true)
            .eq("profiles.hide_from_leaderboard", false)
            .eq("profiles.is_locked", false)
            .gte("duration_seconds", 45)
            .order("raw_score", { ascending: false })
            .order("duration_seconds")
            .limit(50),
        ]);
        let streak = streakPrimary;
        let dailyRowsRaw: unknown[] | null = daily.data;
        let dailyError = daily.error;
        // Graceful fallback if migration 0036 (hide_from_leaderboard) is not yet applied
        if (streak.error && (streak.error.code === "42703" || streak.error.code === "PGRST204")) {
          streak = await db
            .from("profiles")
            .select("id, full_name, streak_count, current_band, last_active_date")
            .eq("is_locked", false)
            .gt("streak_count", 0)
            .gte("last_active_date", yesterdayVn)
            .order("streak_count", { ascending: false })
            .order("current_band", { ascending: false, nullsFirst: false })
            .order("id")
            .limit(50);
        }
        if (dailyError && (dailyError.code === "42703" || dailyError.code === "PGRST204")) {
          const fallbackDaily = await db
            .from("daily_exam_attempts")
            .select("user_id, display_name, raw_score, max_score, duration_seconds, daily_exams!inner(exam_date), profiles!inner(is_locked)")
            .eq("daily_exams.exam_date", vnDate)
            .eq("is_completed", true)
            .eq("profiles.is_locked", false)
            .gte("duration_seconds", 45)
            .order("raw_score", { ascending: false })
            .order("duration_seconds")
            .limit(50);
          dailyRowsRaw = fallbackDaily.data;
          dailyError = fallbackDaily.error;
        }
        if (streak.error || dailyError) throw new Error("Leaderboard unavailable");
        return {
          profiles: ((streak.data ?? []) as Streak[]).filter((p) => !p.hide_from_leaderboard),
          scores: ((dailyRowsRaw ?? []) as Score[]).filter((s) => Number(s.duration_seconds) >= 45),
        };
      },
      120_000
    );
    profiles = rawBoard.profiles;
    scores = rawBoard.scores;
  }

  // Standard competition ranking (1, 1, 1, 4) for tied Daily Exam rows (MASTER-039)
  let prevDailyKey = "";
  let prevDailyRank = 1;
  const dailyRows = scores.map((row, i) => {
    const tieKey = `${Number(row.raw_score)}:${Number(row.duration_seconds)}`;
    const rank = i === 0 ? 1 : tieKey === prevDailyKey ? prevDailyRank : i + 1;
    prevDailyKey = tieKey;
    prevDailyRank = rank;
    return {
      id: "daily-" + (i + 1),
      rank,
      display_name: leaderboardName(row.display_name),
      raw_score: Number(row.raw_score),
      max_score: Number(row.max_score),
      duration_seconds: Number(row.duration_seconds),
      isDemo: dailyIsDemo,
      isCurrentUser: Boolean(!dailyIsDemo && viewerUserId && row.user_id === viewerUserId),
    };
  });

  return {
    leaders: profiles.map((p, i) => ({
      id: "streak-" + (i + 1),
      name: leaderboardName(p.full_name),
      streakDays: Number(p.streak_count),
      avgBand: Number(p.current_band ?? 0),
      examsDone: Number(p.streak_count),
      isDemo: streakIsDemo,
      isCurrentUser: Boolean(!streakIsDemo && viewerUserId && p.id === viewerUserId),
    })),
    dailyRows,
    showingDemoData: dailyIsDemo || streakIsDemo,
  };
}

async function loadDailyLeaderboardCrossInstance(
  vnDate: string
): Promise<DailyExamAttempt[]> {
  const admin = createSupabaseAdminClient();
  if (!admin) return [];

  const { data: scheduledRow, error: scheduleError } = await admin
    .from("daily_exams")
    .select("id")
    .eq("exam_date", vnDate)
    .maybeSingle();

  if (scheduleError || !scheduledRow?.id) return [];

  const lbPrimary = await admin
    .from("daily_exam_attempts")
    .select(
      "id, display_name, started_at, submitted_at, raw_score, max_score, band_score, duration_seconds, is_completed, profiles!inner(hide_from_leaderboard, is_locked)"
    )
    .eq("daily_exam_id", String(scheduledRow.id))
    .eq("is_completed", true)
    .eq("profiles.hide_from_leaderboard", false)
    .eq("profiles.is_locked", false)
    .gte("duration_seconds", 45)
    .order("raw_score", { ascending: false })
    .order("duration_seconds", { ascending: true })
    .limit(50);

  let lbRows: Array<Record<string, unknown>> | null = lbPrimary.data as Array<Record<string, unknown>> | null;
  if (lbPrimary.error && (lbPrimary.error.code === "42703" || lbPrimary.error.code === "PGRST204")) {
    const lbFallback = await admin
      .from("daily_exam_attempts")
      .select(
        "id, display_name, started_at, submitted_at, raw_score, max_score, band_score, duration_seconds, is_completed, profiles!inner(is_locked)"
      )
      .eq("daily_exam_id", String(scheduledRow.id))
      .eq("is_completed", true)
      .eq("profiles.is_locked", false)
      .gte("duration_seconds", 45)
      .order("raw_score", { ascending: false })
      .order("duration_seconds", { ascending: true })
      .limit(50);
    lbRows = lbFallback.data as Array<Record<string, unknown>> | null;
  }

  return (lbRows ?? []).map((r, index) => ({
    id: "daily-" + (index + 1),
    exam_date: vnDate,
    test_slug: "",
    user_id: "",
    display_name: leaderboardName(r.display_name),
    started_at: String(r.started_at ?? ""),
    submitted_at: r.submitted_at ? String(r.submitted_at) : null,
    answers: {},
    raw_score: Number(r.raw_score ?? 0),
    max_score: Number(r.max_score ?? 13) || 13,
    band_score: Number(r.band_score ?? 0),
    duration_seconds: Number(r.duration_seconds ?? 0),
    is_completed: Boolean(r.is_completed),
  }));
}

/**
 * Lightweight cached daily leaderboard reader for the Homepage (`/`).
 * Never fetches `ielts_tests.select("*")` JSONB payloads.
 */
export const getDailyLeaderboardForDate = cache(
  async (vnDate: string): Promise<DailyExamAttempt[]> => {
    if (!isSupabaseConfigured()) {
      const store = readStore();
      const hiddenOrLocked = new Set(
        store.profiles
          .filter((p) => Boolean(p.hide_from_leaderboard) || Boolean(p.is_locked))
          .map((p) => p.id)
      );
      return store.daily_exam_attempts
        .filter(
          (a) =>
            a.exam_date === vnDate &&
            a.is_completed &&
            Number(a.duration_seconds) >= 45 &&
            !hiddenOrLocked.has(a.user_id)
        )
        .sort(
          (a, b) => b.raw_score - a.raw_score || a.duration_seconds - b.duration_seconds
        )
        .slice(0, 50)
        .map((a) => ({
          ...a,
          display_name: leaderboardName(a.display_name),
          user_id: isValidUuid(a.user_id) ? "" : a.user_id,
          answers: {},
        }));
    }

    return withServerTtlCache(
      `daily_leaderboard:${vnDate}`,
      async () => {
        if (
          process.env.NODE_ENV !== "test" &&
          typeof unstable_cache === "function" &&
          Boolean(createSupabaseAdminClient())
        ) {
          try {
            const cached = unstable_cache(
              () => loadDailyLeaderboardCrossInstance(vnDate),
              ["daily-leaderboard-v1", vnDate, process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: 180, tags: ["daily-leaderboard"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context
          }
        }
        return loadDailyLeaderboardCrossInstance(vnDate);
      },
      120_000
    );
  }
);

export async function getDailyExamState(
  vnDate: string, userId: string | null, options?: { starting: boolean }
) {
  let durationSeconds = 900;
  let isExplicitlyScheduled = false;

  if (!isSupabaseConfigured()) {
    const tests = await getIeltsTests(false);
    const dailyTest = pickDailySprintTest(tests, vnDate);
    const store = readStore();
    const existingAttempt = userId
      ? store.daily_exam_attempts.find(
          (a) => a.exam_date === vnDate && a.user_id === userId
        ) ?? null
      : null;
    const hiddenOrLocked = new Set(
      store.profiles
        .filter((p) => Boolean(p.hide_from_leaderboard) || Boolean(p.is_locked))
        .map((p) => p.id)
    );
    const leaderboard = store.daily_exam_attempts
      .filter(
        (a) =>
          a.exam_date === vnDate &&
          a.is_completed &&
          Number(a.duration_seconds) >= 45 &&
          !hiddenOrLocked.has(a.user_id)
      )
      .sort((a, b) => b.raw_score - a.raw_score || a.duration_seconds - b.duration_seconds)
      .map((a) => ({
        ...a,
        display_name: leaderboardName(a.display_name),
        user_id: isValidUuid(a.user_id) ? "" : a.user_id,
        answers: {},
      }));
    return {
      dailyTest,
      durationSeconds,
      isExplicitlyScheduled,
      existingAttempt,
      leaderboard,
    };
  }

  await ensureSupabaseCatalogSeeded();
  const sb = await getReadSupabase();
  let dailyExamId: string | null = null;
  let dailyTest: IeltsTest | null = null;
  let scheduleUnavailable = false;

  if (sb) {
    const { data: scheduledRow, error: scheduleError } = await sb
      .from("daily_exams")
      .select("id, test_id, title_vi, title_en, duration_seconds")
      .eq("exam_date", vnDate)
      .maybeSingle();

    if (scheduleError) {
      if (options?.starting) throw scheduleError;
      scheduleUnavailable = true;
      logError("daily_exam.schedule_unavailable", undefined, { code: scheduleError.code });
    }
    if (scheduledRow?.id) {
      dailyExamId = String(scheduledRow.id);
      isExplicitlyScheduled = true;
      durationSeconds = Number(scheduledRow.duration_seconds ?? 900) || 900;
      if (scheduledRow.test_id) {
        const { data: scheduledTestRow, error: testError } = await sb
          .from("ielts_tests")
          .select("*")
          .eq("id", String(scheduledRow.test_id))
          .maybeSingle();
        if (testError && options?.starting) throw testError;
        if (scheduledTestRow) {
          const scheduledTest = mapTestRow(scheduledTestRow as Record<string, unknown>);
          if (scheduledTest.sections.length > 0) {
            const firstSection = scheduledTest.sections[0];
            dailyTest = {
              ...scheduledTest,
              title_vi: String(scheduledRow.title_vi || scheduledTest.title_vi),
              title_en: String(scheduledRow.title_en || scheduledTest.title_en),
              duration_minutes: Math.max(5, Math.round(durationSeconds / 60)),
              questionCount: firstSection.questions.length,
              sections: [firstSection],
            };
          }
        }
      }
    }
  }

  if (!dailyTest) {
    const summaries = await getIeltsTestSummaries(false);
    const eligible = summaries.filter(
      (t) =>
        t.is_published &&
        t.is_daily_eligible &&
        (t.skill === "reading" || t.skill === "listening") &&
        t.questionCount > 0
    );
    const pool =
      eligible.length > 0
        ? eligible
        : summaries.filter(
            (t) =>
              (t.skill === "reading" || t.skill === "listening") &&
              t.questionCount > 0
          );
    const dayNum = Number(vnDate.replace(/-/g, "")) || 1;
    const chosenSummary = pool.length > 0 ? pool[dayNum % pool.length] : null;
    const chosenFull = chosenSummary
      ? await getIeltsTestBySlug(chosenSummary.slug, false)
      : null;
    if (chosenFull && chosenFull.sections.length > 0) {
      dailyTest = pickDailySprintTest([chosenFull], vnDate);
    } else {
      dailyTest = pickDailySprintTest(await getIeltsTests(false), vnDate);
    }
  }

  if (!dailyExamId && !scheduleUnavailable) {
    try {
      dailyExamId = await ensureDailyExamRow(vnDate, dailyTest);
    } catch (err) {
      if (options?.starting) throw err;
      logError("daily_exam.schedule_unavailable", err);
    }
  }

  const maxScore = dailyTest.sections.flatMap((s) => s.questions).length;

  if (!dailyExamId || !sb) {
    return {
      dailyTest,
      durationSeconds,
      isExplicitlyScheduled,
      existingAttempt: null,
      leaderboard: [] as DailyExamAttempt[],
    };
  }

  const dailyLbPrimary = await sb
    .from("daily_exam_attempts")
    .select(
      "id, display_name, started_at, submitted_at, raw_score, max_score, band_score, duration_seconds, is_completed, profiles!inner(hide_from_leaderboard, is_locked)"
    )
    .eq("daily_exam_id", dailyExamId)
    .eq("is_completed", true)
    .eq("profiles.hide_from_leaderboard", false)
    .eq("profiles.is_locked", false)
    .gte("duration_seconds", 45)
    .order("raw_score", { ascending: false })
    .order("duration_seconds", { ascending: true })
    .limit(50);

  let lbRows: Array<Record<string, unknown>> | null = dailyLbPrimary.data as Array<Record<string, unknown>> | null;
  if (dailyLbPrimary.error && (dailyLbPrimary.error.code === "42703" || dailyLbPrimary.error.code === "PGRST204")) {
    const dailyLbFallback = await sb
      .from("daily_exam_attempts")
      .select(
        "id, display_name, started_at, submitted_at, raw_score, max_score, band_score, duration_seconds, is_completed, profiles!inner(is_locked)"
      )
      .eq("daily_exam_id", dailyExamId)
      .eq("is_completed", true)
      .eq("profiles.is_locked", false)
      .gte("duration_seconds", 45)
      .order("raw_score", { ascending: false })
      .order("duration_seconds", { ascending: true })
      .limit(50);
    lbRows = dailyLbFallback.data as Array<Record<string, unknown>> | null;
  }

  const mapLeaderboardRow = (r: Record<string, unknown>): DailyExamAttempt => ({
    id: String(r.id),
    exam_date: vnDate,
    test_slug: dailyTest.slug,
    user_id: "",
    display_name: String(r.display_name ?? "Học viên"),
    started_at: String(r.started_at ?? ""),
    submitted_at: r.submitted_at ? String(r.submitted_at) : null,
    answers: {},
    raw_score: Number(r.raw_score ?? 0),
    max_score: Number(r.max_score ?? maxScore) || maxScore,
    band_score: Number(r.band_score ?? 0),
    duration_seconds: Number(r.duration_seconds ?? 0),
    is_completed: Boolean(r.is_completed),
  });

  const mapOwnRow = (r: Record<string, unknown>): DailyExamAttempt => ({
    ...mapLeaderboardRow(r),
    user_id: String(r.user_id ?? ""),
    answers: (r.answers as Record<string, string>) ?? {},
  });

  const leaderboard = (lbRows ?? []).map((r, index) => ({
    ...mapLeaderboardRow(r as Record<string, unknown>),
    id: "daily-" + (index + 1),
    display_name: leaderboardName(r.display_name),
  }));

  let existingAttempt: DailyExamAttempt | null = null;
  if (isValidUuid(userId)) {
    const { data: ownRow } = await sb
      .from("daily_exam_attempts")
      .select("*")
      .eq("daily_exam_id", dailyExamId)
      .eq("user_id", userId)
      .maybeSingle();
    if (ownRow) {
      existingAttempt = mapOwnRow(ownRow as Record<string, unknown>);
    }
  }

  return {
    dailyTest,
    durationSeconds,
    isExplicitlyScheduled,
    existingAttempt,
    leaderboard,
  };
}

export async function startDailyExamAttempt(params: {
  vnDate: string;
  dailyTest: IeltsTest;
  userId: string;
  displayName: string;
  durationSeconds: number;
}): Promise<
  | { conflict: true }
  | { conflict: false; attempt: DailyExamAttempt; remainingSeconds: number }
> {
  const maxScore = params.dailyTest.sections.flatMap((s) => s.questions).length;

  if (!isSupabaseConfigured()) {
    const store = readStore();
    const existing = store.daily_exam_attempts.find(
      (a) => a.exam_date === params.vnDate && a.user_id === params.userId
    );
    if (existing) {
      if (existing.is_completed) return { conflict: true };
      const elapsed = Math.floor(
        (Date.now() - new Date(existing.started_at).getTime()) / 1000
      );
      return {
        conflict: false,
        attempt: existing,
        remainingSeconds: Math.max(0, params.durationSeconds - elapsed),
      };
    }

    const created = updateStore((draft) => {
      const record: DailyExamAttempt = {
        id: `daily-${params.vnDate}-${params.userId}`,
        exam_date: params.vnDate,
        test_slug: params.dailyTest.slug,
        user_id: params.userId,
        display_name: params.displayName,
        started_at: new Date().toISOString(),
        submitted_at: null,
        answers: {},
        raw_score: 0,
        max_score: maxScore,
        band_score: 0,
        duration_seconds: 0,
        is_completed: false,
      };
      draft.daily_exam_attempts.unshift(record);
      return record;
    });
    return { conflict: false, attempt: created, remainingSeconds: params.durationSeconds };
  }

  await ensureSupabaseCatalogSeeded();
  const dailyExamId = await ensureDailyExamRow(params.vnDate, params.dailyTest);
  const admin = createSupabaseAdminClient();
  if (!dailyExamId || !admin) {
    throw new Error("Daily exam storage unavailable");
  }

  const { data: existing, error: readError } = await admin
    .from("daily_exam_attempts")
    .select("*")
    .eq("daily_exam_id", dailyExamId)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (readError) throw readError;
  if (existing) {
    if (existing.is_completed) return { conflict: true };
    const elapsed = Math.floor(
      (Date.now() - new Date(String(existing.started_at)).getTime()) / 1000
    );
    return {
      conflict: false,
      attempt: {
        id: String(existing.id),
        exam_date: params.vnDate,
        test_slug: params.dailyTest.slug,
        user_id: String(existing.user_id),
        display_name: String(existing.display_name),
        started_at: String(existing.started_at),
        submitted_at: null,
        answers: (existing.answers as Record<string, string>) ?? {},
        raw_score: Number(existing.raw_score ?? 0),
        max_score: maxScore,
        band_score: Number(existing.band_score ?? 0),
        duration_seconds: Number(existing.duration_seconds ?? 0),
        is_completed: false,
      },
      remainingSeconds: Math.max(0, params.durationSeconds - elapsed),
    };
  }

  const { data: inserted, error } = await admin
    .from("daily_exam_attempts")
    .insert({
      daily_exam_id: dailyExamId,
      user_id: params.userId,
      display_name: params.displayName,
      started_at: new Date().toISOString(),
      answers: {},
      raw_score: 0,
      band_score: 0,
      duration_seconds: 0,
      is_completed: false,
    })
    .select("*")
    .single();

  // POST-042: Recover cleanly if a concurrent double-click won the UNIQUE(daily_exam_id, user_id) insert
  if (error?.code === "23505") {
    const { data: raced, error: raceReadErr } = await admin
      .from("daily_exam_attempts")
      .select("*")
      .eq("daily_exam_id", dailyExamId)
      .eq("user_id", params.userId)
      .maybeSingle();
    if (!raceReadErr && raced) {
      if (raced.is_completed) return { conflict: true };
      const elapsed = Math.floor(
        (Date.now() - new Date(String(raced.started_at)).getTime()) / 1000
      );
      return {
        conflict: false,
        attempt: {
          id: String(raced.id),
          exam_date: params.vnDate,
          test_slug: params.dailyTest.slug,
          user_id: String(raced.user_id),
          display_name: String(raced.display_name),
          started_at: String(raced.started_at),
          submitted_at: null,
          answers: (raced.answers as Record<string, string>) ?? {},
          raw_score: Number(raced.raw_score ?? 0),
          max_score: maxScore,
          band_score: Number(raced.band_score ?? 0),
          duration_seconds: Number(raced.duration_seconds ?? 0),
          is_completed: false,
        },
        remainingSeconds: Math.max(0, params.durationSeconds - elapsed),
      };
    }
  }

  if (error || !inserted) throw new Error(error?.message || "Cannot start daily exam");

  return {
    conflict: false,
    attempt: {
      id: String(inserted.id),
      exam_date: params.vnDate,
      test_slug: params.dailyTest.slug,
      user_id: String(inserted.user_id),
      display_name: String(inserted.display_name),
      started_at: String(inserted.started_at),
      submitted_at: null,
      answers: {},
      raw_score: 0,
      max_score: maxScore,
      band_score: 0,
      duration_seconds: 0,
      is_completed: false,
    },
    remainingSeconds: params.durationSeconds,
  };
}

// Read the server-created session before grading. Submission never creates a schedule or attempt.
// Supports midnight crossover (e.g. started 23:55 VN, submitted 00:02 VN) via attemptId or open
// in-progress attempt fallback from yesterday VN within duration + grace (MASTER-038).
export async function getDailySubmissionSession(
  vnDate: string,
  userId: string,
  receivedAt: Date,
  requestedAttemptId?: string
) {
  let session: Pick<DailyExamAttempt, "id" | "started_at" | "is_completed"> | undefined;
  let testId: string | undefined;
  let localSlug: string | undefined;
  let resolvedExamDate = vnDate;
  let duration = 900;
  const vnYesterday = getVietnamDateString(
    new Date(receivedAt.getTime() - 24 * 60 * 60 * 1000)
  );

  if (!isSupabaseConfigured()) {
    const attempts = readStore().daily_exam_attempts;
    const byId = requestedAttemptId
      ? attempts.find((a) => a.id === requestedAttemptId && a.user_id === userId)
      : undefined;
    const todayAttempt = attempts.find(
      (a) => a.exam_date === vnDate && a.user_id === userId
    );
    const yesterdayOpen = attempts.find(
      (a) =>
        a.exam_date === vnYesterday &&
        a.user_id === userId &&
        !a.is_completed &&
        receivedAt.getTime() - Date.parse(a.started_at) <= duration * 1000 + 30_000
    );
    const local = byId ?? todayAttempt ?? yesterdayOpen;
    localSlug = local?.test_slug;
    if (local?.exam_date) resolvedExamDate = local.exam_date;
    session = local;
  } else {
    const admin = createSupabaseAdminClient();
    if (!admin) throw new Error("Daily exam storage unavailable");

    if (requestedAttemptId && isValidUuid(requestedAttemptId)) {
      const { data: attemptRow, error: aErr } = await admin
        .from("daily_exam_attempts")
        .select("id, daily_exam_id, started_at, is_completed")
        .eq("id", requestedAttemptId)
        .eq("user_id", userId)
        .maybeSingle();
      if (aErr) throw aErr;
      if (attemptRow?.daily_exam_id) {
        const { data: examRow, error: eErr } = await admin
          .from("daily_exams")
          .select("id, exam_date, test_id, duration_seconds")
          .eq("id", attemptRow.daily_exam_id)
          .maybeSingle();
        if (eErr) throw eErr;
        if (examRow) {
          testId = String(examRow.test_id);
          resolvedExamDate = String(examRow.exam_date);
          duration = Number(examRow.duration_seconds ?? 900);
          session = attemptRow;
        }
      }
    }

    if (!session) {
      const { data: exam, error } = await admin
        .from("daily_exams")
        .select("id, exam_date, test_id, duration_seconds")
        .eq("exam_date", vnDate)
        .maybeSingle();
      if (error) throw error;
      if (exam) {
        testId = exam.test_id;
        resolvedExamDate = String(exam.exam_date);
        duration = Number(exam.duration_seconds ?? 900);
        const { data, error: readError } = await admin
          .from("daily_exam_attempts")
          .select("id, started_at, is_completed")
          .eq("daily_exam_id", exam.id)
          .eq("user_id", userId)
          .maybeSingle();
        if (readError) throw readError;
        session = data ?? undefined;
      }
    }

    // Midnight crossover fallback: check yesterday's VN exam for an open in-progress attempt
    if (!session) {
      const { data: yExam, error: yErr } = await admin
        .from("daily_exams")
        .select("id, exam_date, test_id, duration_seconds")
        .eq("exam_date", vnYesterday)
        .maybeSingle();
      if (yErr) throw yErr;
      if (yExam) {
        const yDuration = Number(yExam.duration_seconds ?? 900);
        const { data: yAttempt, error: yaErr } = await admin
          .from("daily_exam_attempts")
          .select("id, started_at, is_completed")
          .eq("daily_exam_id", yExam.id)
          .eq("user_id", userId)
          .eq("is_completed", false)
          .maybeSingle();
        if (yaErr) throw yaErr;
        if (
          yAttempt &&
          receivedAt.getTime() - Date.parse(String(yAttempt.started_at)) <=
            yDuration * 1000 + 30_000
        ) {
          testId = yExam.test_id;
          resolvedExamDate = String(yExam.exam_date);
          duration = yDuration;
          session = yAttempt;
        }
      }
    }
  }
  if (!session) return { status: 400, error: "Bạn cần bắt đầu đề thi trước khi nộp." } as const;
  if (session.is_completed) return { status: 409, error: "Bạn đã nộp đề thi hôm nay." } as const;
  const elapsedMs = receivedAt.getTime() - Date.parse(session.started_at);
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || !Number.isFinite(duration) || duration <= 0) {
    throw new Error("Invalid daily exam timing");
  }
  if (elapsedMs > duration * 1000 + 30_000) {
    return { status: 410, error: "Đã hết thời gian nộp đề thi hôm nay." } as const;
  }
  const test = isSupabaseConfigured()
    ? await getAttemptTestById(testId)
    : readStore().ielts_tests.find(t => t.slug === localSlug);
  if (!test?.sections.length) throw new Error("Missing daily exam content");
  return {
    status: 200,
    attemptId: session.id,
    examDate: resolvedExamDate,
    dailyTest: pickDailySprintTest([test], resolvedExamDate),
    elapsedSec: Math.max(1, Math.min(duration, Math.round(elapsedMs / 1000))),
  } as const;
}

export async function completeDailyExamAttempt(params: {
  vnDate: string;
  dailyTest: IeltsTest;
  userId: string;
  attemptId: string;
  receivedAt: Date;
  elapsedSec: number;
  answers: Record<string, string>;
  rawScore: number;
  maxScore: number;
  bandScore: number;
  breakdownByType?: Record<string, { correct: number; total: number }>;
}): Promise<{ conflict: true } | { conflict: false; attempt: DailyExamAttempt }> {
  const { receivedAt: now, elapsedSec } = params;
  if (!isSupabaseConfigured()) {
    return updateStore((draft) => {
      const attempt = draft.daily_exam_attempts.find(
        a => a.id === params.attemptId && a.user_id === params.userId && a.exam_date === params.vnDate
      );
      if (!attempt) throw new Error("Daily exam attempt unavailable");
      if (attempt.is_completed) return { conflict: true as const };

      attempt.answers = params.answers;
      attempt.raw_score = params.rawScore;
      attempt.max_score = params.maxScore;
      attempt.band_score = params.bandScore;
      attempt.breakdown_by_type = params.breakdownByType ?? {};
      attempt.duration_seconds = elapsedSec;
      attempt.submitted_at = now.toISOString();
      attempt.is_completed = true;

      const profile = draft.profiles.find((p) => p.id === params.userId);
      if (profile) {
        const next = computeNextStreak(
          profile.last_active_date,
          profile.streak_count,
          params.vnDate
        );
        if (next.changed) {
          profile.streak_count = next.streakCount;
          profile.last_active_date = params.vnDate;
        }
      }

      return { conflict: false as const, attempt };
    });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) throw new Error("Daily exam storage unavailable");
  const { data: savedRow, error } = await admin.from("daily_exam_attempts")
    .update({
      answers: params.answers,
      raw_score: params.rawScore,
      max_score: params.maxScore,
      breakdown_by_type: params.breakdownByType ?? {},
      band_score: params.bandScore,
      duration_seconds: elapsedSec,
      submitted_at: now.toISOString(),
      is_completed: true,
    })
    .eq("id", params.attemptId)
    .eq("user_id", params.userId)
    .eq("is_completed", false)
    .select("id, user_id, display_name, started_at, submitted_at, raw_score, band_score, duration_seconds")
    .maybeSingle();
  if (error) throw error;
  if (!savedRow) {
    const { data, error: lookupError } = await admin.from("daily_exam_attempts")
      .select("is_completed").eq("id", params.attemptId).eq("user_id", params.userId).maybeSingle();
    if (lookupError) throw lookupError;
    if (data?.is_completed) return { conflict: true };
    throw new Error("Daily exam submission not confirmed");
  }
  await bumpUserStreak(params.userId, params.vnDate).catch(err => logError("daily_exam.streak_failed", err));

  return {
    conflict: false,
    attempt: {
      id: String(savedRow.id),
      exam_date: params.vnDate,
      test_slug: params.dailyTest.slug,
      user_id: String(savedRow.user_id),
      display_name: String(savedRow.display_name),
      started_at: String(savedRow.started_at),
      submitted_at: String(savedRow.submitted_at),
      answers: params.answers,
      raw_score: Number(savedRow.raw_score),
      max_score: params.maxScore,
      band_score: Number(savedRow.band_score),
      breakdown_by_type: params.breakdownByType ?? {},
      duration_seconds: Number(savedRow.duration_seconds),
      is_completed: true,
    },
  };
}

// =============================================================================
// 5. PROFILES & STREAKS
// =============================================================================
export async function bumpUserStreak(userId: string, vnToday: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      const p = store.profiles.find((u) => u.id === userId);
      if (p) {
        const next = computeNextStreak(p.last_active_date, p.streak_count, vnToday);
        if (next.changed) {
          p.streak_count = next.streakCount;
          p.last_active_date = vnToday;
        }
      }
    });
    return;
  }
  if (!isValidUuid(userId)) return;
  const admin = createSupabaseAdminClient();
  if (!admin) return;
  // POST-042: Prefer atomic FOR UPDATE streak RPC (migration 0043); fall back if not yet migrated.
  const rpcRes = await admin.rpc("bump_user_streak_atomic", {
    p_user_id: userId,
    p_vn_today: vnToday,
  });
  if (!rpcRes.error) return;
  const { data: profile } = await admin
    .from("profiles")
    .select("streak_count, last_active_date")
    .eq("id", userId)
    .maybeSingle();
  if (profile) {
    const next = computeNextStreak(
      profile.last_active_date ? String(profile.last_active_date) : null,
      Number(profile.streak_count ?? 0),
      vnToday
    );
    if (next.changed) {
      await admin
        .from("profiles")
        .update({
          streak_count: next.streakCount,
          last_active_date: vnToday,
        })
        .eq("id", userId);
    }
  }
}

export async function listAllProfiles(): Promise<UserProfile[]> {
  if (!isSupabaseConfigured()) {
    return readStore().profiles;
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return [];
  const { data } = await admin
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (!data) return [];
  return data.map(mapAdminProfile);
}

function mapAdminProfile(p: Record<string, unknown>): UserProfile {
  return {
    id: String(p.id),
    email: String(p.email),
    full_name: String(p.full_name || "Học viên Ôn IELTS"),
    avatar_url: p.avatar_url ? String(p.avatar_url) : null,
    role: (p.role as UserProfile["role"]) ?? "learner",
    is_locked: Boolean(p.is_locked),
    target_band: Number(p.target_band ?? 6.5),
    current_band: p.current_band != null ? Number(p.current_band) : null,
    locale: (p.locale as UserProfile["locale"]) ?? "vi",
    premium_expires_at: p.premium_expires_at ? String(p.premium_expires_at) : null,
    referral_code: String(p.referral_code),
    referred_by: p.referred_by ? String(p.referred_by) : null,
    email_verified: Boolean(p.email_verified),
    streak_count: Number(p.streak_count ?? 0),
    last_active_date: p.last_active_date ? String(p.last_active_date) : null,
    created_at: String(p.created_at),
  };
}

// The installed 0014 dashboard RPC intentionally omits AI metrics.
export async function getAdminTotals() {
  const db = createSupabaseAdminClient();
  if (!db) throw new Error("Admin reporting unavailable");
  const [totals, staff, locked] = await Promise.all([
    db.rpc("get_admin_dashboard_aggregates"),
    db.from("profiles").select("id", { head: true, count: "exact" }).in("role", ["admin", "editor"]),
    db.from("profiles").select("id", { head: true, count: "exact" }).eq("is_locked", true),
  ]);
  if (totals.error || !totals.data || staff.error || locked.error || staff.count == null || locked.count == null) {
    throw new Error("Unable to load admin totals");
  }
  const value = (name: string) => {
    const n = Number(totals.data[name]);
    if (!Number.isFinite(n)) throw new Error("Invalid dashboard aggregate");
    return n;
  };
  return {
    totalUsers: value("totalUsers"), premiumUsers: value("activePremiumUsers"),
    staffUsers: staff.count, lockedUsers: locked.count, totalOrders: value("totalOrders"),
    paidOrders: value("paidOrders"), totalRevenueVnd: value("totalRevenueVnd"),
    totalTests: value("totalTests"), publishedTests: value("publishedTests"),
    totalBlogPosts: value("totalBlogPosts"), publishedBlogPosts: value("publishedBlogPosts"),
  };
}

export async function getAdminAiTotals() {
  const db = createSupabaseAdminClient();
  if (!db) throw new Error("AI reporting unavailable");
  // Billable provider calls exclude cache hits and zero-token Writing reservation rows.
  const [cost, calls] = await Promise.all([
    db.rpc("get_daily_ai_spend_usd", { p_since: "1970-01-01T00:00:00Z" }),
    db.from("ai_usage_logs").select("id", { head: true, count: "exact" })
      .eq("status", "completed").eq("cached", false).gt("total_tokens", 0),
  ]);
  if (cost.error || cost.data == null || !Number.isFinite(Number(cost.data)) || calls.error || calls.count == null) {
    throw new Error("Unable to load AI totals");
  }
  return { aiCalls: calls.count, totalAiCostUsd: Number(cost.data) };
}

export async function getAdminProfilePage(filters: {
  q: string; role: string; premium: string; locked: string; start: number; pageSize: number;
}) {
  const db = createSupabaseAdminClient();
  if (!db) throw new Error("Admin profiles unavailable");
  const now = new Date().toISOString();
  let query = db.from("profiles").select(
    "id,email,full_name,avatar_url,role,is_locked,target_band,current_band,locale,premium_expires_at,referral_code,referred_by,email_verified,streak_count,last_active_date,created_at",
    { count: "exact" }
  );
  if (filters.role) query = query.eq("role", filters.role);
  if (filters.locked) query = query.eq("is_locked", filters.locked === "true");
  if (filters.premium === "active") {
    if (filters.locked !== "true") query = query.eq("is_locked", false);
    query = query.or("role.eq.admin,premium_expires_at.gt." + now);
  }
  if (filters.premium === "free") {
    query = query
      .neq("role", "admin")
      .or("is_locked.eq.true,premium_expires_at.is.null,premium_expires_at.lte." + now);
  }
  if (filters.q) {
    // Only interpolate quoted literal text into PostgREST's OR expression.
    const text = filters.q.slice(0, 128).replace(/[\\%_*]/g, c => "\\" + c)
      .replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    query = query.or(["email", "full_name", "referral_code", "role"]
      .map(column => column + '.ilike."*' + text + '*"').join(","));
  }
  const { data, count, error } = await query.order("created_at", { ascending: false }).order("id")
    .range(filters.start, filters.start + filters.pageSize - 1);
  if (error || !data || count === null) throw new Error("Unable to load user page");
  const ids = data.map(row => row.id);
  const paid: { user_id: string; amount_vnd: number; status: "paid" }[] = [];
  // Only read payment totals for the selected page, independent of the recent-orders tab.
  if (ids.length) {
    for (let offset = 0; ; offset += 500) {
      const orders = await db.from("orders").select("user_id,amount_vnd")
        .in("user_id", ids).eq("status", "paid").order("id").range(offset, offset + 499);
      if (orders.error || !orders.data) throw new Error("Unable to load page spending");
      for (const row of orders.data) paid.push({ user_id: row.user_id, amount_vnd: Number(row.amount_vnd), status: "paid" });
      if (orders.data.length < 500) break;
    }
  }
  return { profiles: data.map(mapAdminProfile), total: count, paid };
}

export async function updateOwnProfile(
  userId: string,
  patch: {
    full_name: string;
    target_band: number;
    current_band?: number | null;
    target_exam_date?: string | null;
    daily_study_minutes?: number | null;
    study_plan_onboarded_at?: string | null;
    hide_from_leaderboard?: boolean;
  }
): Promise<UserProfile | null> {
  if (!isSupabaseConfigured()) {
    return updateStore((store) => {
      const profile = store.profiles.find((p) => p.id === userId);
      if (!profile) return null;
      profile.full_name = patch.full_name;
      profile.target_band = patch.target_band;
      if (patch.current_band !== undefined) {
        profile.current_band = patch.current_band;
      }
      if (patch.target_exam_date !== undefined) {
        profile.target_exam_date = patch.target_exam_date;
      }
      if (patch.daily_study_minutes !== undefined) {
        profile.daily_study_minutes = patch.daily_study_minutes;
      }
      if (patch.study_plan_onboarded_at !== undefined) {
        profile.study_plan_onboarded_at = patch.study_plan_onboarded_at;
      }
      if (patch.hide_from_leaderboard !== undefined) {
        profile.hide_from_leaderboard = patch.hide_from_leaderboard;
      }
      invalidateServerCache("leaderboard:public:");
      invalidateServerCache("daily_leaderboard:");
      return profile;
    });
  }
  if (!isValidUuid(userId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;
  const basePayload: Record<string, unknown> = {
    full_name: patch.full_name,
    target_band: patch.target_band,
  };
  if (patch.current_band !== undefined) {
    basePayload.current_band = patch.current_band;
  }
  const extendedPayload: Record<string, unknown> = { ...basePayload };
  if (patch.target_exam_date !== undefined) {
    extendedPayload.target_exam_date = patch.target_exam_date;
  }
  if (patch.daily_study_minutes !== undefined) {
    extendedPayload.daily_study_minutes = patch.daily_study_minutes;
  }
  if (patch.study_plan_onboarded_at !== undefined) {
    extendedPayload.study_plan_onboarded_at = patch.study_plan_onboarded_at;
  }
  if (patch.hide_from_leaderboard !== undefined) {
    extendedPayload.hide_from_leaderboard = patch.hide_from_leaderboard;
  }
  const { data, error } = await sb
    .from("profiles")
    .update(extendedPayload)
    .eq("id", userId)
    .select("*")
    .single();
  if (!error && data) {
    invalidateServerCache("leaderboard:public:");
    invalidateServerCache("daily_leaderboard:");
    try {
      if (typeof revalidateTag === "function") revalidateTag("daily-leaderboard", { expire: 0 });
    } catch {
      // ignore outside Next request context
    }
    return data as UserProfile;
  }
  // Graceful fallback if migration 0028 columns are not yet applied in an environment,
  // EXCEPT never pretend hide_from_leaderboard saved if it was explicitly requested (POST-005).
  if (
    patch.hide_from_leaderboard === undefined &&
    (error?.code === "42703" || error?.code === "PGRST204")
  ) {
    const fallback = await sb
      .from("profiles")
      .update(basePayload)
      .eq("id", userId)
      .select("*")
      .single();
    if (fallback.data) {
      invalidateServerCache("leaderboard:public:");
      invalidateServerCache("daily_leaderboard:");
    }
    return fallback.data ? (fallback.data as UserProfile) : null;
  }
  return null;
}

export async function adminUpdateUser(input: {
  userId: string;
  role?: "learner" | "editor" | "admin";
  isLocked?: boolean;
  grantMonths?: number;
  revokePremium?: boolean;
}): Promise<void> {
  if (input.revokePremium && input.grantMonths) throw new Error("Conflicting Premium changes");
  if (!input.role && input.isLocked === undefined && !input.grantMonths && !input.revokePremium) {
    throw new Error("Empty profile patch");
  }
  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      const u = store.profiles.find((p) => p.id === input.userId);
      if (!u) throw new Error("Missing profile");
      if (input.role) u.role = input.role;
      if (typeof input.isLocked === "boolean") u.is_locked = input.isLocked;
      if (input.revokePremium) {
        u.premium_expires_at = null;
      } else if (input.grantMonths && input.grantMonths > 0) {
        u.premium_expires_at = computeExtendedPremiumExpiry(
          u.premium_expires_at,
          input.grantMonths
        );
      }
    });
    return;
  }
  const admin = createSupabaseAdminClient();
  if (!admin || !isValidUuid(input.userId)) throw new Error("Profile storage unavailable");

  if (input.grantMonths) {
    const { data, error } = await admin.rpc("admin_grant_premium_atomic", {
      p_user_id: input.userId,
      p_months: input.grantMonths,
      p_role: input.role ?? null,
      p_locked: input.isLocked ?? null,
    });
    if (error) throw error;
    if (data !== input.userId) throw new Error("Unconfirmed Premium grant");
    return;
  }

  const patch: Record<string, unknown> = {};
  if (input.role) patch.role = input.role;
  if (typeof input.isLocked === "boolean") patch.is_locked = input.isLocked;
  if (input.revokePremium) patch.premium_expires_at = null;
  const { data, error } = await admin.from("profiles").update(patch)
    .eq("id", input.userId).select("id").single();
  if (error) throw error;
  if (data?.id !== input.userId) throw new Error("Unconfirmed profile update");
}

// =============================================================================
// 6. ORDERS & PAYMENT FULFILLMENT
// =============================================================================
export interface CreateAtomicOrderResult {
  ok: boolean;
  status: number;
  order?: OrderRecord;
  error?: string;
}

const PROMO_RESERVATION_TTL_MINUTES = 30;

function mapRawOrderRow(
  data: Record<string, unknown>,
  fallbackPlanSlug = "",
  fallbackDurationMonths = 1
): OrderRecord {
  const plan = data.pricing_plans as { slug?: string; duration_months?: number } | null;
  const resolvedDuration = Number(
    data.duration_months ?? plan?.duration_months ?? fallbackDurationMonths ?? 1
  );
  return {
    id: String(data.id),
    user_id: String(data.user_id),
    plan_id: String(data.plan_id ?? ""),
    plan_slug: String(data.plan_slug ?? plan?.slug ?? fallbackPlanSlug),
    duration_months: Number.isFinite(resolvedDuration) && resolvedDuration >= 1 ? resolvedDuration : 1,
    order_code: Number(data.order_code),
    provider: data.provider as OrderRecord["provider"],
    amount_vnd: Number(data.amount_vnd),
    discount_vnd: Number(data.discount_vnd ?? 0),
    promo_code: data.promo_code ? String(data.promo_code) : null,
    status: data.status as OrderRecord["status"],
    checkout_intent_id: typeof data.checkout_intent_id === "string" ? data.checkout_intent_id : null,
    checkout_url: data.checkout_url ? String(data.checkout_url) : null,
    qr_code: data.qr_code ? String(data.qr_code) : null,
    webhook_event_id: data.webhook_event_id ? String(data.webhook_event_id) : null,
    paid_at: data.paid_at ? String(data.paid_at) : null,
    created_at: String(data.created_at),
  };
}

/**
 * Atomically validates pricing plan + promo code (including active 30-min pending reservations
 * to prevent concurrent max_uses bypass), allocates a collision-free order_code, and inserts
 * a `pending` order BEFORE calling the external PayOS API.
 */
export async function createCheckoutOrderAtomic(input: {
  userId: string;
  planSlug: string;
  provider: OrderRecord["provider"];
  promoCode?: string | null;
  reservationTtlMinutes?: number;
  reusePending?: boolean;
  intentId?: string;
}): Promise<CreateAtomicOrderResult> {
  const ttlMinutes = Math.max(
    5,
    Math.min(120, input.reservationTtlMinutes ?? PROMO_RESERVATION_TTL_MINUTES)
  );
  const cleanPromo = input.promoCode?.trim().toUpperCase() || null;

  if (!isSupabaseConfigured()) {
    return updateStore((draft) => {
      const plan = draft.pricing_plans.find(
        (p) => p.slug === input.planSlug && p.is_active
      );
      if (!plan) {
        return {
          ok: false,
          status: 404,
          error: "Không tìm thấy gói cước đang hoạt động.",
        };
      }

      if (input.reusePending) {
        const samePurchase = (o: OrderRecord) => o.plan_id === plan.id && o.provider === input.provider &&
          (o.promo_code ?? null) === cleanPromo;
        const sameIntent = input.intentId
          ? draft.orders.find((o) => o.user_id === input.userId && o.checkout_intent_id === input.intentId)
          : undefined;
        if (sameIntent && !samePurchase(sameIntent)) {
          return { ok: false, status: 409, error: "Yêu cầu thanh toán đã được dùng cho giao dịch khác." };
        }
        const existing = sameIntent ?? draft.orders.find((o) =>
          o.user_id === input.userId && samePurchase(o) && o.status === "pending" &&
          Date.parse(o.created_at) > Date.now() - 30 * 60_000
        );
        if (existing) return { ok: true, status: 200, order: existing };
      }
      let discountVnd = 0;
      let appliedPromo: string | null = null;

      if (cleanPromo) {
        const promo = draft.promo_codes.find(
          (c) => c.code.toUpperCase() === cleanPromo
        );
        if (!promo || !promo.is_active) {
          return {
            ok: false,
            status: 400,
            error: "Mã giảm giá không tồn tại hoặc đã ngừng áp dụng.",
          };
        }
        if (promo.expires_at && new Date(promo.expires_at).getTime() <= Date.now()) {
          return {
            ok: false,
            status: 400,
            error: "Mã giảm giá đã hết hạn sử dụng.",
          };
        }
        if (promo.max_uses != null) {
          const cutoffMs = Date.now() - ttlMinutes * 60_000;
          const activePendingCount = draft.orders.filter(
            (o) =>
              o.status === "pending" &&
              o.promo_code?.toUpperCase() === promo.code.toUpperCase() &&
              new Date(o.created_at).getTime() > cutoffMs
          ).length;
          if (promo.current_uses + activePendingCount >= promo.max_uses) {
            return {
              ok: false,
              status: 400,
              error: "Mã giảm giá đã hết lượt sử dụng.",
            };
          }
        }

        const rawDiscount = Math.round((plan.price_vnd * promo.discount_percent) / 100);
        discountVnd =
          promo.max_discount_vnd && promo.max_discount_vnd > 0
            ? Math.min(rawDiscount, promo.max_discount_vnd)
            : rawDiscount;
        appliedPromo = promo.code;
      }

      const finalAmount = Math.max(1000, plan.price_vnd - discountVnd);
      const orderCode = generateSafeOrderCode(draft.orders.map((o) => o.order_code));
      const record: OrderRecord = {
        id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        user_id: input.userId,
        plan_id: plan.id,
        plan_slug: plan.slug,
        duration_months: Math.max(1, plan.duration_months),
        order_code: orderCode,
        provider: input.provider,
        amount_vnd: finalAmount,
        discount_vnd: discountVnd,
        promo_code: appliedPromo,
        status: "pending",
        checkout_intent_id: input.intentId ?? null,
        checkout_url: null,
        qr_code: null,
        webhook_event_id: null,
        paid_at: null,
        created_at: new Date().toISOString(),
      };
      draft.orders.unshift(record);
      return { ok: true, status: 201, order: record };
    });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return {
      ok: false,
      status: 503,
      error: "Thiếu kết nối máy chủ thanh toán (SUPABASE_SERVICE_ROLE_KEY).",
    };
  }

  const { data, error } = await admin.rpc(input.reusePending ? "create_or_reuse_checkout_order" : "create_checkout_order_atomic", {
    p_user_id: input.userId,
    p_plan_slug: input.planSlug,
    p_provider: input.provider,
    p_promo_code: cleanPromo,
    p_reservation_ttl_minutes: ttlMinutes,
    ...(input.reusePending ? { p_intent_id: input.intentId ?? null } : {}),
  });

  if (error) {
    logError("payments.checkout_rpc_failed", new Error(error.message), {
      code: error.code ?? null,
    });
    return {
      ok: false,
      status: 503,
      error:
        "Hệ thống thanh toán chưa sẵn sàng. Vui lòng thử lại sau.",
    };
  }

  const payload = data as {
    ok?: boolean;
    status?: number;
    error?: string;
    order?: Record<string, unknown>;
  } | null;

  if (!payload || !payload.ok || !payload.order) {
    return {
      ok: false,
      status: Number(payload?.status ?? 400),
      error: String(payload?.error || "Không thể khởi tạo đơn hàng."),
    };
  }

  return {
    ok: true,
    status: Number(payload.status ?? 201),
    order: mapRawOrderRow(payload.order, input.planSlug),
  };
}

export async function attachOrderCheckoutDetails(params: {
  orderId: string;
  provider: OrderRecord["provider"];
  checkoutUrl: string;
  qrCode: string;
}): Promise<OrderRecord | null> {
  if (!isSupabaseConfigured()) {
    return updateStore((draft) => {
      const target = draft.orders.find((o) => o.id === params.orderId);
      if (!target) return null;
      target.provider = params.provider;
      target.checkout_url = params.checkoutUrl;
      target.qr_code = params.qrCode;
      return { ...target };
    });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return null;

  const { data, error } = await admin
    .from("orders")
    .update({
      provider: params.provider,
      checkout_url: params.checkoutUrl,
      qr_code: params.qrCode,
    })
    .eq("id", params.orderId)
    .eq("status", "pending")
    .select("*, pricing_plans(slug, duration_months)")
    .maybeSingle();

  if (error || !data) return null;
  return mapRawOrderRow(data as Record<string, unknown>);
}

export async function cancelPendingOrder(orderId: string, status: "cancelled" | "expired" = "cancelled"): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    return updateStore((draft) => {
      const target = draft.orders.find((o) => o.id === orderId && o.status === "pending");
      if (target) target.status = status;
      return Boolean(target);
    });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return false;

  const { data, error } = await admin
    .from("orders")
    .update({ status })
    .eq("id", orderId)
    .eq("status", "pending")
    .is("paid_at", null)
    .is("webhook_event_id", null)
    .select("id")
    .maybeSingle();
  return !error && Boolean(data);
}

export async function listOrders(limit = 200): Promise<OrderRecord[]> {
  if (!isSupabaseConfigured()) {
    return readStore().orders;
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return [];
  const { data } = await admin
    .from("orders")
    .select("*, pricing_plans(slug, duration_months)")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (!data) return [];
  return data.map((o) => mapRawOrderRow(o as Record<string, unknown>));
}

export async function findOrderByCodeForUser(
  orderCode: number,
  userId: string
): Promise<OrderRecord | null> {
  if (!isSupabaseConfigured()) {
    return (
      readStore().orders.find((o) => o.order_code === orderCode && o.user_id === userId) ??
      null
    );
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  const { data } = await admin
    .from("orders")
    .select("*, pricing_plans(slug, duration_months)")
    .eq("order_code", orderCode)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  return mapRawOrderRow(data as Record<string, unknown>);
}

export async function saveOrderAnalyticsConsent(
  orderCode: number,
  granted: boolean
): Promise<void> {
  if (!isSupabaseConfigured() || !Number.isFinite(orderCode) || orderCode <= 0) return;
  const admin = createSupabaseAdminClient();
  if (!admin) return;
  const { error } = await admin
    .from("orders")
    .update({ analytics_consent_granted: Boolean(granted) })
    .eq("order_code", orderCode);
  if (error && error.code !== "42703" && error.code !== "PGRST204") {
    logError("payments.save_analytics_consent_failed", new Error(error.message), {
      orderCode,
      code: error.code ?? null,
    });
  }
}

export async function fulfillPaidOrderIdempotent(params: {
  orderCode: number;
  amountVnd: number;
  eventId: string;
  reconciledExpectedAmount?: number;
}): Promise<{
  ok: boolean;
  status: number;
  code?: string;
  idempotent?: boolean;
  premiumExpiresAt?: string;
  message: string;
}> {
  if (!Number.isFinite(params.orderCode) || params.orderCode <= 0) {
    return { ok: false, status: 400, message: "Mã đơn hàng không hợp lệ." };
  }
  if (!params.eventId || params.eventId.trim().length === 0) {
    return { ok: false, status: 400, message: "Thiếu mã sự kiện webhook." };
  }

  if (!isSupabaseConfigured()) {
    return updateStore((store) => {
      const alreadyEvent = store.orders.find(
        (o) => o.webhook_event_id && o.webhook_event_id === params.eventId
      );
      if (alreadyEvent) {
        if (alreadyEvent.order_code !== params.orderCode) {
          logError(
            "payments.webhook_event_order_mismatch",
            new Error("Duplicate webhook_event_id received for a different order_code"),
            { incomingOrderCode: params.orderCode }
          );
          return {
            ok: false,
            status: 409,
            code: "WEBHOOK_EVENT_ORDER_MISMATCH",
            message: "Mã sự kiện webhook đã gắn cho đơn hàng khác, cần đối soát thủ công.",
          };
        }
        const existingProfile = store.profiles.find((p) => p.id === alreadyEvent.user_id);
        return {
          ok: true,
          status: 200,
          idempotent: true,
          premiumExpiresAt: existingProfile?.premium_expires_at ?? undefined,
          message: "Webhook đã được xử lý trước đó (idempotent).",
        };
      }

      const order = store.orders.find((o) => o.order_code === params.orderCode);
      if (!order) {
        return { ok: false, status: 404, message: "Không tìm thấy đơn hàng." };
      }

      if (order.status === "paid") {
        const existingProfile = store.profiles.find((p) => p.id === order.user_id);
        return {
          ok: true,
          status: 200,
          idempotent: true,
          premiumExpiresAt: existingProfile?.premium_expires_at ?? undefined,
          message: "Đơn hàng đã thanh toán trước đó (idempotent).",
        };
      }

      if (order.status !== "pending") {
        return {
          ok: false,
          status: 409,
          message: `Đơn hàng đang ở trạng thái ${order.status}, không thể tự động kích hoạt.`,
        };
      }

      if (!Number.isFinite(params.amountVnd) || params.amountVnd <= 0 || params.amountVnd < order.amount_vnd) {
        return { ok: false, status: 400, message: "Số tiền thanh toán không khớp đơn hàng." };
      }

      const profile = store.profiles.find((p) => p.id === order.user_id);
      if (!profile) {
        return {
          ok: false,
          status: 500,
          message: "Không tìm thấy hồ sơ người mua để kích hoạt Premium.",
        };
      }

      const now = new Date();
      order.status = "paid";
      order.webhook_event_id = params.eventId;
      order.paid_at = now.toISOString();

      if (order.promo_code) {
        const codeObj = store.promo_codes.find(
          (c) => c.code.toUpperCase() === order.promo_code!.toUpperCase()
        );
        if (codeObj) codeObj.current_uses += 1;
      }

      let newExpiryDate = new Date(
        computeExtendedPremiumExpiry(
          profile.premium_expires_at,
          Math.max(1, order.duration_months),
          now
        )
      );

      const ref = store.referrals.find(
        (r) => r.referred_user_id === order.user_id && r.status === "signed_up"
      );
      if (ref) {
        ref.status = "converted_premium";
        ref.converted_at = now.toISOString();

        const refCfg = {
          ...DEFAULT_REFERRAL_CONFIG,
          ...(store.site_settings?.referral ?? {}),
        };
        if (refCfg.isEnabled) {
          const referredDays = Math.max(0, Math.min(90, Number(refCfg.referredBonusDays ?? 0)));
          const referrerDays = Math.max(0, Math.min(90, Number(refCfg.referrerBonusDays ?? 0)));

          if (referredDays > 0) {
            newExpiryDate = new Date(newExpiryDate.getTime() + referredDays * 86_400_000);
          }
          if (referrerDays > 0 && ref.referrer_id !== order.user_id) {
            const referrerProfile = store.profiles.find((p) => p.id === ref.referrer_id);
            if (referrerProfile) {
              const refBaseMs =
                referrerProfile.premium_expires_at &&
                new Date(referrerProfile.premium_expires_at).getTime() > now.getTime()
                  ? new Date(referrerProfile.premium_expires_at).getTime()
                  : now.getTime();
              referrerProfile.premium_expires_at = new Date(
                refBaseMs + referrerDays * 86_400_000
              ).toISOString();
            }
          }
        }
      }

      const newExpiry = newExpiryDate.toISOString();
      profile.premium_expires_at = newExpiry;

      return {
        ok: true,
        status: 200,
        idempotent: false,
        premiumExpiresAt: newExpiry,
        message: "Đã xác nhận thanh toán và kích hoạt Premium thành công.",
      };
    });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { ok: false, status: 500, message: "Thiếu kết nối Supabase Service Role." };
  }

  // Single ACID PostgreSQL transaction: order paid + promo increment + Premium expiry + referral bonus
  const { data, error } = await admin.rpc(params.reconciledExpectedAmount !== undefined ? "fulfill_reconciled_payos_order" : "fulfill_paid_order_atomic", {
    p_order_code: params.orderCode,
    p_amount_vnd: Math.round(params.amountVnd),
    p_event_id: params.eventId.trim(),
    ...(params.reconciledExpectedAmount !== undefined ? { p_expected_amount: params.reconciledExpectedAmount } : {}),
  });

  if (error) {
    logError("payments.webhook_rpc_failed", new Error(error.message), {
      code: error.code ?? null,
    });
    return {
      ok: false,
      status: 500,
      message:
        "Lỗi giao dịch cơ sở dữ liệu khi kích hoạt Premium (vui lòng kiểm tra migration 0008_payments_ai_safety.sql).",
    };
  }

  const payload = data as {
    ok?: boolean;
    status?: number;
    code?: string;
    idempotent?: boolean;
    premium_expires_at?: string | null;
    message?: string;
  } | null;

  if (!payload) {
    return {
      ok: false,
      status: 500,
      message: "Phản hồi giao dịch thanh toán không hợp lệ.",
    };
  }

  if (payload.code === "WEBHOOK_EVENT_ORDER_MISMATCH") {
    logError(
      "payments.webhook_event_order_mismatch",
      new Error("Duplicate webhook_event_id received for a different order_code"),
      { incomingOrderCode: params.orderCode }
    );
  }

  return {
    ok: Boolean(payload.ok),
    status: Number(payload.status ?? (payload.ok ? 200 : 500)),
    ...(payload.code ? { code: String(payload.code) } : {}),
    idempotent: Boolean(payload.idempotent),
    premiumExpiresAt:
      payload.ok && payload.premium_expires_at
        ? String(payload.premium_expires_at)
        : undefined,
    message: String(
      payload.message ||
        (payload.ok
          ? "Đã xác nhận thanh toán và kích hoạt Premium thành công."
          : "Không thể xác nhận thanh toán.")
    ),
  };
}

// =============================================================================
// 7. AI USAGE LOGS & ZERO-TOCTOU QUOTA RESERVATIONS
// =============================================================================
const guestMemoryLogs: AiUsageLog[] = [];
const STALE_RESERVATION_MS = 3 * 60 * 1000;

export function inferQuotaBucketFromFeature(feature: string): string {
  if (feature === "onie:roast_writing" || feature === "onie:roast_speaking") {
    return "onie_roast";
  }
  if (
    feature === "writing:evaluate" ||
    feature === "writing:cbt_submit"
  ) {
    return "writing_eval";
  }
  if (
    feature === "speaking:evaluate" ||
    feature === "speaking:cbt_submit" ||
    feature === "speaking:pilot-feedback"
  ) {
    return "speaking_eval";
  }
  if (feature.startsWith("tool:") || feature === "speaking:cbt_revise") return "general_tool";
  if (feature.endsWith(":generate") || feature === "writing:task2_guide") return "generator";
  if (feature === "conversation:reply") return "conversation";
  if (feature === "mentor:chat") return "mentor";
  if (feature === "pronunciation:check") return "pronunciation";
  if (feature === "writing:exercise_check" || feature === "writing:cbt_revise") {
    return "writing_exercise";
  }
  if (
    feature === "flashcard:autofill" ||
    feature === "flashcard:keyword" ||
    feature === "flashcard:sentence"
  ) {
    return "flashcard_autofill";
  }
  return feature;
}

export function normalizeAiActorKey(actorOrUserId: string): string {
  if (actorOrUserId.startsWith("u:") || actorOrUserId.startsWith("ip:")) {
    return actorOrUserId;
  }
  return isValidUuid(actorOrUserId) ? `u:${actorOrUserId}` : actorOrUserId;
}

function isActiveBillableLog(log: AiUsageLog, nowMs: number): boolean {
  if (log.cached) return false;
  const st = log.status ?? "completed";
  if (st === "released") return false;
  if (st === "reserved") {
    return nowMs - new Date(log.created_at).getTime() < STALE_RESERVATION_MS;
  }
  return true;
}

export async function reserveAiQuotaRecord(params: {
  actorKey: string;
  userId: string | null;
  quotaBucket: string;
  feature: string;
  skill?: string | null;
  model: string;
  limit: number | null;
  windowStartIso: string;
}): Promise<{
  allowed: boolean;
  used: number;
  remaining: number | null;
  reservationId: string | null;
  error?: string;
}> {
  const actorKey = normalizeAiActorKey(params.actorKey);
  const now = new Date();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();

  if (!isSupabaseConfigured()) {
    // Synchronous updateStore serializes concurrent Promise.all reservations in Node/tests
    return updateStore((store) => {
      const activeCount = store.ai_usage_logs.filter((l) => {
        const logActor = l.actor_key ?? normalizeAiActorKey(l.user_id);
        const logBucket = l.quota_bucket ?? inferQuotaBucketFromFeature(l.feature);
        if (logActor !== actorKey && l.user_id !== params.userId) return false;
        if (logBucket !== params.quotaBucket) return false;
        if (l.created_at < params.windowStartIso) return false;
        return isActiveBillableLog(l, nowMs);
      }).length;

      if (params.limit !== null && activeCount >= params.limit) {
        return {
          allowed: false,
          used: activeCount,
          remaining: 0,
          reservationId: null,
        };
      }

      const reservationId = `ai-res-${nowMs}-${Math.random().toString(36).slice(2, 8)}`;
      store.ai_usage_logs.unshift({
        id: reservationId,
        user_id: params.userId ?? actorKey,
        actor_key: actorKey,
        quota_bucket: params.quotaBucket,
        feature: params.feature,
        skill: params.skill ?? null,
        model: params.model,
        prompt_tokens: 0,
        completion_tokens: 0,
        total_tokens: 0,
        estimated_cost_usd: 0,
        cached: false,
        latency_ms: 0,
        status: "reserved",
        created_at: nowIso,
      });
      if (store.ai_usage_logs.length > 2000) {
        store.ai_usage_logs = store.ai_usage_logs.slice(0, 2000);
      }

      const nextUsed = activeCount + 1;
      return {
        allowed: true,
        used: nextUsed,
        remaining: params.limit === null ? null : Math.max(0, params.limit - nextUsed),
        reservationId,
      };
    });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return {
      allowed: false,
      used: 0,
      remaining: 0,
      reservationId: null,
      error: "Thiếu cấu hình máy chủ Supabase Service Role cho hạn mức AI.",
    };
  }

  const validUserId = params.userId && isValidUuid(params.userId) ? params.userId : null;
  const { data, error } = await admin.rpc("reserve_ai_quota_atomic", {
    p_actor_key: actorKey,
    p_user_id: validUserId,
    p_quota_bucket: params.quotaBucket,
    p_feature: params.feature,
    p_skill: params.skill ?? null,
    p_model: params.model,
    p_limit: params.limit,
    p_window_start: params.windowStartIso,
    p_stale_minutes: 3,
  });

  if (error) {
    logError("ai.quota_reserve_rpc_failed", new Error(error.message), {
      code: error.code ?? null,
    });
    return {
      allowed: false,
      used: 0,
      remaining: 0,
      reservationId: null,
      error:
        "Hệ thống hạn mức AI tạm thời gián đoạn (vui lòng kiểm tra migration 0008_payments_ai_safety.sql).",
    };
  }

  const payload = data as {
    allowed?: boolean;
    used?: number;
    remaining?: number | null;
    reservation_id?: string | null;
  } | null;

  return {
    allowed: Boolean(payload?.allowed),
    used: Number(payload?.used ?? 0),
    remaining:
      payload?.remaining === null || payload?.remaining === undefined
        ? null
        : Number(payload.remaining),
    reservationId: payload?.reservation_id ? String(payload.reservation_id) : null,
  };
}

export async function finalizeAiQuotaRecord(params: {
  reservationId: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  cached: boolean;
  latencyMs: number;
}): Promise<void> {
  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      const target = store.ai_usage_logs.find((l) => l.id === params.reservationId);
      if (target?.status !== "reserved") return;
      target.model = params.model;
      target.prompt_tokens = params.promptTokens;
      target.completion_tokens = params.completionTokens;
      target.total_tokens = params.totalTokens;
      target.estimated_cost_usd = params.estimatedCostUsd;
      target.cached = params.cached;
      target.latency_ms = params.latencyMs;
      target.status = "completed";
    });
    return;
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return;

  const { error } = await admin
    .from("ai_usage_logs")
    .update({
      model: params.model,
      prompt_tokens: params.promptTokens,
      completion_tokens: params.completionTokens,
      total_tokens: params.totalTokens,
      estimated_cost_usd: params.estimatedCostUsd,
      cached: params.cached,
      latency_ms: params.latencyMs,
      status: "completed",
    })
    .eq("id", params.reservationId)
    .eq("status", "reserved");
  if (error) logError("ai.quota_finalize_failed", new Error(error.message), { code: error.code });
}

export async function releaseAiQuotaRecord(
  reservationId: string | null | undefined,
  latencyMs = 0
): Promise<void> {
  if (!reservationId) return;

  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      const target = store.ai_usage_logs.find((l) => l.id === reservationId);
      if (target?.status === "reserved") {
        target.status = "released";
        target.latency_ms = latencyMs;
      }
    });
    return;
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return;

  const { error } = await admin
    .from("ai_usage_logs")
    .update({
      status: "released",
      latency_ms: latencyMs,
    })
    .eq("id", reservationId)
    .eq("status", "reserved");
  if (error) logError("ai.quota_release_failed", new Error(error.message), { code: error.code });
}

export async function getDailyAiCostUsdSince(sinceIso: string): Promise<number> {
  if (!isSupabaseConfigured()) {
    return readStore()
      .ai_usage_logs.filter(
        (l) =>
          l.created_at >= sinceIso &&
          !l.cached &&
          (l.status ?? "completed") === "completed"
      )
      .reduce((sum, l) => sum + Number(l.estimated_cost_usd ?? 0), 0);
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return process.env.NODE_ENV === "production" ? Number.POSITIVE_INFINITY : 0;
  }

  // Prefer server-side SQL aggregate RPC (migration 0014) to avoid PostgREST 1,000-row cap
  const rpcRes = await admin.rpc("get_daily_ai_spend_usd", { p_since: sinceIso });
  if (!rpcRes.error && rpcRes.data !== null && rpcRes.data !== undefined) {
    const parsed = Number(rpcRes.data);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }

  // Fallback for environments before migration 0014 is applied
  const { data, error } = await admin
    .from("ai_usage_logs")
    .select("estimated_cost_usd")
    .gte("created_at", sinceIso)
    .eq("cached", false)
    .eq("status", "completed")
    .limit(5000);

  if (error || !data) {
    return process.env.NODE_ENV === "production" ? Number.POSITIVE_INFINITY : 0;
  }
  return data.reduce((sum, row) => sum + Number(row.estimated_cost_usd ?? 0), 0);
}

export async function insertAiUsageLog(entry: Omit<AiUsageLog, "id" | "created_at">): Promise<void> {
  const nowIso = new Date().toISOString();
  const actorKey = entry.actor_key ?? normalizeAiActorKey(entry.user_id);
  const quotaBucket = entry.quota_bucket ?? inferQuotaBucketFromFeature(entry.feature);
  const status = entry.status ?? "completed";

  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      store.ai_usage_logs.unshift({
        ...entry,
        actor_key: actorKey,
        quota_bucket: quotaBucket,
        status,
        id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        created_at: nowIso,
      });
      if (store.ai_usage_logs.length > 2000) {
        store.ai_usage_logs = store.ai_usage_logs.slice(0, 2000);
      }
    });
    return;
  }

  if (!isValidUuid(entry.user_id)) {
    guestMemoryLogs.unshift({
      ...entry,
      actor_key: actorKey,
      quota_bucket: quotaBucket,
      status,
      id: `ai-guest-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      created_at: nowIso,
    });
    if (guestMemoryLogs.length > 1000) guestMemoryLogs.length = 1000;
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return;
  const { error } = await admin.from("ai_usage_logs").insert({
    user_id: isValidUuid(entry.user_id) ? entry.user_id : null,
    actor_key: actorKey,
    quota_bucket: quotaBucket,
    feature: entry.feature,
    skill: entry.skill ?? null,
    model: entry.model,
    prompt_tokens: entry.prompt_tokens,
    completion_tokens: entry.completion_tokens,
    total_tokens: entry.total_tokens,
    estimated_cost_usd: entry.estimated_cost_usd,
    cached: entry.cached,
    latency_ms: entry.latency_ms,
    status,
  });

  if (error && error.code !== "42703") {
    logError("ai.cost_log_failed", new Error(error.message), { feature: entry.feature, code: error.code });
  }
  // Backward-compatible fallback if migration 0008 columns aren't applied yet
  if (error?.code === "42703") {
    await admin.from("ai_usage_logs").insert({
      user_id: isValidUuid(entry.user_id) ? entry.user_id : null,
      feature: entry.feature,
      skill: entry.skill ?? null,
      model: entry.model,
      prompt_tokens: entry.prompt_tokens,
      completion_tokens: entry.completion_tokens,
      total_tokens: entry.total_tokens,
      estimated_cost_usd: entry.estimated_cost_usd,
      cached: entry.cached,
      latency_ms: entry.latency_ms,
    });
  }
}

export async function listAiUsageLogs(limit = 100): Promise<AiUsageLog[]> {
  if (!isSupabaseConfigured()) {
    return readStore()
      .ai_usage_logs.filter((l) => (l.status ?? "completed") !== "released")
      .slice(0, limit);
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return [];
  const { data } = await admin
    .from("ai_usage_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (!data) return [];
  return data
    .filter((r) => (r.status ?? "completed") !== "released")
    .map((r) => ({
      id: String(r.id),
      user_id: r.user_id ? String(r.user_id) : String(r.actor_key ?? "guest"),
      actor_key: r.actor_key ? String(r.actor_key) : null,
      quota_bucket: r.quota_bucket ? String(r.quota_bucket) : null,
      feature: String(r.feature),
      skill: r.skill ? String(r.skill) : null,
      model: String(r.model),
      prompt_tokens: Number(r.prompt_tokens ?? 0),
      completion_tokens: Number(r.completion_tokens ?? 0),
      total_tokens: Number(r.total_tokens ?? 0),
      estimated_cost_usd: Number(r.estimated_cost_usd ?? 0),
      cached: Boolean(r.cached),
      latency_ms: Number(r.latency_ms ?? 0),
      status: (r.status as AiUsageLog["status"]) ?? "completed",
      created_at: String(r.created_at),
    }));
}

export async function getUserAiUsageLogsSince(
  actorId: string,
  sinceIso: string
): Promise<Pick<AiUsageLog, "feature" | "quota_bucket" | "created_at">[]> {
  const actorKey = normalizeAiActorKey(actorId);
  const nowMs = Date.now();

  if (!isSupabaseConfigured()) {
    return readStore()
      .ai_usage_logs.filter((l) => {
        const logActor = l.actor_key ?? normalizeAiActorKey(l.user_id);
        if (logActor !== actorKey && l.user_id !== actorId) return false;
        if (l.created_at < sinceIso) return false;
        return isActiveBillableLog(l, nowMs);
      })
      .map((l) => ({
        feature: l.feature,
        quota_bucket: l.quota_bucket ?? inferQuotaBucketFromFeature(l.feature),
        created_at: l.created_at,
      }));
  }

  const admin = createSupabaseAdminClient();
  const sb = admin ?? (await createSupabaseServerClient());
  if (!sb) {
    if (!isValidUuid(actorId)) {
      return guestMemoryLogs
        .filter((l) => {
          const logActor = l.actor_key ?? normalizeAiActorKey(l.user_id);
          return (
            (logActor === actorKey || l.user_id === actorId) &&
            l.created_at >= sinceIso &&
            isActiveBillableLog(l, nowMs)
          );
        })
        .map((l) => ({
          feature: l.feature,
          quota_bucket: l.quota_bucket ?? inferQuotaBucketFromFeature(l.feature),
          created_at: l.created_at,
        }));
    }
    return [];
  }

  let query = sb
    .from("ai_usage_logs")
    .select("feature, quota_bucket, status, cached, created_at")
    .eq("cached", false)
    .in("status", ["completed", "reserved"])
    .gte("created_at", sinceIso);

  if (isValidUuid(actorId)) {
    query = query.or(`actor_key.eq.${actorKey},user_id.eq.${actorId}`);
  } else {
    query = query.eq("actor_key", actorKey);
  }

  const { data, error } = await query;

  if (error?.code === "42703") {
    // Graceful read fallback before migration 0008 is applied
    if (!isValidUuid(actorId)) {
      return guestMemoryLogs
        .filter((l) => l.user_id === actorId && l.created_at >= sinceIso && !l.cached)
        .map((l) => ({
          feature: l.feature,
          quota_bucket: inferQuotaBucketFromFeature(l.feature),
          created_at: l.created_at,
        }));
    }
    const legacy = await sb
      .from("ai_usage_logs")
      .select("feature, cached, created_at")
      .eq("user_id", actorId)
      .eq("cached", false)
      .gte("created_at", sinceIso);
    return (legacy.data ?? []).map((r) => ({
      feature: String(r.feature),
      quota_bucket: inferQuotaBucketFromFeature(String(r.feature)),
      created_at: String(r.created_at),
    }));
  }

  return (data ?? [])
    .filter((r) => {
      if (r.status === "reserved") {
        return nowMs - new Date(String(r.created_at)).getTime() < STALE_RESERVATION_MS;
      }
      return true;
    })
    .map((r) => ({
      feature: String(r.feature),
      quota_bucket: r.quota_bucket
        ? String(r.quota_bucket)
        : inferQuotaBucketFromFeature(String(r.feature)),
      created_at: String(r.created_at),
    }));
}

// =============================================================================
// 8. WRITING & SPEAKING SUBMISSIONS (PRIVATE BY DEFAULT)
// =============================================================================
export interface WritingSubmissionInput {
  userId: string | null;
  taskType: "academic_t1" | "general_t1" | "task_2";
  promptText: string;
  chartImageName?: string | null;
  essayText: string;
  wordCount: number;
  evaluation: WritingEvaluation;
  submissionId?: string | null;
}

function mapWritingRow(data: Record<string, unknown>): WritingSubmission {
  return {
    id: String(data.id),
    user_id: String(data.user_id),
    task_type: data.task_type as WritingSubmission["task_type"],
    prompt_text: String(data.prompt_text),
    chart_image_name: data.chart_image_url ? String(data.chart_image_url) : null,
    essay_text: String(data.essay_text),
    word_count: Number(data.word_count),
    overall_band: Number(data.overall_band),
    evaluation: data.evaluation_json as WritingEvaluation,
    is_public: Boolean(data.is_public),
    submission_id: data.submission_id ? String(data.submission_id) : null,
    created_at: String(data.created_at),
  };
}

export async function findWritingSubmissionsBySubmissionId(
  userId: string | null,
  submissionId: string
): Promise<WritingSubmission[]> {
  const cleanId = submissionId.trim();
  if (!cleanId) return [];
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return readStore().writing_submissions.filter(
      (s) => s.user_id === uid && s.submission_id === cleanId
    );
  }
  if (!isValidUuid(userId)) return [];
  const sb = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!sb) return [];
  const { data, error } = await sb
    .from("writing_submissions")
    .select("*")
    .eq("user_id", userId)
    .eq("submission_id", cleanId);
  if (error || !data) return [];
  return data.map((row) => mapWritingRow(row as Record<string, unknown>));
}

export async function saveWritingSubmission(input: WritingSubmissionInput): Promise<WritingSubmission> {
  const [row] = await saveWritingSubmissions([input]);
  return row;
}

// One INSERT for both tasks prevents a partial history entry if either row fails.
export async function saveWritingSubmissions(inputs: WritingSubmissionInput[]): Promise<WritingSubmission[]> {
  const userId = inputs[0]?.userId;
  if (!inputs.length || inputs.some(input => input.userId !== userId)) {
    throw new Error("Invalid writing submission batch");
  }
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    const batchSubmissionId = inputs[0]?.submissionId?.trim() || null;
    const saved = updateStore((store) => {
      if (batchSubmissionId) {
        const existing = store.writing_submissions.filter(
          (s) => s.user_id === uid && s.submission_id === batchSubmissionId
        );
        if (existing.length > 0) return existing;
      }
      const records = inputs.map(input => ({
        id: crypto.randomUUID(),
        user_id: uid,
        task_type: input.taskType,
        prompt_text: input.promptText,
        chart_image_name: input.chartImageName ?? null,
        chart_image_url:
          input.chartImageName && /^(https?:\/\/|\/)/.test(input.chartImageName)
            ? input.chartImageName
            : null,
        essay_text: input.essayText,
        word_count: input.wordCount,
        overall_band: input.evaluation.overallBand,
        evaluation: input.evaluation,
        is_public: false,
        submission_id: input.submissionId?.trim() || null,
        created_at: new Date().toISOString(),
      }));
      store.writing_submissions.unshift(...records);
      return records;
    });
    await bumpUserStreak(uid, getVietnamDateString()).catch((err) =>
      logError("writing.streak_failed", err)
    );
    return saved;
  }

  if (!isValidUuid(userId)) throw new Error("Invalid writing user");
  const sb = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!sb) throw new Error("Writing storage unavailable");

  const batchSubmissionId = inputs[0]?.submissionId?.trim() || null;
  const insertPayloads = inputs.map((input) => ({
    user_id: userId,
    task_type: input.taskType,
    prompt_text: input.promptText,
    chart_image_url: input.chartImageName ?? null,
    essay_text: input.essayText,
    word_count: input.wordCount,
    overall_band: input.evaluation.overallBand,
    criteria_scores: input.evaluation.criteria,
    evaluation_json: input.evaluation,
    is_public: false,
    ...(input.submissionId?.trim() ? { submission_id: input.submissionId.trim() } : {}),
  }));

  const { data: rows, error } = await sb
    .from("writing_submissions")
    .insert(insertPayloads)
    .select("*");

  if (error) {
    if (error.code === "23505" && batchSubmissionId) {
      const existing = await findWritingSubmissionsBySubmissionId(userId, batchSubmissionId);
      if (existing.length > 0) return existing;
    }
    throw error;
  }
  if (rows?.length !== inputs.length || rows.some(row => !isValidUuid(row.id))) {
    throw new Error("Unconfirmed writing submission");
  }
  await bumpUserStreak(userId, getVietnamDateString()).catch(err => logError("writing.streak_failed", err));
  return rows.map((data) => mapWritingRow(data as Record<string, unknown>));
}

export async function getUserWritingSubmissions(
  userId: string | null,
  isAdmin = false
): Promise<WritingSubmission[]> {
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return readStore().writing_submissions.filter(
      (s) => s.user_id === uid || isAdmin
    );
  }
  if (!isValidUuid(userId)) return [];
  const sb = await createSupabaseServerClient();
  if (!sb) return [];

  let query = sb
    .from("writing_submissions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);
  if (!isAdmin) {
    query = query.eq("user_id", userId);
  }
  const { data } = await query;
  if (!data) return [];

  return data.map((d) => ({
    id: String(d.id),
    user_id: String(d.user_id),
    task_type: d.task_type as WritingSubmission["task_type"],
    prompt_text: String(d.prompt_text),
    chart_image_name: d.chart_image_url ? String(d.chart_image_url) : null,
    essay_text: String(d.essay_text),
    word_count: Number(d.word_count),
    overall_band: Number(d.overall_band),
    evaluation: d.evaluation_json as WritingEvaluation,
    is_public: Boolean(d.is_public),
    created_at: String(d.created_at),
  }));
}

export async function toggleWritingSubmissionPrivacy(
  id: string,
  userId: string | null,
  isAdmin: boolean,
  isPublic: boolean
): Promise<WritingSubmission | null> {
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return updateStore((store) => {
      const target = store.writing_submissions.find(
        (s) => s.id === id && (s.user_id === uid || isAdmin)
      );
      if (!target) return null;
      target.is_public = isPublic;
      return target;
    });
  }
  if (!isValidUuid(userId) || !isValidUuid(id)) return null;
  const sb = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!sb) return null;

  let query = sb
    .from("writing_submissions")
    .update({ is_public: isPublic })
    .eq("id", id);
  if (!isAdmin) {
    query = query.eq("user_id", userId);
  }
  const { data } = await query.select("*").maybeSingle();
  if (!data) return null;
  return {
    id: String(data.id),
    user_id: String(data.user_id),
    task_type: data.task_type as WritingSubmission["task_type"],
    prompt_text: String(data.prompt_text),
    chart_image_name: data.chart_image_url ? String(data.chart_image_url) : null,
    essay_text: String(data.essay_text),
    word_count: Number(data.word_count),
    overall_band: Number(data.overall_band),
    evaluation: data.evaluation_json as WritingEvaluation,
    is_public: Boolean(data.is_public),
    created_at: String(data.created_at),
  };
}

function mapSpeakingRow(data: Record<string, unknown>): SpeakingSubmission {
  return {
    id: String(data.id),
    user_id: String(data.user_id),
    part: data.part as SpeakingSubmission["part"],
    prompt_text: String(data.prompt_text),
    audio_duration_sec: Number(data.audio_duration_sec),
    transcript: String(data.transcript),
    overall_band: Number(data.overall_band),
    evaluation: data.evaluation_json as SpeakingEvaluation,
    is_public: Boolean(data.is_public),
    submission_id: data.submission_id ? String(data.submission_id) : null,
    created_at: String(data.created_at),
  };
}

export async function findSpeakingSubmissionBySubmissionId(
  userId: string | null,
  submissionId: string
): Promise<SpeakingSubmission | null> {
  const cleanId = submissionId.trim();
  if (!cleanId) return null;
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return (
      readStore().speaking_submissions.find(
        (s) => s.user_id === uid && s.submission_id === cleanId
      ) ?? null
    );
  }
  if (!isValidUuid(userId)) return null;
  const sb = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!sb) return null;
  const { data, error } = await sb
    .from("speaking_submissions")
    .select("*")
    .eq("user_id", userId)
    .eq("submission_id", cleanId)
    .maybeSingle();
  if (error || !data) return null;
  return mapSpeakingRow(data as Record<string, unknown>);
}

export async function saveSpeakingSubmission(input: {
  userId: string | null;
  part: "part_1" | "part_2" | "part_3";
  promptText: string;
  durationSec: number;
  evaluation: SpeakingEvaluation;
  submissionId?: string | null;
}): Promise<SpeakingSubmission> {
  const cleanSubId = input.submissionId?.trim() || null;
  if (!isSupabaseConfigured()) {
    const uid = input.userId ?? "demo-free-001";
    const saved = updateStore((store) => {
      if (cleanSubId) {
        const existing = store.speaking_submissions.find(
          (s) => s.user_id === uid && s.submission_id === cleanSubId
        );
        if (existing) return existing;
      }
      const rec: SpeakingSubmission = {
        id: crypto.randomUUID(),
        user_id: uid,
        part: input.part,
        prompt_text: input.promptText,
        audio_duration_sec: input.durationSec,
        transcript: input.evaluation.transcript,
        overall_band: input.evaluation.overallBand,
        evaluation: input.evaluation,
        is_public: false,
        submission_id: cleanSubId,
        created_at: new Date().toISOString(),
      };
      store.speaking_submissions.unshift(rec);
      return rec;
    });
    await bumpUserStreak(uid, getVietnamDateString()).catch((err) =>
      logError("speaking.streak_failed", err)
    );
    return saved;
  }

  if (!isValidUuid(input.userId)) throw new Error("Invalid speaking user");
  const sb = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!sb) throw new Error("Speaking storage unavailable");

  const { data, error } = await sb
    .from("speaking_submissions")
    .insert({
      user_id: input.userId,
      part: input.part,
      prompt_text: input.promptText,
      audio_duration_sec: Math.min(180, Math.round(input.durationSec)),
      transcript: input.evaluation.transcript,
      overall_band: input.evaluation.overallBand,
      criteria_scores: input.evaluation.criteria,
      evaluation_json: input.evaluation,
      is_public: false,
      ...(cleanSubId ? { submission_id: cleanSubId } : {}),
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505" && cleanSubId) {
      const existing = await findSpeakingSubmissionBySubmissionId(input.userId, cleanSubId);
      if (existing) return existing;
    }
    throw error;
  }
  if (!isValidUuid(data?.id)) throw new Error("Unconfirmed speaking submission");
  await bumpUserStreak(input.userId, getVietnamDateString()).catch(err => logError("speaking.streak_failed", err));
  return mapSpeakingRow(data as Record<string, unknown>);
}

function mapFlashcardDbRow(
  c: Record<string, unknown>,
  resolvedUserId: string
): FlashcardItem {
  const repetitions = Number(c.repetitions ?? 0);
  const rawState = Number(c.fsrs_state ?? (repetitions > 0 ? 2 : 0));
  const fsrsState = (rawState >= 0 && rawState <= 3 ? rawState : 0) as 0 | 1 | 2 | 3;
  const rawMastery = Number(
    c.mastery_level ?? (repetitions >= 4 ? 4 : repetitions >= 3 ? 3 : repetitions >= 1 ? 2 : 1)
  );
  const masteryLevel = (rawMastery >= 1 && rawMastery <= 4 ? rawMastery : 1) as 1 | 2 | 3 | 4;
  const lapses = Number(c.fsrs_lapses ?? 0);
  const rawDistractors = Array.isArray(c.distractors)
    ? c.distractors.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];

  return {
    id: String(c.id),
    set_id: String(c.set_id),
    user_id: resolvedUserId,
    term: String(c.term),
    phonetic: String(c.phonetic ?? ""),
    part_of_speech: String(c.part_of_speech ?? ""),
    definition_vi: String(c.definition_vi),
    definition_en: String(c.definition_en ?? ""),
    example_sentence: String(c.example_sentence ?? ""),
    ease_factor: Number(c.ease_factor ?? 2.5),
    interval_days: Number(c.interval_days ?? 0),
    repetitions,
    next_review_at: String(c.next_review_at),
    created_at: String(c.created_at),
    fsrs_state: fsrsState,
    fsrs_stability: Number(c.fsrs_stability ?? 0),
    fsrs_difficulty: Number(c.fsrs_difficulty ?? 0),
    fsrs_elapsed_days: Number(c.fsrs_elapsed_days ?? 0),
    fsrs_scheduled_days: Number(c.fsrs_scheduled_days ?? c.interval_days ?? 0),
    fsrs_lapses: lapses,
    last_review_at: c.last_review_at ? String(c.last_review_at) : null,
    mastery_level: masteryLevel,
    distractors: rawDistractors,
    audio_url: String(c.audio_url ?? ""),
    keyword_cue: String(c.keyword_cue ?? ""),
    keyword_story: String(c.keyword_story ?? ""),
    user_mnemonic: String(c.user_mnemonic ?? ""),
    source_ref: String(c.source_ref ?? ""),
    is_leech: typeof c.is_leech === "boolean" ? c.is_leech : lapses >= 3,
  };
}

// =============================================================================
// 9. FLASHCARDS (VocabLoop FSRS + Legacy SM-2 compatible)
// =============================================================================
export async function getFlashcardsForUser(userId: string | null): Promise<{
  sets: FlashcardSet[];
  cards: FlashcardItem[];
}> {
  if (!isSupabaseConfigured()) {
    const store = readStore();
    const uid = userId ?? "demo-free-001";
    const sets = store.flashcard_sets
      .filter((s) => s.user_id === uid || s.is_public)
      .map((s) => ({
        ...s,
        user_id: s.user_id === uid ? s.user_id : "public",
      }));
    const allowedSetIds = new Set(sets.map((s) => s.id));
    const cards = store.flashcards
      .filter((c) => c.user_id === uid || allowedSetIds.has(c.set_id))
      .map((c) =>
        mapFlashcardDbRow(
          c as unknown as Record<string, unknown>,
          c.user_id === uid ? c.user_id : "public"
        )
      );
    return { sets, cards };
  }

  const sb = await createSupabaseServerClient();
  if (!sb) return { sets: [], cards: [] };

  const hasValidUser = isValidUuid(userId);
  let setQuery = sb
    .from("flashcard_sets")
    .select("*")
    .order("created_at", { ascending: false });

  if (hasValidUser) {
    setQuery = setQuery.or(`user_id.eq.${userId},is_public.eq.true`);
  } else {
    setQuery = setQuery.eq("is_public", true);
  }

  const { data: setRows } = await setQuery;

  const sets: FlashcardSet[] = (setRows ?? []).map((s) => {
    const ownerId = String(s.user_id);
    return {
      id: String(s.id),
      user_id: hasValidUser && ownerId === userId ? ownerId : "public",
      title: String(s.title),
      description: String(s.description ?? ""),
      is_public: Boolean(s.is_public),
      created_at: String(s.created_at),
    };
  });

  const allowedSetIds = sets.map((s) => s.id);
  let cardRows: Record<string, unknown>[] = [];
  if (allowedSetIds.length > 0 || hasValidUser) {
    let cardQuery = sb
      .from("flashcards")
      .select("*")
      .order("created_at", { ascending: false });

    if (hasValidUser && allowedSetIds.length > 0) {
      cardQuery = cardQuery.or(
        `user_id.eq.${userId},set_id.in.(${allowedSetIds.join(",")})`
      );
    } else if (hasValidUser) {
      cardQuery = cardQuery.eq("user_id", userId);
    } else {
      cardQuery = cardQuery.in("set_id", allowedSetIds);
    }

    const { data } = await cardQuery;
    cardRows = (data ?? []) as Record<string, unknown>[];
  }

  const allowedSetIdSet = new Set(allowedSetIds);
  const cards: FlashcardItem[] = cardRows
    .filter((c) => {
      const ownerId = String(c.user_id);
      return (hasValidUser && ownerId === userId) || allowedSetIdSet.has(String(c.set_id));
    })
    .map((c) => {
      const ownerId = String(c.user_id);
      return mapFlashcardDbRow(
        c,
        hasValidUser && ownerId === userId ? ownerId : "public"
      );
    });

  return { sets, cards };
}

export async function createFlashcardItem(
  userId: string | null,
  data: {
    term: string;
    phonetic: string;
    part_of_speech: string;
    definition_vi: string;
    definition_en: string;
    example_sentence: string;
    source_ref?: string;
    audio_url?: string;
    set_id?: string;
    new_set_title?: string;
  }
): Promise<{ card: FlashcardItem; setId: string } | null> {
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return updateStore((store) => {
      let targetSetId: string | undefined;
      if (data.new_set_title && data.new_set_title.length > 0) {
        const newSet: FlashcardSet = {
          id: `set-${Date.now()}`,
          user_id: uid,
          title: data.new_set_title,
          description: "Bộ thẻ tự tạo từ công cụ lưu nhanh Ôn IELTS",
          is_public: false,
          created_at: new Date().toISOString(),
        };
        store.flashcard_sets.unshift(newSet);
        targetSetId = newSet.id;
      } else if (data.set_id && data.set_id.trim().length > 0) {
        // Strictly verify caller owns the target flashcard set (prevents cross-user IDOR)
        const ownedSet = store.flashcard_sets.find(
          (s) => s.id === data.set_id && s.user_id === uid
        );
        if (!ownedSet) {
          return null;
        }
        targetSetId = ownedSet.id;
      } else {
        const firstOwned = store.flashcard_sets.find((s) => s.user_id === uid);
        if (firstOwned) {
          targetSetId = firstOwned.id;
        } else {
          const fallbackSet: FlashcardSet = {
            id: `set-${Date.now()}`,
            user_id: uid,
            title: "Từ vựng IELTS của tôi",
            description: "Các từ mới lưu trong quá trình ôn luyện",
            is_public: false,
            created_at: new Date().toISOString(),
          };
          store.flashcard_sets.unshift(fallbackSet);
          targetSetId = fallbackSet.id;
        }
      }

      const nowIso = new Date().toISOString();
      const card: FlashcardItem = {
        id: `fc-${Date.now()}`,
        set_id: targetSetId!,
        user_id: uid,
        term: data.term,
        phonetic: data.phonetic,
        part_of_speech: data.part_of_speech,
        definition_vi: data.definition_vi,
        definition_en: data.definition_en,
        example_sentence: data.example_sentence,
        ease_factor: 2.5,
        interval_days: 0,
        repetitions: 0,
        next_review_at: nowIso,
        created_at: nowIso,
        fsrs_state: 0,
        fsrs_stability: 0,
        fsrs_difficulty: 0,
        fsrs_elapsed_days: 0,
        fsrs_scheduled_days: 0,
        fsrs_lapses: 0,
        last_review_at: null,
        mastery_level: 1,
        distractors: [],
        audio_url: data.audio_url ?? "",
        keyword_cue: "",
        keyword_story: "",
        user_mnemonic: "",
        source_ref: data.source_ref ?? "",
        is_leech: false,
      };
      store.flashcards.unshift(card);
      return { card, setId: targetSetId! };
    });
  }

  if (!isValidUuid(userId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  let targetSetId: string | null = null;

  if (data.new_set_title && data.new_set_title.length > 0) {
    const { data: createdSet } = await sb
      .from("flashcard_sets")
      .insert({
        user_id: userId,
        title: data.new_set_title,
        description: "Bộ thẻ tự tạo từ Ôn IELTS",
        is_public: false,
      })
      .select("id")
      .single();
    targetSetId = createdSet?.id ? String(createdSet.id) : null;
  } else if (data.set_id && data.set_id.trim().length > 0) {
    if (!isValidUuid(data.set_id)) return null;
    // Strictly verify caller owns the target flashcard set (prevents cross-user set_id IDOR)
    const { data: ownedSet } = await sb
      .from("flashcard_sets")
      .select("id")
      .eq("id", data.set_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!ownedSet?.id) return null;
    targetSetId = String(ownedSet.id);
  }

  if (!targetSetId) {
    const { data: ownSet } = await sb
      .from("flashcard_sets")
      .select("id")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (ownSet?.id) {
      targetSetId = String(ownSet.id);
    } else {
      const { data: createdSet } = await sb
        .from("flashcard_sets")
        .insert({
          user_id: userId,
          title: "Từ vựng IELTS của tôi",
          description: "Các từ mới lưu trong quá trình ôn luyện",
          is_public: false,
        })
        .select("id")
        .single();
      targetSetId = createdSet?.id ? String(createdSet.id) : null;
    }
  }

  if (!targetSetId) return null;

  const baseInsert = {
    set_id: targetSetId,
    user_id: userId,
    term: data.term,
    phonetic: data.phonetic,
    part_of_speech: data.part_of_speech,
    definition_vi: data.definition_vi,
    definition_en: data.definition_en,
    example_sentence: data.example_sentence,
    ease_factor: 2.5,
    interval_days: 0,
    repetitions: 0,
    next_review_at: new Date().toISOString(),
  };

  let { data: inserted, error } = await sb
    .from("flashcards")
    .insert({
      ...baseInsert,
      ...(data.source_ref ? { source_ref: data.source_ref } : {}),
      ...(data.audio_url ? { audio_url: data.audio_url } : {}),
    })
    .select("*")
    .single();

  // Graceful fallback if migration 0029 columns aren't applied yet on an older DB
  if (error && (data.source_ref || data.audio_url)) {
    const retry = await sb
      .from("flashcards")
      .insert(baseInsert)
      .select("*")
      .single();
    inserted = retry.data;
    error = retry.error;
  }

  if (error || !inserted) return null;

  return {
    setId: targetSetId,
    card: mapFlashcardDbRow(inserted as Record<string, unknown>, String(inserted.user_id)),
  };
}

export async function importFlashcardItemsBatch(
  userId: string | null,
  params: {
    setTitle: string;
    setDescription: string;
    items: Array<{
      term: string;
      phonetic: string;
      part_of_speech: string;
      definition_vi: string;
      definition_en: string;
      example_sentence: string;
      source_ref: string;
    }>;
  }
): Promise<{
  set: FlashcardSet;
  cards: FlashcardItem[];
  importedCount: number;
  skippedCount: number;
} | null> {
  const normalizedTitle = params.setTitle.trim();
  if (!normalizedTitle || params.items.length === 0) return null;

  const normKey = (term: string) => term.trim().toLowerCase().replace(/\s+/g, " ");

  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return updateStore((store) => {
      let targetSet = store.flashcard_sets.find(
        (s) => s.user_id === uid && s.title.trim().toLowerCase() === normalizedTitle.toLowerCase()
      );
      if (!targetSet) {
        targetSet = {
          id: `set-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          user_id: uid,
          title: normalizedTitle,
          description: params.setDescription,
          is_public: false,
          created_at: new Date().toISOString(),
        };
        store.flashcard_sets.unshift(targetSet);
      }

      const existingTerms = new Set(
        store.flashcards
          .filter((c) => c.user_id === uid && c.set_id === targetSet!.id)
          .map((c) => normKey(c.term))
      );

      const nowIso = new Date().toISOString();
      const createdCards: FlashcardItem[] = [];
      let skippedCount = 0;

      for (let idx = 0; idx < params.items.length; idx++) {
        const item = params.items[idx];
        const key = normKey(item.term);
        if (!key || existingTerms.has(key)) {
          skippedCount++;
          continue;
        }
        existingTerms.add(key);
        const card: FlashcardItem = {
          id: `fc-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          set_id: targetSet.id,
          user_id: uid,
          term: item.term,
          phonetic: item.phonetic,
          part_of_speech: item.part_of_speech,
          definition_vi: item.definition_vi,
          definition_en: item.definition_en,
          example_sentence: item.example_sentence,
          ease_factor: 2.5,
          interval_days: 0,
          repetitions: 0,
          next_review_at: nowIso,
          created_at: nowIso,
          fsrs_state: 0,
          fsrs_stability: 0,
          fsrs_difficulty: 5,
          fsrs_elapsed_days: 0,
          fsrs_scheduled_days: 0,
          fsrs_lapses: 0,
          last_review_at: null,
          mastery_level: 1,
          distractors: [],
          audio_url: "",
          keyword_cue: "",
          keyword_story: "",
          user_mnemonic: "",
          source_ref: item.source_ref,
          is_leech: false,
        };
        store.flashcards.unshift(card);
        createdCards.push(card);
      }

      return {
        set: targetSet,
        cards: createdCards,
        importedCount: createdCards.length,
        skippedCount,
      };
    });
  }

  if (!isValidUuid(userId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  const { data: userSets } = await sb
    .from("flashcard_sets")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  let setRow = (userSets ?? []).find(
    (s) => String(s.title ?? "").trim().toLowerCase() === normalizedTitle.toLowerCase()
  );

  if (!setRow) {
    const { data: createdSet, error: setErr } = await sb
      .from("flashcard_sets")
      .insert({
        user_id: userId,
        title: normalizedTitle,
        description: params.setDescription,
        is_public: false,
      })
      .select("*")
      .single();
    if (setErr || !createdSet) return null;
    setRow = createdSet;
  }

  const targetSet: FlashcardSet = {
    id: String(setRow.id),
    user_id: String(setRow.user_id),
    title: String(setRow.title),
    description: String(setRow.description ?? ""),
    is_public: Boolean(setRow.is_public),
    created_at: String(setRow.created_at),
  };

  const { data: existingRows } = await sb
    .from("flashcards")
    .select("term")
    .eq("user_id", userId)
    .eq("set_id", targetSet.id);

  const existingTerms = new Set(
    (existingRows ?? []).map((r) => normKey(String(r.term ?? "")))
  );

  const nowIso = new Date().toISOString();
  const toInsertBase: Array<Record<string, unknown>> = [];
  const toInsertFull: Array<Record<string, unknown>> = [];
  let skippedCount = 0;

  for (const item of params.items) {
    const key = normKey(item.term);
    if (!key || existingTerms.has(key)) {
      skippedCount++;
      continue;
    }
    existingTerms.add(key);
    const base = {
      set_id: targetSet.id,
      user_id: userId,
      term: item.term,
      phonetic: item.phonetic,
      part_of_speech: item.part_of_speech,
      definition_vi: item.definition_vi,
      definition_en: item.definition_en,
      example_sentence: item.example_sentence,
      ease_factor: 2.5,
      interval_days: 0,
      repetitions: 0,
      next_review_at: nowIso,
    };
    toInsertBase.push(base);
    toInsertFull.push({
      ...base,
      ...(item.source_ref ? { source_ref: item.source_ref } : {}),
    });
  }

  if (toInsertFull.length === 0) {
    return { set: targetSet, cards: [], importedCount: 0, skippedCount };
  }

  let { data: insertedRows, error } = await sb
    .from("flashcards")
    .insert(toInsertFull)
    .select("*");

  if (error) {
    const retry = await sb
      .from("flashcards")
      .insert(toInsertBase)
      .select("*");
    insertedRows = retry.data;
    error = retry.error;
  }

  if (error || !insertedRows) return null;

  const cards = (insertedRows as Record<string, unknown>[]).map((row) =>
    mapFlashcardDbRow(row, String(row.user_id))
  );

  return {
    set: targetSet,
    cards,
    importedCount: cards.length,
    skippedCount,
  };
}

export async function removeFlashcardTermsFromSet(
  userId: string | null,
  params: {
    setTitle: string;
    terms: string[];
  }
): Promise<{ removedCount: number } | null> {
  const normalizedTitle = params.setTitle.trim().toLowerCase();
  const normKey = (term: string) => term.trim().toLowerCase().replace(/\s+/g, " ");
  const targetTerms = new Set(params.terms.map(normKey).filter(Boolean));
  if (!normalizedTitle || targetTerms.size === 0) {
    return { removedCount: 0 };
  }

  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return updateStore((store) => {
      const targetSet = store.flashcard_sets.find(
        (s) => s.user_id === uid && s.title.trim().toLowerCase() === normalizedTitle
      );
      if (!targetSet) return { removedCount: 0 };
      const before = store.flashcards.length;
      store.flashcards = store.flashcards.filter(
        (c) =>
          !(
            c.user_id === uid &&
            c.set_id === targetSet.id &&
            targetTerms.has(normKey(c.term))
          )
      );
      return { removedCount: before - store.flashcards.length };
    });
  }

  if (!isValidUuid(userId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  const { data: userSets } = await sb
    .from("flashcard_sets")
    .select("id, title")
    .eq("user_id", userId);

  const targetSet = (userSets ?? []).find(
    (s) => String(s.title ?? "").trim().toLowerCase() === normalizedTitle
  );
  if (!targetSet) return { removedCount: 0 };

  const { data: setCards, error: fetchErr } = await sb
    .from("flashcards")
    .select("id, term")
    .eq("user_id", userId)
    .eq("set_id", String(targetSet.id));

  if (fetchErr) return null;

  const idsToDelete = (setCards ?? [])
    .filter((c) => targetTerms.has(normKey(String(c.term ?? ""))))
    .map((c) => String(c.id));

  if (idsToDelete.length === 0) return { removedCount: 0 };

  const { error: deleteErr } = await sb
    .from("flashcards")
    .delete()
    .eq("user_id", userId)
    .in("id", idsToDelete);

  if (deleteErr) return null;
  return { removedCount: idsToDelete.length };
}

export async function reviewFlashcardItem(
  userId: string | null,
  cardId: string,
  quality: 1 | 3 | 4 | 5
): Promise<FlashcardItem | null> {
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return updateStore((store) => {
      const card = store.flashcards.find(
        (c) => c.id === cardId && c.user_id === uid
      );
      if (!card) return null;
      const next = computeNextSm2(card, quality);
      card.ease_factor = next.ease_factor;
      card.interval_days = next.interval_days;
      card.repetitions = next.repetitions;
      card.next_review_at = next.next_review_at;
      return card;
    });
  }

  if (!isValidUuid(userId) || !isValidUuid(cardId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  const { data: current } = await sb
    .from("flashcards")
    .select("*")
    .eq("id", cardId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!current) return null;

  const next = computeNextSm2(
    {
      ease_factor: Number(current.ease_factor ?? 2.5),
      interval_days: Number(current.interval_days ?? 0),
      repetitions: Number(current.repetitions ?? 0),
    },
    quality
  );

  const { data: updated } = await sb
    .from("flashcards")
    .update({
      ease_factor: next.ease_factor,
      interval_days: next.interval_days,
      repetitions: next.repetitions,
      next_review_at: next.next_review_at,
    })
    .eq("id", cardId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (!updated) return null;
  await bumpUserStreak(userId, getVietnamDateString());
  return {
    id: String(updated.id),
    set_id: String(updated.set_id),
    user_id: String(updated.user_id),
    term: String(updated.term),
    phonetic: String(updated.phonetic ?? ""),
    part_of_speech: String(updated.part_of_speech ?? ""),
    definition_vi: String(updated.definition_vi),
    definition_en: String(updated.definition_en ?? ""),
    example_sentence: String(updated.example_sentence ?? ""),
    ease_factor: Number(updated.ease_factor),
    interval_days: Number(updated.interval_days),
    repetitions: Number(updated.repetitions),
    next_review_at: String(updated.next_review_at),
    created_at: String(updated.created_at),
  };
}

export async function deleteFlashcardItem(
  userId: string | null,
  isAdmin: boolean,
  cardId: string
): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return updateStore((store) => {
      const before = store.flashcards.length;
      store.flashcards = store.flashcards.filter(
        (c) => !(c.id === cardId && (c.user_id === uid || isAdmin))
      );
      return store.flashcards.length < before;
    });
  }
  if (!isValidUuid(userId) || !isValidUuid(cardId)) return false;
  const sb = await createSupabaseServerClient();
  if (!sb) return false;
  let q = sb.from("flashcards").delete().eq("id", cardId);
  if (!isAdmin) q = q.eq("user_id", userId);
  const { data, error } = await q.select("id");
  return !error && Array.isArray(data) && data.length > 0;
}

export async function updateFlashcardItem(
  userId: string | null,
  cardId: string,
  patch: {
    term: string;
    phonetic?: string;
    part_of_speech?: string;
    definition_vi: string;
    definition_en?: string;
    example_sentence?: string;
    set_id?: string;
  }
): Promise<FlashcardItem | null> {
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return updateStore((store) => {
      const card = store.flashcards.find(
        (c) => c.id === cardId && c.user_id === uid
      );
      if (!card) return null;
      if (patch.set_id && patch.set_id !== card.set_id) {
        const ownedSet = store.flashcard_sets.find(
          (s) => s.id === patch.set_id && s.user_id === uid
        );
        if (!ownedSet) return null;
        card.set_id = ownedSet.id;
      }
      card.term = patch.term;
      card.phonetic = patch.phonetic ?? "";
      card.part_of_speech = patch.part_of_speech ?? "";
      card.definition_vi = patch.definition_vi;
      if (patch.definition_en !== undefined) {
        card.definition_en = patch.definition_en;
      }
      card.example_sentence = patch.example_sentence ?? "";
      return { ...card };
    });
  }

  if (!isValidUuid(userId) || !isValidUuid(cardId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  const updatePayload: Record<string, unknown> = {
    term: patch.term,
    phonetic: patch.phonetic ?? "",
    part_of_speech: patch.part_of_speech ?? "",
    definition_vi: patch.definition_vi,
    example_sentence: patch.example_sentence ?? "",
  };
  if (patch.definition_en !== undefined) {
    updatePayload.definition_en = patch.definition_en;
  }
  if (patch.set_id && patch.set_id.trim().length > 0) {
    if (!isValidUuid(patch.set_id)) return null;
    const { data: ownedSet } = await sb
      .from("flashcard_sets")
      .select("id")
      .eq("id", patch.set_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!ownedSet?.id) return null;
    updatePayload.set_id = String(ownedSet.id);
  }

  const { data: updated, error } = await sb
    .from("flashcards")
    .update(updatePayload)
    .eq("id", cardId)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();

  if (error || !updated) return null;
  return {
    id: String(updated.id),
    set_id: String(updated.set_id),
    user_id: String(updated.user_id),
    term: String(updated.term),
    phonetic: String(updated.phonetic ?? ""),
    part_of_speech: String(updated.part_of_speech ?? ""),
    definition_vi: String(updated.definition_vi),
    definition_en: String(updated.definition_en ?? ""),
    example_sentence: String(updated.example_sentence ?? ""),
    ease_factor: Number(updated.ease_factor),
    interval_days: Number(updated.interval_days),
    repetitions: Number(updated.repetitions),
    next_review_at: String(updated.next_review_at),
    created_at: String(updated.created_at),
  };
}

export async function createFlashcardSet(
  userId: string | null,
  title: string,
  description = "Bộ thẻ tự tạo từ Ôn IELTS"
): Promise<FlashcardSet | null> {
  const cleanTitle = title.trim();
  if (!cleanTitle) return null;

  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return updateStore((store) => {
      const created: FlashcardSet = {
        id: `set-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        user_id: uid,
        title: cleanTitle,
        description: description.trim(),
        is_public: false,
        created_at: new Date().toISOString(),
      };
      store.flashcard_sets.unshift(created);
      return created;
    });
  }

  if (!isValidUuid(userId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  const { data, error } = await sb
    .from("flashcard_sets")
    .insert({
      user_id: userId,
      title: cleanTitle,
      description: description.trim(),
      is_public: false,
    })
    .select("*")
    .single();

  if (error || !data) return null;
  return {
    id: String(data.id),
    user_id: String(data.user_id),
    title: String(data.title),
    description: String(data.description ?? ""),
    is_public: Boolean(data.is_public),
    created_at: String(data.created_at),
  };
}

export async function renameFlashcardSet(
  userId: string | null,
  setId: string,
  title: string
): Promise<FlashcardSet | null> {
  const cleanTitle = title.trim();
  if (!cleanTitle) return null;

  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return updateStore((store) => {
      const set = store.flashcard_sets.find(
        (s) => s.id === setId && s.user_id === uid
      );
      if (!set) return null;
      set.title = cleanTitle;
      return { ...set };
    });
  }

  if (!isValidUuid(userId) || !isValidUuid(setId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  const { data, error } = await sb
    .from("flashcard_sets")
    .update({ title: cleanTitle, updated_at: new Date().toISOString() })
    .eq("id", setId)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();

  if (error || !data) return null;
  return {
    id: String(data.id),
    user_id: String(data.user_id),
    title: String(data.title),
    description: String(data.description ?? ""),
    is_public: Boolean(data.is_public),
    created_at: String(data.created_at),
  };
}

export async function deleteFlashcardSet(
  userId: string | null,
  isAdmin: boolean,
  setId: string
): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return updateStore((store) => {
      const target = store.flashcard_sets.find(
        (s) => s.id === setId && (s.user_id === uid || isAdmin) && s.user_id !== "public"
      );
      if (!target) return false;
      store.flashcard_sets = store.flashcard_sets.filter((s) => s.id !== setId);
      store.flashcards = store.flashcards.filter((c) => c.set_id !== setId);
      return true;
    });
  }

  if (!isValidUuid(userId) || !isValidUuid(setId)) return false;
  const sb = await createSupabaseServerClient();
  if (!sb) return false;

  let q = sb.from("flashcard_sets").delete().eq("id", setId);
  if (!isAdmin) q = q.eq("user_id", userId);
  const { data, error } = await q.select("id");
  return !error && Array.isArray(data) && data.length > 0;
}

// =============================================================================
// 10. COURSES & PROGRESS
// =============================================================================
const getCoursesCached = cache(
  async (includeUnpublished: boolean, skipSeed: boolean): Promise<CourseItem[]> => {
    if (!isSupabaseConfigured()) {
      const list = readStore().courses;
      return includeUnpublished ? list : list.filter((c) => c.is_published);
    }
    if (!skipSeed) await ensureSupabaseCatalogSeeded();
    const sb = await getReadSupabase();
    if (!sb) return [];

    let query = sb
      .from("courses")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (!includeUnpublished) {
      query = query.eq("is_published", true);
    }
    const { data } = await query;
    if (!data || data.length === 0) return [];
    return data.map((r) => mapCourseRow(r as Record<string, unknown>));
  }
);

async function loadPublishedCoursesCrossInstance(): Promise<CourseItem[]> {
  const sb = createSupabaseAdminClient();
  if (!sb) throw new Error("Courses catalog unavailable");
  const { data, error } = await sb
    .from("courses")
    .select("*")
    .eq("is_published", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message || "Failed to load published courses");
  if (!data || data.length === 0) return [];
  return data.map((r) => mapCourseRow(r as Record<string, unknown>));
}

async function loadPublishedCourseBySlugCrossInstance(slug: string): Promise<CourseItem | null> {
  const sb = createSupabaseAdminClient();
  if (!sb) throw new Error("Course lookup unavailable");
  const { data, error } = await sb
    .from("courses")
    .select("*")
    .eq("slug", slug)
    .eq("is_published", true)
    .maybeSingle();
  if (error) throw new Error(error.message || "Failed to load course by slug");
  if (!data) return null;
  return mapCourseRow(data as Record<string, unknown>);
}

export async function getCourses(includeUnpublished = false, options?: { skipSeed: boolean }): Promise<CourseItem[]> {
  if (!includeUnpublished && isSupabaseConfigured()) {
    return withServerTtlCache(
      "catalog:courses:published",
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              loadPublishedCoursesCrossInstance,
              ["catalog-courses-published-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-courses"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context
          }
        }
        return getCoursesCached(false, Boolean(options?.skipSeed));
      },
      CATALOG_MEMORY_TTL_MS
    );
  }
  return getCoursesCached(Boolean(includeUnpublished), Boolean(options?.skipSeed));
}

export async function getCourseBySlug(
  slug: string,
  includeUnpublished = false
): Promise<CourseItem | null> {
  if (!isSupabaseConfigured()) {
    const found = readStore().courses.find((c) => c.slug === slug) ?? null;
    if (!found) return null;
    if (!includeUnpublished && !found.is_published) return null;
    return found;
  }
  if (!includeUnpublished) {
    return withServerTtlCache(
      `catalog:courses:slug:${slug}`,
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              () => loadPublishedCourseBySlugCrossInstance(slug),
              ["catalog-courses-slug-v1", slug, process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-courses"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context
          }
        }
        await ensureSupabaseCatalogSeeded();
        const sb = await getReadSupabase();
        if (!sb) return null;
        const { data } = await sb.from("courses").select("*").eq("slug", slug).maybeSingle();
        if (!data) return null;
        const mapped = mapCourseRow(data as Record<string, unknown>);
        return mapped.is_published ? mapped : null;
      },
      CATALOG_MEMORY_TTL_MS
    );
  }
  await ensureSupabaseCatalogSeeded();
  const sb = await getReadSupabase();
  if (!sb) return null;

  const { data } = await sb.from("courses").select("*").eq("slug", slug).maybeSingle();
  if (!data) return null;
  const mapped = mapCourseRow(data as Record<string, unknown>);
  if (!includeUnpublished && !mapped.is_published) return null;
  return mapped;
}

export async function getUserCourseProgress(userId: string | null): Promise<CourseProgress[]> {
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return readStore().course_progress.filter((p) => p.user_id === uid);
  }
  if (!isValidUuid(userId)) return [];
  const sb = await createSupabaseServerClient();
  if (!sb) return [];
  const { data } = await sb
    .from("course_progress")
    .select("*")
    .eq("user_id", userId);
  if (!data) return [];
  return data.map((p) => ({
    user_id: String(p.user_id),
    course_id: String(p.course_id),
    completed_lesson_ids: Array.isArray(p.completed_lesson_ids)
      ? (p.completed_lesson_ids as string[])
      : [],
    progress_percent: Number(p.progress_percent ?? 0),
    updated_at: String(p.updated_at),
  }));
}

export async function toggleCourseLessonProgress(params: {
  userId: string | null;
  courseId: string;
  lessonId: string;
  completed: boolean;
}): Promise<CourseProgress | null> {
  if (!isSupabaseConfigured()) {
    const uid = params.userId ?? "demo-free-001";
    return updateStore((store) => {
      const course = store.courses.find((c) => c.id === params.courseId);
      if (!course) return null;
      let prog = store.course_progress.find(
        (p) => p.user_id === uid && p.course_id === course.id
      );
      if (!prog) {
        prog = {
          user_id: uid,
          course_id: course.id,
          completed_lesson_ids: [],
          progress_percent: 0,
          updated_at: new Date().toISOString(),
        };
        store.course_progress.push(prog);
      }
      const validLessonIds = new Set(course.lessons.map((l) => l.id));
      if (!validLessonIds.has(params.lessonId)) return null;
      const set = new Set(prog.completed_lesson_ids.filter((id) => validLessonIds.has(id)));
      if (params.completed) set.add(params.lessonId);
      else set.delete(params.lessonId);
      prog.completed_lesson_ids = [...set];
      prog.progress_percent = Math.min(
        100,
        Math.max(
          0,
          Math.round((prog.completed_lesson_ids.length / Math.max(1, course.lessons.length)) * 100)
        )
      );
      prog.updated_at = new Date().toISOString();
      return prog;
    });
  }

  if (!isValidUuid(params.userId) || !isValidUuid(params.courseId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  const { data: courseRow } = await sb
    .from("courses")
    .select("id, lessons")
    .eq("id", params.courseId)
    .maybeSingle();
  if (!courseRow) return null;
  const rawLessons = Array.isArray(courseRow.lessons)
    ? (courseRow.lessons as Array<{ id?: unknown }>)
    : [];
  const validLessonIds = new Set(
    rawLessons.map((l) => (l && typeof l.id === "string" ? l.id : "")).filter(Boolean)
  );
  if (validLessonIds.size > 0 && !validLessonIds.has(params.lessonId)) {
    return null;
  }
  const totalLessons = Math.max(1, validLessonIds.size || rawLessons.length || 1);

  const { data: existing } = await sb
    .from("course_progress")
    .select("*")
    .eq("user_id", params.userId)
    .eq("course_id", params.courseId)
    .maybeSingle();

  const set = new Set<string>(
    Array.isArray(existing?.completed_lesson_ids)
      ? (existing.completed_lesson_ids as string[]).filter(
          (id) => validLessonIds.size === 0 || validLessonIds.has(id)
        )
      : []
  );
  if (params.completed) set.add(params.lessonId);
  else set.delete(params.lessonId);
  const completedIds = [...set];
  const progressPercent = Math.min(
    100,
    Math.max(0, Math.round((completedIds.length / totalLessons) * 100))
  );

  const { data: saved } = await sb
    .from("course_progress")
    .upsert(
      {
        user_id: params.userId,
        course_id: params.courseId,
        completed_lesson_ids: completedIds,
        progress_percent: progressPercent,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,course_id" }
    )
    .select("*")
    .single();

  if (!saved) return null;
  return {
    user_id: String(saved.user_id),
    course_id: String(saved.course_id),
    completed_lesson_ids: completedIds,
    progress_percent: progressPercent,
    updated_at: String(saved.updated_at),
  };
}

// =============================================================================
// 11. LEARNING CONTENT (BLOG, DICTATION, IPA, VIDEOS, EXERCISES, TESTIMONIALS)
// =============================================================================
function mapDbBlogPost(p: Record<string, unknown>): BlogPost {
  const status =
    p.status === "draft" || p.status === "published" || p.status === "scheduled"
      ? p.status
      : p.is_published
      ? "published"
      : "draft";
  return {
    id: String(p.id),
    slug: String(p.slug),
    title_vi: String(p.title_vi),
    title_en: String(p.title_en ?? p.title_vi),
    excerpt_vi: String(p.excerpt_vi ?? ""),
    excerpt_en: String(p.excerpt_en ?? p.excerpt_vi ?? ""),
    content_vi: String(p.content_vi ?? ""),
    content_en: String(p.content_en ?? p.content_vi ?? ""),
    category: String(p.category ?? "Tips"),
    author_name: String(p.author_name ?? "Đội ngũ học thuật Ôn IELTS"),
    read_minutes: Number(p.read_minutes ?? 5),
    published_at: String(p.published_at ?? p.created_at ?? new Date().toISOString()),
    updated_at: p.updated_at
      ? String(p.updated_at)
      : String(p.published_at ?? p.created_at ?? new Date().toISOString()),
    is_published: Boolean(p.is_published),
    status,
    scheduled_at: p.scheduled_at ? String(p.scheduled_at) : null,
    is_featured: Boolean(p.is_featured),
    is_premium: Boolean(p.is_premium),
    tags: Array.isArray(p.tags) ? p.tags.map(String) : [],
    cover_image_url: p.cover_image_url ? String(p.cover_image_url) : null,
    title_size: (() => {
      const seoObj =
        p.seo_meta && typeof p.seo_meta === "object"
          ? (p.seo_meta as SeoMeta)
          : undefined;
      const raw = p.title_size ?? seoObj?.titleSize;
      return raw === "lg" || raw === "xl" ? raw : "";
    })(),
    seo_meta:
      p.seo_meta && typeof p.seo_meta === "object"
        ? (p.seo_meta as SeoMeta)
        : {},
  };
}

const BLOG_SUMMARY_SELECT =
  "id, slug, title_vi, title_en, excerpt_vi, excerpt_en, category, author_name, read_minutes, published_at, created_at, updated_at, is_published, status, scheduled_at, is_featured, is_premium, tags, cover_image_url, seo_meta";

const getBlogPostsCached = cache(
  async (includeUnpublished: boolean): Promise<BlogPost[]> => {
    if (!isSupabaseConfigured()) {
      const list = readStore().blog_posts;
      return includeUnpublished ? list : list.filter((p) => isBlogPostPubliclyVisible(p));
    }
    await ensureSupabaseCatalogSeeded();
    const sb = await getReadSupabase();
    if (!sb) return [];

    let query = sb
      .from("blog_posts")
      .select(includeUnpublished ? "*" : BLOG_SUMMARY_SELECT)
      .order("published_at", { ascending: false });
    if (!includeUnpublished) {
      query = query.eq("is_published", true);
    }
    const { data } = await query;
    if (!data || data.length === 0) return [];

    const mapped = data.map((p) => mapDbBlogPost(p as unknown as Record<string, unknown>));
    return includeUnpublished
      ? mapped
      : mapped.filter((p) => isBlogPostPubliclyVisible(p));
  }
);

async function loadPublishedBlogPostsCrossInstance(): Promise<BlogPost[]> {
  const sb = createSupabaseAdminClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from("blog_posts")
    .select(BLOG_SUMMARY_SELECT)
    .eq("is_published", true)
    .order("published_at", { ascending: false });
  if (error) throw new Error(error.message || "Failed to load published blog posts");
  if (!data || data.length === 0) return [];
  return data
    .map((p) => mapDbBlogPost(p as unknown as Record<string, unknown>))
    .filter((p) => isBlogPostPubliclyVisible(p));
}

export async function getBlogPosts(includeUnpublished = false): Promise<BlogPost[]> {
  if (!includeUnpublished && isSupabaseConfigured()) {
    return withServerTtlCache(
      "catalog:blog:published",
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              loadPublishedBlogPostsCrossInstance,
              ["catalog-blog-published-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-blog"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context
          }
        }
        return getBlogPostsCached(false);
      },
      CATALOG_MEMORY_TTL_MS
    );
  }
  return getBlogPostsCached(Boolean(includeUnpublished));
}

async function loadPublishedBlogPostBySlugCrossInstance(
  slug: string
): Promise<BlogPost | null> {
  const sb = createSupabaseAdminClient();
  if (!sb) return null;
  const { data, error } = await sb
    .from("blog_posts")
    .select("*")
    .eq("slug", slug)
    .eq("is_published", true)
    .maybeSingle();
  if (error) throw new Error(error.message || "Failed to load published blog post");
  if (!data) return null;
  const post = mapDbBlogPost(data as Record<string, unknown>);
  return isBlogPostPubliclyVisible(post) ? post : null;
}

export async function getBlogPostBySlug(
  slug: string,
  includeUnpublished = false
): Promise<BlogPost | null> {
  if (!isSupabaseConfigured()) {
    const found = readStore().blog_posts.find((p) => p.slug === slug);
    if (!found) return null;
    if (!includeUnpublished && !isBlogPostPubliclyVisible(found)) return null;
    return found;
  }
  if (!includeUnpublished) {
    return withServerTtlCache(
      `catalog:blog:slug:${slug}`,
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              () => loadPublishedBlogPostBySlugCrossInstance(slug),
              ["catalog-blog-slug-v1", slug, process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-blog"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context
          }
        }
        const sb = await getReadSupabase();
        if (!sb) return null;
        const { data } = await sb
          .from("blog_posts")
          .select("*")
          .eq("slug", slug)
          .maybeSingle();
        if (!data) return null;
        const post = mapDbBlogPost(data as Record<string, unknown>);
        return isBlogPostPubliclyVisible(post) ? post : null;
      },
      CATALOG_MEMORY_TTL_MS
    );
  }
  await ensureSupabaseCatalogSeeded();
  const sb = await getReadSupabase();
  if (!sb) {
    return null;
  }
  const { data } = await sb
    .from("blog_posts")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (!data) return null;
  const post = mapDbBlogPost(data as Record<string, unknown>);
  return post;
}

export async function adminCreateBlogPost(input: {
  title_vi: string;
  excerpt_vi: string;
  content_vi: string;
  category: string;
  author_name: string;
}): Promise<void> {
  const slugBase = input.title_vi
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const slug = `${slugBase || "bai-viet"}-${Date.now().toString().slice(-4)}`;
  const readMinutes = Math.max(2, Math.round(input.content_vi.split(/\s+/).length / 180));

  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      store.blog_posts.unshift({
        id: `blog-${Date.now()}`,
        slug,
        title_vi: input.title_vi,
        title_en: input.title_vi,
        excerpt_vi: input.excerpt_vi,
        excerpt_en: input.excerpt_vi,
        content_vi: input.content_vi,
        content_en: input.content_vi,
        category: input.category,
        author_name: input.author_name,
        read_minutes: readMinutes,
        published_at: new Date().toISOString(),
        is_published: true,
      });
    });
    return;
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return;
  await admin.from("blog_posts").insert({
    slug,
    title_vi: input.title_vi,
    title_en: input.title_vi,
    excerpt_vi: input.excerpt_vi,
    excerpt_en: input.excerpt_vi,
    content_vi: input.content_vi,
    content_en: input.content_vi,
    category: input.category,
    author_name: input.author_name,
    read_minutes: readMinutes,
    is_published: true,
    published_at: new Date().toISOString(),
  });
  invalidateServerCache("catalog:blog");
  safeRevalidateTag("catalog-blog");
}

const getDictationLessonsCached = cache(
  async (includeUnpublished: boolean): Promise<DictationLesson[]> => {
    if (!isSupabaseConfigured()) {
      const list = readStore().dictation_lessons;
      return includeUnpublished ? list : list.filter((d) => d.is_published !== false);
    }
    await ensureSupabaseCatalogSeeded();
    const sb = await getReadSupabase();
    if (!sb) return [];
    let query = sb
      .from("dictation_lessons")
      .select("*")
      .order("created_at", { ascending: true });
    if (!includeUnpublished) {
      query = query.eq("is_published", true);
    }
    const { data } = await query;
    if (!data || data.length === 0) return [];
    return data.map((d) => mapDictationRow(d as Record<string, unknown>));
  }
);

async function loadPublishedDictationLessonsCrossInstance(): Promise<DictationLesson[]> {
  const sb = createSupabaseAdminClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from("dictation_lessons")
    .select("*")
    .eq("is_published", true)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message || "Failed to load dictation lessons");
  if (!data || data.length === 0) return [];
  return data.map((d) => mapDictationRow(d as Record<string, unknown>));
}

export async function getDictationLessons(
  includeUnpublished = false
): Promise<DictationLesson[]> {
  if (!includeUnpublished && isSupabaseConfigured()) {
    return withServerTtlCache(
      "catalog:dictation:published",
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              loadPublishedDictationLessonsCrossInstance,
              ["catalog-dictation-published-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-dictation"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context
          }
        }
        return getDictationLessonsCached(false);
      },
      CATALOG_MEMORY_TTL_MS
    );
  }
  return getDictationLessonsCached(Boolean(includeUnpublished));
}

const getPronunciationSoundsCached = cache(
  async (includeUnpublished: boolean): Promise<PronunciationSound[]> => {
    if (!isSupabaseConfigured()) {
      const list = readStore().pronunciation_sounds;
      return includeUnpublished ? list : list.filter((s) => s.is_published !== false);
    }
    await ensureSupabaseCatalogSeeded();
    const sb = await getReadSupabase();
    if (!sb) return [];

    let query = sb
      .from("pronunciation_sounds")
      .select("*")
      .order("sort_order", { ascending: true });
    if (!includeUnpublished) {
      query = query.eq("is_published", true);
    }
    const { data } = await query;
    if (!data || data.length === 0) return [];
    return data.map((row) => mapPronunciationRow(row as Record<string, unknown>));
  }
);

async function loadPublishedPronunciationSoundsCrossInstance(): Promise<PronunciationSound[]> {
  const sb = createSupabaseAdminClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from("pronunciation_sounds")
    .select("*")
    .eq("is_published", true)
    .order("sort_order", { ascending: true });
  if (error) throw new Error(error.message || "Failed to load pronunciation sounds");
  if (!data || data.length === 0) return [];
  return data.map((row) => mapPronunciationRow(row as Record<string, unknown>));
}

export async function getPronunciationSounds(
  includeUnpublished = false
): Promise<PronunciationSound[]> {
  if (!includeUnpublished && isSupabaseConfigured()) {
    return withServerTtlCache(
      "catalog:pronunciation:published",
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              loadPublishedPronunciationSoundsCrossInstance,
              ["catalog-pronunciation-published-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-pronunciation"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context
          }
        }
        return getPronunciationSoundsCached(false);
      },
      CATALOG_MEMORY_TTL_MS
    );
  }
  return getPronunciationSoundsCached(Boolean(includeUnpublished));
}

async function loadPublishedPronunciationSoundBySlugCrossInstance(
  slug: string
): Promise<PronunciationSound | null> {
  const sb = createSupabaseAdminClient();
  if (!sb) throw new Error("Pronunciation lookup unavailable");
  const { data, error } = await sb
    .from("pronunciation_sounds")
    .select("*")
    .eq("slug", slug)
    .eq("is_published", true)
    .maybeSingle();
  if (error) throw new Error(error.message || "Failed to load pronunciation sound");
  if (!data) return null;
  return mapPronunciationRow(data as Record<string, unknown>);
}

export async function getPronunciationSoundBySlug(
  slug: string,
  includeUnpublished = false
): Promise<PronunciationSound | null> {
  if (!isSupabaseConfigured()) {
    const found = readStore().pronunciation_sounds.find((s) => s.slug === slug) ?? null;
    if (!found) return null;
    if (!includeUnpublished && found.is_published === false) return null;
    return found;
  }
  if (!includeUnpublished) {
    return withServerTtlCache(
      `catalog:pronunciation:slug:${slug}`,
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              () => loadPublishedPronunciationSoundBySlugCrossInstance(slug),
              ["catalog-pronunciation-slug-v1", slug, process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-pronunciation"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context
          }
        }
        await ensureSupabaseCatalogSeeded();
        const sb = await getReadSupabase();
        if (!sb) return null;
        const { data } = await sb
          .from("pronunciation_sounds")
          .select("*")
          .eq("slug", slug)
          .maybeSingle();
        if (!data) return null;
        const mapped = mapPronunciationRow(data as Record<string, unknown>);
        return mapped.is_published === false ? null : mapped;
      },
      CATALOG_MEMORY_TTL_MS
    );
  }
  await ensureSupabaseCatalogSeeded();
  const sb = await getReadSupabase();
  if (!sb) return null;

  const { data } = await sb
    .from("pronunciation_sounds")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (!data) return null;
  const mapped = mapPronunciationRow(data as Record<string, unknown>);
  if (!includeUnpublished && mapped.is_published === false) return null;
  return mapped;
}

const getLearnVideosCached = cache(
  async (includeUnpublished: boolean): Promise<LearnVideo[]> => {
    if (!isSupabaseConfigured()) {
      const list = readStore().learn_videos;
      return includeUnpublished ? list : list.filter((v) => v.is_published !== false);
    }
    const sb = await getReadSupabase();
    if (!sb) throw new Error("Video catalog unavailable");
    let query = sb
      .from("learn_videos")
      .select<string>(includeUnpublished ? "*" :
        "id,slug,youtube_id,title_vi,title_en,description_vi,description_en,level,duration_label,is_published,is_premium,seo_meta")
      .order("created_at", { ascending: false });
    if (!includeUnpublished) {
      query = query.eq("is_published", true);
    }
    const { data, error } = await query.overrideTypes<Record<string, unknown>[], { merge: false }>();
    if (error || !data) throw new Error("Video catalog unavailable");
    return data.map(mapVideoRow);
  }
);

async function loadPublishedLearnVideosCrossInstance(): Promise<LearnVideo[]> {
  const sb = createSupabaseAdminClient();
  if (!sb) throw new Error("Video catalog unavailable");
  const { data, error } = await sb
    .from("learn_videos")
    .select<string>(
      "id,slug,youtube_id,title_vi,title_en,description_vi,description_en,level,duration_label,is_published,is_premium,seo_meta"
    )
    .eq("is_published", true)
    .order("created_at", { ascending: false })
    .overrideTypes<Record<string, unknown>[], { merge: false }>();
  if (error || !data) throw new Error("Video catalog unavailable");
  return data.map(mapVideoRow);
}

export async function getLearnVideos(includeUnpublished = false): Promise<LearnVideo[]> {
  if (!includeUnpublished && isSupabaseConfigured()) {
    return withServerTtlCache(
      "catalog:videos:published",
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              loadPublishedLearnVideosCrossInstance,
              ["catalog-videos-published-v3", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-videos"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context
          }
        }
        return getLearnVideosCached(false);
      },
      300_000
    ).catch(error => {
      logError("videos.list_failed", error);
      return [];
    });
  }
  return getLearnVideosCached(Boolean(includeUnpublished));
}

async function loadPublishedLearnVideoBySlugCrossInstance(
  slug: string
): Promise<LearnVideo | null> {
  const sb = createSupabaseAdminClient();
  if (!sb) throw new Error("Video lookup unavailable");
  const { data, error } = await sb
    .from("learn_videos")
    .select("*")
    .eq("slug", slug)
    .eq("is_published", true)
    .maybeSingle();
  if (error) throw new Error(error.message || "Failed to load video by slug");
  if (!data) return null;
  return mapVideoRow(data as Record<string, unknown>);
}

export async function getLearnVideoBySlug(
  slug: string,
  includeUnpublished = false
): Promise<LearnVideo | null> {
  if (!isSupabaseConfigured()) {
    const found = readStore().learn_videos.find((v) => v.slug === slug) ?? null;
    if (!found) return null;
    if (!includeUnpublished && found.is_published === false) return null;
    return found;
  }
  if (!includeUnpublished) {
    return withServerTtlCache(
      `catalog:videos:slug:${slug}`,
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              () => loadPublishedLearnVideoBySlugCrossInstance(slug),
              ["catalog-videos-slug-v3", slug, process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-videos"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context
          }
        }
        const sb = await getReadSupabase();
        if (!sb) return null;
        const { data } = await sb
          .from("learn_videos")
          .select("*")
          .eq("slug", slug)
          .maybeSingle();
        if (!data) return null;
        const mapped = mapVideoRow(data as Record<string, unknown>);
        return mapped.is_published === false ? null : mapped;
      },
      CATALOG_MEMORY_TTL_MS
    );
  }
  const sb = await getReadSupabase();
  if (!sb) return null;

  const { data } = await sb
    .from("learn_videos")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (!data) return null;
  const mapped = mapVideoRow(data as Record<string, unknown>);
  if (!includeUnpublished && mapped.is_published === false) return null;
  return mapped;
}

const getWritingExercisesCached = cache(
  async (includeUnpublished: boolean): Promise<WritingExercise[]> => {
    if (!isSupabaseConfigured()) {
      const list = readStore().writing_exercises;
      return includeUnpublished ? list : list.filter((w) => w.status !== "draft");
    }
    await ensureSupabaseCatalogSeeded();
    const sb = await getReadSupabase();
    if (!sb) return [];

    let query = sb
      .from("writing_exercises")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (!includeUnpublished) {
      query = query.eq("status", "published");
    }
    const { data, error } = await query;
    if (error || !data || data.length === 0) {
      return [];
    }
    return data.map((row) => mapWritingExerciseRow(row as Record<string, unknown>));
  }
);

async function loadPublishedWritingExercisesCrossInstance(): Promise<WritingExercise[]> {
  const sb = createSupabaseAdminClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from("writing_exercises")
    .select("*")
    .eq("status", "published")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message || "Failed to load writing exercises");
  if (!data || data.length === 0) return [];
  return data.map((row) => mapWritingExerciseRow(row as Record<string, unknown>));
}

export async function getWritingExercises(
  includeUnpublished = false
): Promise<WritingExercise[]> {
  if (!includeUnpublished && isSupabaseConfigured()) {
    return withServerTtlCache(
      "catalog:writing_exercises:published",
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              loadPublishedWritingExercisesCrossInstance,
              ["catalog-writing-exercises-published-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-writing-exercises"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context
          }
        }
        return getWritingExercisesCached(false);
      },
      CATALOG_MEMORY_TTL_MS
    );
  }
  return getWritingExercisesCached(Boolean(includeUnpublished));
}

const getConversationTopicsCached = cache(
  async (includeUnpublished: boolean): Promise<ConversationTopic[]> => {
    if (!isSupabaseConfigured()) {
      const list = readStore().conversation_topics;
      return includeUnpublished ? list : list.filter((c) => c.status !== "draft");
    }
    await ensureSupabaseCatalogSeeded();
    const sb = await getReadSupabase();
    if (!sb) return [];

    let query = sb
      .from("conversation_topics")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (!includeUnpublished) {
      query = query.eq("status", "published");
    }
    const { data, error } = await query;
    if (error || !data || data.length === 0) {
      return [];
    }
    return data.map((row) => mapConversationRow(row as Record<string, unknown>));
  }
);

async function loadPublishedConversationTopicsCrossInstance(): Promise<ConversationTopic[]> {
  const sb = createSupabaseAdminClient();
  if (!sb) throw new Error("Conversation topics unavailable");
  const { data, error } = await sb
    .from("conversation_topics")
    .select("*")
    .eq("status", "published")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message || "Failed to load conversation topics");
  if (!data || data.length === 0) return [];
  return data.map((row) => mapConversationRow(row as Record<string, unknown>));
}

async function loadPublishedConversationTopicBySlugCrossInstance(
  slug: string
): Promise<ConversationTopic | null> {
  const sb = createSupabaseAdminClient();
  if (!sb) throw new Error("Conversation topic unavailable");
  const { data, error } = await sb
    .from("conversation_topics")
    .select("*")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw new Error(error.message || "Failed to load conversation topic");
  if (!data) return null;
  return mapConversationRow(data as Record<string, unknown>);
}

export async function getConversationTopics(
  includeUnpublished = false
): Promise<ConversationTopic[]> {
  if (!includeUnpublished && isSupabaseConfigured()) {
    return withServerTtlCache(
      "catalog:conversations:published",
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              loadPublishedConversationTopicsCrossInstance,
              ["catalog-conversations-published-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-conversations"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context
          }
        }
        return getConversationTopicsCached(false);
      },
      CATALOG_MEMORY_TTL_MS
    );
  }
  return getConversationTopicsCached(Boolean(includeUnpublished));
}

export async function getConversationTopicBySlug(
  slug: string,
  includeUnpublished = false
): Promise<ConversationTopic | null> {
  if (!slug) return null;
  if (!isSupabaseConfigured()) {
    const found = readStore().conversation_topics.find((c) => c.slug === slug) ?? null;
    if (!found) return null;
    if (!includeUnpublished && found.status === "draft") return null;
    return found;
  }
  if (!includeUnpublished) {
    return withServerTtlCache(
      `catalog:conversations:slug:${slug}`,
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          try {
            const cached = unstable_cache(
              () => loadPublishedConversationTopicBySlugCrossInstance(slug),
              ["catalog-conversations-slug-v1", slug, process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
              { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["catalog-conversations"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next cache context
          }
        }
        await ensureSupabaseCatalogSeeded();
        const sb = await getReadSupabase();
        if (!sb) return null;
        const { data, error } = await sb
          .from("conversation_topics")
          .select("*")
          .eq("slug", slug)
          .maybeSingle();
        if (error || !data) return null;
        const mapped = mapConversationRow(data as Record<string, unknown>);
        return mapped.status === "draft" ? null : mapped;
      },
      CATALOG_MEMORY_TTL_MS
    );
  }
  await ensureSupabaseCatalogSeeded();
  const sb = await getReadSupabase();
  if (!sb) return null;

  const { data, error } = await sb
    .from("conversation_topics")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error || !data) return null;
  const mapped = mapConversationRow(data as Record<string, unknown>);
  if (!includeUnpublished && mapped.status === "draft") return null;
  return mapped;
}

async function loadPublishedTestimonialsCrossInstance(): Promise<TestimonialItem[]> {
  const sb = createSupabaseAdminClient();
  if (!sb) throw new Error("Testimonials unavailable");
  const { data, error } = await sb
    .from("testimonials")
    .select("*")
    .eq("is_published", true)
    .order("sort_order", { ascending: true });
  if (error) throw new Error(error.message || "Failed to load testimonials");
  if (!data || data.length === 0) return DEFAULT_TESTIMONIALS;
  return data.map((t) => ({
    id: String(t.id),
    learner_name: String(t.learner_name),
    target_achieved: String(t.target_achieved),
    previous_band: Number(t.previous_band),
    new_band: Number(t.new_band),
    quote_vi: String(t.quote_vi),
    quote_en: String(t.quote_en),
    role_vi: String(t.role_vi),
    role_en: String(t.role_en),
    is_published: Boolean(t.is_published),
  }));
}

export async function getSampleTestimonials(): Promise<TestimonialItem[]> {
  if (!isSupabaseConfigured()) {
    return readStore().testimonials.filter((t) => t.is_published);
  }
  try {
    return await withServerTtlCache(
      "cms:testimonials:published",
      async () => {
        if (canUseCrossInstanceCatalogCache()) {
          const cached = unstable_cache(
            loadPublishedTestimonialsCrossInstance,
            ["cms-testimonials-published-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? "local"],
            { revalidate: CATALOG_CACHE_REVALIDATE_SECONDS, tags: ["cms-testimonials"] }
          );
          return await cached();
        }
        const sb = await getReadSupabase();
        if (!sb) return DEFAULT_TESTIMONIALS;
        const { data } = await sb
          .from("testimonials")
          .select("*")
          .eq("is_published", true)
          .order("sort_order", { ascending: true });
        if (!data || data.length === 0) return DEFAULT_TESTIMONIALS;
        return data.map((t) => ({
          id: String(t.id),
          learner_name: String(t.learner_name),
          target_achieved: String(t.target_achieved),
          previous_band: Number(t.previous_band),
          new_band: Number(t.new_band),
          quote_vi: String(t.quote_vi),
          quote_en: String(t.quote_en),
          role_vi: String(t.role_vi),
          role_en: String(t.role_en),
          is_published: Boolean(t.is_published),
        }));
      },
      CATALOG_MEMORY_TTL_MS
    );
  } catch {
    return DEFAULT_TESTIMONIALS;
  }
}

// =============================================================================
// 12. REFERRALS, FEATURE REQUESTS & CONTACT MESSAGES
// =============================================================================
export async function getUserReferrals(referrerId: string | null): Promise<UserReferralItem[]> {
  if (!isSupabaseConfigured()) {
    const uid = referrerId ?? "demo-free-001";
    return readStore()
      .referrals.filter((r) => r.referrer_id === uid)
      .map((r) => ({
        id: r.id,
        referral_code: r.referral_code,
        status: r.status,
        created_at: r.created_at,
        converted_at: r.converted_at ?? null,
      }));
  }
  if (!isValidUuid(referrerId)) return [];
  const sb = await createSupabaseServerClient();
  if (!sb) return [];

  const { data } = await sb
    .from("referrals")
    .select("id, referral_code, status, created_at, converted_at")
    .eq("referrer_id", referrerId)
    .order("created_at", { ascending: false });

  if (!data) return [];
  return data.map((r) => ({
    id: String(r.id),
    referral_code: String(r.referral_code),
    status: r.status as UserReferralItem["status"],
    created_at: String(r.created_at),
    converted_at: r.converted_at ? String(r.converted_at) : null,
  }));
}

export async function getFeatureRequests(): Promise<FeatureRequestItem[]> {
  if (!isSupabaseConfigured()) return readStore().feature_requests;
  const sb = await getReadSupabase();
  if (!sb) return DEFAULT_FEATURE_REQUESTS;
  const { data } = await sb
    .from("feature_requests")
    .select("id, title, description, votes, status, created_at")
    .order("votes", { ascending: false })
    .order("created_at", { ascending: false });
  if (!data) return [];
  return data.map((i) => ({
    id: String(i.id),
    title: String(i.title),
    description: String(i.description),
    votes: Number(i.votes ?? 1),
    status: i.status as FeatureRequestItem["status"],
    created_at: String(i.created_at),
  }));
}

export async function createFeatureRequest(input: {
  userId?: string | null;
  email?: string | null;
  title: string;
  description: string;
}): Promise<FeatureRequestItem> {
  if (!isSupabaseConfigured()) {
    return updateStore((store) => {
      const created: FeatureRequestItem = {
        id: `fr-${Date.now()}`,
        title: input.title,
        description: input.description,
        votes: 1,
        status: "open",
        created_at: new Date().toISOString(),
      };
      store.feature_requests.unshift(created);
      return created;
    });
  }
  // Insert via service_role after server-side rate-limit & bot-protection checks
  // (Migration 0009 revokes direct anon INSERT to block PostgREST spam bypass)
  const sb = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!sb) throw new Error("Database unavailable");
  const { data, error } = await sb
    .from("feature_requests")
    .insert({
      user_id: isValidUuid(input.userId) ? input.userId : null,
      email: input.email ?? null,
      title: input.title,
      description: input.description,
      votes: 1,
      status: "open",
    })
    .select("id, title, description, votes, status, created_at")
    .single();
  if (error || !data) throw new Error(error?.message || "Cannot create feature request");
  return {
    id: String(data.id),
    title: String(data.title),
    description: String(data.description),
    votes: Number(data.votes),
    status: data.status as FeatureRequestItem["status"],
    created_at: String(data.created_at),
  };
}

export async function voteFeatureRequest(id: string): Promise<FeatureRequestItem | null> {
  if (!isSupabaseConfigured()) {
    return updateStore((store) => {
      const found = store.feature_requests.find((i) => i.id === id);
      if (!found) return null;
      found.votes += 1;
      return found;
    });
  }
  if (!isValidUuid(id)) return null;
  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  const { data: curr } = await admin
    .from("feature_requests")
    .select("id, votes")
    .eq("id", id)
    .maybeSingle();
  if (!curr) return null;
  const { data: updated } = await admin
    .from("feature_requests")
    .update({ votes: Number(curr.votes ?? 0) + 1 })
    .eq("id", id)
    .select("id, title, description, votes, status, created_at")
    .single();
  if (!updated) return null;
  return {
    id: String(updated.id),
    title: String(updated.title),
    description: String(updated.description),
    votes: Number(updated.votes),
    status: updated.status as FeatureRequestItem["status"],
    created_at: String(updated.created_at),
  };
}

export async function createContactMessage(input: {
  name: string;
  email: string;
  subject: string;
  message: string;
  onie_category?: ContactMessageItem["onie_category"];
  onie_image?: string;
}): Promise<ContactMessageItem> {
  if (!isSupabaseConfigured()) {
    return updateStore((store) => {
      const msg: ContactMessageItem = {
        id: crypto.randomUUID(),
        name: input.name,
        email: input.email,
        subject: input.subject,
        message: input.message,
        onie_category: input.onie_category,
        has_image: Boolean(input.onie_image),
        status: "new",
        created_at: new Date().toISOString(),
      };
      store.contact_messages.unshift({ ...msg, onie_image: input.onie_image });
      return msg;
    });
  }
  // Insert via service_role so .select().single() succeeds cleanly under RLS (non-admins have no SELECT on contact_messages)
  const sb = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  if (!sb) throw new Error("Database unavailable");
  const { data, error } = await sb
    .from("contact_messages")
    .insert({
      name: input.name,
      email: input.email,
      subject: input.subject,
      message: input.message,
      onie_category: input.onie_category,
      onie_image: input.onie_image,
      status: "new",
    })
    .select("id, name, email, subject, message, status, created_at")
    .single();
  if (error || !data) throw new Error(error?.message || "Cannot save contact message");
  return {
    id: String(data.id),
    name: String(data.name),
    email: String(data.email),
    subject: String(data.subject),
    message: String(data.message),
    status: data.status as ContactMessageItem["status"],
    created_at: String(data.created_at),
  };
}

// =============================================================================
// Writing Task 2 Band 8.5+ Strategy Guide Cache (by test slug / prompt ID)
// =============================================================================

const WT2_GUIDE_SETTINGS_PREFIX = "wt2_guide:";

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = (error.code || "").toUpperCase();
  const msg = (error.message || "").toLowerCase();
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

export async function getCachedWritingTask2Guide(
  slug: string
): Promise<CachedWritingTask2GuideRecord | null> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) return null;

  if (!isSupabaseConfigured()) {
    const store = readStore();
    const record = store.writing_task2_guides?.[cleanSlug];
    if (!record) return null;
    const parsed = writingTask2GuideSchema.safeParse(record.guide);
    if (!parsed.success) return null;
    return { ...record, guide: parsed.data };
  }

  const sb = createSupabaseAdminClient();
  if (!sb) return null;

  const { data, error } = await sb
    .from("writing_task2_guides")
    .select("slug, prompt_text, guide_json, model, created_at, updated_at")
    .eq("slug", cleanSlug)
    .maybeSingle();

  if (!error) {
    if (!data) return null;
    const parsed = writingTask2GuideSchema.safeParse(data.guide_json);
    if (!parsed.success) return null;
    return {
      slug: String(data.slug),
      prompt_text: String(data.prompt_text),
      guide: parsed.data,
      model: String(data.model || "deepseek-chat"),
      created_at: String(data.created_at),
      updated_at: String(data.updated_at),
    };
  }

  if (!isMissingTableError(error)) {
    return null;
  }

  // Zero-downtime fallback to existing site_settings table before migration 0016 is applied
  const { data: settingRow, error: settingErr } = await sb
    .from("site_settings")
    .select("value, updated_at")
    .eq("key", `${WT2_GUIDE_SETTINGS_PREFIX}${cleanSlug}`)
    .maybeSingle();
  if (settingErr || !settingRow?.value || typeof settingRow.value !== "object") {
    return null;
  }
  const val = settingRow.value as Record<string, unknown>;
  const parsed = writingTask2GuideSchema.safeParse(val.guide);
  if (!parsed.success) return null;
  const nowIso = String(settingRow.updated_at || new Date().toISOString());
  return {
    slug: cleanSlug,
    prompt_text: typeof val.prompt_text === "string" ? val.prompt_text : "",
    guide: parsed.data,
    model: typeof val.model === "string" ? val.model : "deepseek-chat",
    created_at: typeof val.created_at === "string" ? val.created_at : nowIso,
    updated_at: nowIso,
  };
}

export async function saveCachedWritingTask2Guide(input: {
  slug: string;
  promptText: string;
  guide: WritingTask2Guide;
  model: string;
}): Promise<CachedWritingTask2GuideRecord> {
  const cleanSlug = input.slug.trim().toLowerCase();
  const now = new Date().toISOString();
  const record: CachedWritingTask2GuideRecord = {
    slug: cleanSlug,
    prompt_text: input.promptText,
    guide: input.guide,
    model: input.model,
    created_at: now,
    updated_at: now,
  };

  if (!isSupabaseConfigured()) {
    return updateStore((store) => {
      if (!store.writing_task2_guides) {
        store.writing_task2_guides = {};
      }
      store.writing_task2_guides[cleanSlug] = record;
      return record;
    });
  }

  const sb = createSupabaseAdminClient();
  if (!sb) return record;

  const { error } = await sb.from("writing_task2_guides").upsert(
    {
      slug: cleanSlug,
      prompt_text: input.promptText,
      guide_json: input.guide,
      model: input.model,
      updated_at: now,
    },
    { onConflict: "slug" }
  );

  if (!error) return record;

  if (isMissingTableError(error)) {
    await sb
      .from("site_settings")
      .upsert(
        {
          key: `${WT2_GUIDE_SETTINGS_PREFIX}${cleanSlug}`,
          value: {
            prompt_text: input.promptText,
            guide: input.guide,
            model: input.model,
            created_at: now,
          },
          updated_at: now,
        },
        { onConflict: "key" }
      )
      .then(() => undefined, () => undefined);
  }

  return record;
}
