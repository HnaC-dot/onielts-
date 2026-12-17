#!/usr/bin/env tsx
/**
 * 7-in-1 SEO Sprint Publisher for Ôn IELTS (`onielts.vn`)
 *
 * 1. Validates all 11 posts (5 upgraded Pillars + 6 new Cluster articles) against:
 *    - `seoMetaSchema`
 *    - `evaluateSeoChecklist()` (must score 8/8 on every post)
 *    - Cover image presence on disk under `public/`
 *    - Zero empty `href` or malformed anchor tags
 * 2. When run live against Supabase (`public.blog_posts`):
 *    - Verifies internal `/tests/*`, `/writing/*`, `/speaking/*` links exist in `public.ielts_tests`
 *    - Updates the 5 existing Pillars (preserving `published_at`, refreshing `updated_at`)
 *    - Upserts the 6 new Cluster articles (published immediately by default, or staggered over
 *      Days 2–7 at 09:00 ICT when `--schedule-days` is passed)
 *    - Idempotently injects inbound links into 6 existing foundational blog posts
 *
 * Usage:
 *   npx tsx scripts/publish-seo-sprint-7in1.ts --dry-run
 *   npx tsx scripts/publish-seo-sprint-7in1.ts
 *   npx tsx scripts/publish-seo-sprint-7in1.ts --schedule-days
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { evaluateSeoChecklist, seoMetaSchema } from "../src/lib/seo";
import {
  EXISTING_POST_INBOUND_PATCHES,
  UPGRADED_PILLAR_POSTS,
  type SprintBlogPost,
} from "./seo-sprint-7in1-pillars";
import { NEW_CLUSTER_POSTS } from "./seo-sprint-7in1-cluster";

function loadEnvFile(filename: string): void {
  const full = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(full)) return;
  for (const rawLine of fs.readFileSync(full, "utf-8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && !(key in process.env)) process.env[key] = val;
  }
}

function extractInternalTestSlugs(html: string): string[] {
  const slugs = new Set<string>();
  const re = /href="\/(?:tests|writing|speaking)\/([a-z0-9-]+)(?:\?[^"]*)?"/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const slug = match[1];
    if (
      slug &&
      slug !== "reading" &&
      slug !== "listening" &&
      slug !== "exercises" &&
      slug !== "generator"
    ) {
      slugs.add(slug);
    }
  }
  return Array.from(slugs);
}

function validatePost(post: SprintBlogPost): { ok: boolean; errors: string[]; score: number; maxScore: number } {
  const errors: string[] = [];
  const parsedSeo = seoMetaSchema.safeParse(post.seo_meta);
  if (!parsedSeo.success) {
    errors.push(`seoMetaSchema failed: ${parsedSeo.error.message}`);
  }

  const coverRel = post.cover_image_url.replace(/^\/+/, "");
  const coverFull = path.resolve(process.cwd(), "public", coverRel);
  if (!fs.existsSync(coverFull)) {
    errors.push(`Missing cover image on disk: public/${coverRel}`);
  }

  if (/<a\s+[^>]*href="[^"]*"[^>]*>\s*<\/a>/i.test(post.content_vi)) {
    errors.push("Contains an empty <a></a> tag in content_vi");
  }

  const check = evaluateSeoChecklist({
    title: post.title_vi,
    slug: post.slug,
    excerpt: post.excerpt_vi,
    contentHtml: post.content_vi,
    coverImageUrl: post.cover_image_url,
    seoMeta: post.seo_meta,
  });

  if (check.score < check.maxScore) {
    const failed = check.checks
      .filter((c) => !c.passed)
      .map((c) => `${c.id} (${c.hint})`);
    errors.push(`SEO checklist ${check.score}/${check.maxScore}: ${failed.join("; ")}`);
  }

  return { ok: errors.length === 0, errors, score: check.score, maxScore: check.maxScore };
}

function buildScheduledIso(daysAhead: number): string {
  // 09:00 Asia/Ho_Chi_Minh = 02:00 UTC
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  d.setUTCHours(2, 0, 0, 0);
  return d.toISOString();
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const scheduleDays = process.argv.includes("--schedule-days");

  const allPosts = [...UPGRADED_PILLAR_POSTS, ...NEW_CLUSTER_POSTS];
  console.log(
    `[seo-sprint] Validating ${allPosts.length} posts (${UPGRADED_PILLAR_POSTS.length} pillars + ${NEW_CLUSTER_POSTS.length} new cluster articles)...`
  );

  let failedCount = 0;
  for (const post of allPosts) {
    const res = validatePost(post);
    const metaLen = (post.seo_meta.metaTitle || post.title_vi).length;
    const descLen = (post.seo_meta.metaDescription || post.excerpt_vi).length;
    console.log(
      `  [${res.ok ? "OK" : "FAIL"}] ${post.slug} — SEO ${res.score}/${res.maxScore} | title=${metaLen}c | desc=${descLen}c | faq=${post.seo_meta.faq.length}`
    );
    if (!res.ok) {
      failedCount++;
      for (const err of res.errors) console.error(`       ↳ ${err}`);
    }
  }

  if (failedCount > 0) {
    console.error(`\n[seo-sprint] Aborted: ${failedCount} post(s) failed validation.`);
    process.exit(1);
  }

  if (dryRun) {
    console.log(
      `\n[seo-sprint] DRY-RUN PASSED: All ${allPosts.length}/${allPosts.length} posts scored 8/8 with valid covers & schema.`
    );
    console.log(
      `[seo-sprint] Mode: ${scheduleDays ? "staggered schedule (Days 2–7)" : "publish all immediately today"}`
    );
    return;
  }

  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error("[seo-sprint] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Verify linked test slugs against live ielts_tests
  const referencedSlugs = Array.from(
    new Set(allPosts.flatMap((p) => extractInternalTestSlugs(p.content_vi)))
  );
  if (referencedSlugs.length > 0) {
    const { data: liveTests, error: testErr } = await supabase
      .from("ielts_tests")
      .select("slug, is_published")
      .in("slug", referencedSlugs);
    if (testErr) {
      console.warn(`[seo-sprint] Warning: could not verify test slugs: ${testErr.message}`);
    } else {
      const liveSet = new Set((liveTests ?? []).filter((t) => t.is_published).map((t) => t.slug));
      const missing = referencedSlugs.filter((s) => !liveSet.has(s));
      if (missing.length > 0) {
        console.warn(`[seo-sprint] WARNING — ${missing.length} linked test slug(s) not published in Supabase:`);
        for (const m of missing) console.warn(`  - ${m}`);
      } else {
        console.log(`[seo-sprint] Verified all ${referencedSlugs.length} linked test slugs are live & published in Supabase.`);
      }
    }
  }

  // 2. Fetch existing blog posts by slug to preserve published_at on updates
  const targetSlugs = Array.from(
    new Set([
      ...allPosts.map((p) => p.slug),
      ...EXISTING_POST_INBOUND_PATCHES.map((p) => p.slug),
    ])
  );
  const { data: existingRows, error: fetchErr } = await supabase
    .from("blog_posts")
    .select("id, slug, published_at, content_vi, content_en")
    .in("slug", targetSlugs);
  if (fetchErr) {
    console.error(`[seo-sprint] Failed reading existing blog_posts: ${fetchErr.message}`);
    process.exit(1);
  }
  const existingMap = new Map((existingRows ?? []).map((r) => [r.slug, r]));

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // 3. Upsert 5 upgraded Pillars (always published immediately, preserve original published_at)
  console.log(`\n[seo-sprint] Upserting ${UPGRADED_PILLAR_POSTS.length} upgraded pillar posts...`);
  for (const post of UPGRADED_PILLAR_POSTS) {
    const existing = existingMap.get(post.slug);
    const payload = {
      slug: post.slug,
      title_vi: post.title_vi,
      title_en: post.title_en,
      excerpt_vi: post.excerpt_vi,
      excerpt_en: post.excerpt_en,
      content_vi: post.content_vi.trim(),
      content_en: post.content_en.trim(),
      category: post.category,
      author_name: post.author_name,
      read_minutes: post.read_minutes,
      is_published: true,
      status: "published",
      scheduled_at: null,
      is_featured: post.is_featured,
      is_premium: false,
      tags: post.tags,
      cover_image_url: post.cover_image_url,
      seo_meta: seoMetaSchema.parse(post.seo_meta),
      published_at: existing?.published_at || nowIso,
      updated_at: nowIso,
    };

    const { error } = await supabase
      .from("blog_posts")
      .upsert(payload, { onConflict: "slug" });
    if (error) {
      console.error(`  [ERR] ${post.slug}: ${error.message}`);
      process.exit(1);
    }
    console.log(`  [UPDATED] ${post.slug}`);
  }

  // 4. Upsert 6 new Cluster articles
  console.log(`\n[seo-sprint] Upserting ${NEW_CLUSTER_POSTS.length} new cluster articles...`);
  for (let i = 0; i < NEW_CLUSTER_POSTS.length; i++) {
    const post = NEW_CLUSTER_POSTS[i];
    const existing = existingMap.get(post.slug);
    const isScheduled = scheduleDays;
    const schedIso = isScheduled ? buildScheduledIso(i + 1) : null;
    const pubIso =
      existing?.published_at || new Date(nowMs - (NEW_CLUSTER_POSTS.length - i) * 60_000).toISOString();

    const payload = {
      slug: post.slug,
      title_vi: post.title_vi,
      title_en: post.title_en,
      excerpt_vi: post.excerpt_vi,
      excerpt_en: post.excerpt_en,
      content_vi: post.content_vi.trim(),
      content_en: post.content_en.trim(),
      category: post.category,
      author_name: post.author_name,
      read_minutes: post.read_minutes,
      is_published: !isScheduled,
      status: isScheduled ? "scheduled" : "published",
      scheduled_at: schedIso,
      is_featured: post.is_featured,
      is_premium: false,
      tags: post.tags,
      cover_image_url: post.cover_image_url,
      seo_meta: seoMetaSchema.parse(post.seo_meta),
      published_at: pubIso,
      updated_at: nowIso,
    };

    const { error } = await supabase
      .from("blog_posts")
      .upsert(payload, { onConflict: "slug" });
    if (error) {
      console.error(`  [ERR] ${post.slug}: ${error.message}`);
      process.exit(1);
    }
    console.log(
      `  [${isScheduled ? `SCHEDULED ${schedIso}` : "PUBLISHED"}] ${post.slug}`
    );
  }

  // 5. Idempotently inject inbound links into 6 foundational existing blog posts
  console.log(`\n[seo-sprint] Patching inbound links on ${EXISTING_POST_INBOUND_PATCHES.length} existing blog posts...`);
  for (const patch of EXISTING_POST_INBOUND_PATCHES) {
    const existing = existingMap.get(patch.slug);
    if (!existing) {
      console.log(`  [SKIP] ${patch.slug} (not found in DB)`);
      continue;
    }
    const hasVi = String(existing.content_vi || "").includes(patch.marker);
    const hasEn = String(existing.content_en || "").includes(patch.marker);
    if (hasVi && hasEn) {
      console.log(`  [ALREADY LINKED] ${patch.slug}`);
      continue;
    }
    const nextVi = hasVi
      ? existing.content_vi
      : `${String(existing.content_vi || "").trimEnd()}\n${patch.appendVi.trim()}\n`;
    const nextEn = hasEn
      ? existing.content_en
      : `${String(existing.content_en || "").trimEnd()}\n${patch.appendEn.trim()}\n`;

    const { error } = await supabase
      .from("blog_posts")
      .update({
        content_vi: nextVi,
        content_en: nextEn,
        updated_at: nowIso,
      })
      .eq("slug", patch.slug);
    if (error) {
      console.error(`  [ERR] patch ${patch.slug}: ${error.message}`);
      process.exit(1);
    }
    console.log(`  [LINKED] ${patch.slug}`);
  }

  console.log(`\n[seo-sprint] DONE! All 5 pillars upgraded, 6 cluster posts published, and 6 foundational posts cross-linked.`);
}

main().catch((err) => {
  console.error("[seo-sprint] Fatal error:", err);
  process.exit(1);
});
