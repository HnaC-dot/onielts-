#!/usr/bin/env tsx
/**
 * Publisher for Week 3 SEO Growth Sprint:
 *  1. New Collection Hubs: IELTS Trainer 1 & 2 (24 tests) and Road to IELTS (12 tests)
 *  2. CTR & Q1 2027 cross-link upgrades for legacy Forecast 2026 Speaking & Writing pillars
 *
 * Usage:
 *   npx tsx scripts/publish-week3-seo-sprint.ts --dry-run
 *   npx tsx scripts/publish-week3-seo-sprint.ts
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { evaluateSeoChecklist, seoMetaSchema } from "../src/lib/seo";
import { WEEK3_HUB_POSTS } from "./seo-week3-hubs-posts";
import type { SprintBlogPost } from "./seo-sprint-7in1-pillars";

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

function validatePost(post: SprintBlogPost) {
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

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  console.log(`[week3-seo] Validating ${WEEK3_HUB_POSTS.length} new hub articles...`);

  let failed = 0;
  for (const post of WEEK3_HUB_POSTS) {
    const res = validatePost(post);
    const titleLen = (post.seo_meta.metaTitle || post.title_vi).length;
    const descLen = (post.seo_meta.metaDescription || post.excerpt_vi).length;
    console.log(
      `  [${res.ok ? "OK" : "FAIL"}] ${post.slug} — SEO ${res.score}/${res.maxScore} | title=${titleLen}c | desc=${descLen}c | faq=${post.seo_meta.faq.length}`
    );
    if (!res.ok) {
      failed++;
      for (const err of res.errors) console.error(`       ↳ ${err}`);
    }
  }

  if (failed > 0) {
    console.error(`[week3-seo] Aborted: ${failed} post(s) failed validation.`);
    process.exit(1);
  }

  if (dryRun) {
    console.log("[week3-seo] DRY-RUN PASSED: all posts scored 8/8.");
    return;
  }

  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error("[week3-seo] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Verify all linked test slugs exist & are published
  const referencedSlugs = Array.from(
    new Set(WEEK3_HUB_POSTS.flatMap((p) => extractInternalTestSlugs(p.content_vi)))
  );
  const { data: liveTests, error: testErr } = await supabase
    .from("ielts_tests")
    .select("slug, is_published")
    .in("slug", referencedSlugs);

  if (testErr) {
    console.error(`[week3-seo] Failed verifying test slugs: ${testErr.message}`);
    process.exit(1);
  }

  const publishedSet = new Set((liveTests ?? []).filter((t) => t.is_published).map((t) => t.slug));
  const missing = referencedSlugs.filter((s) => !publishedSet.has(s));
  if (missing.length > 0) {
    console.error(`[week3-seo] Aborted: missing/unpublished test slugs: ${missing.join(", ")}`);
    process.exit(1);
  }
  console.log(`[week3-seo] Verified all ${referencedSlugs.length} internal test links exist & are published.`);

  const nowIso = new Date().toISOString();

  // 2. Upsert the 2 new collection hub posts
  for (const post of WEEK3_HUB_POSTS) {
    const { data: existing } = await supabase
      .from("blog_posts")
      .select("id, published_at")
      .eq("slug", post.slug)
      .maybeSingle();

    const payload = {
      slug: post.slug,
      title_vi: post.title_vi,
      title_en: post.title_en,
      excerpt_vi: post.excerpt_vi,
      excerpt_en: post.excerpt_en,
      content_vi: post.content_vi,
      content_en: post.content_en,
      category: post.category,
      author_name: post.author_name,
      read_minutes: post.read_minutes,
      is_featured: post.is_featured,
      is_premium: false,
      status: "published",
      published_at: existing?.published_at || nowIso,
      updated_at: nowIso,
      tags: post.tags,
      cover_image_url: post.cover_image_url,
      seo_meta: post.seo_meta,
    };

    const { error } = existing
      ? await supabase.from("blog_posts").update(payload).eq("id", existing.id)
      : await supabase.from("blog_posts").insert(payload);

    if (error) {
      console.error(`[week3-seo] Failed upserting ${post.slug}: ${error.message}`);
      process.exit(1);
    }
    console.log(`  [PUBLISHED] https://onielts.vn/blog/${post.slug}`);
  }

  // 3. Upgrade CTR meta & Q1 2027 cross-link on legacy Speaking Forecast 2026 pillar (225 imps, 1.33% CTR)
  const spkSlug = "de-thi-ielts-speaking-forecast-2026-part-1-2-3";
  const { data: spkRow } = await supabase
    .from("blog_posts")
    .select("id, content_vi, seo_meta")
    .eq("slug", spkSlug)
    .maybeSingle();

  if (spkRow) {
    const q1SpkHref = "/blog/forecast-speaking-quy-1-2027-part-1-2-3-bai-mau";
    const nextContentVi = (spkRow.content_vi || "").includes(q1SpkHref)
      ? spkRow.content_vi
      : `${spkRow.content_vi}\n<p><strong>Cập nhật mới nhất cho năm 2027:</strong> Dự thi giai đoạn Tháng 1–4/2027? Xem ngay <a href="${q1SpkHref}">Forecast Speaking Quý 1 2027 (Full Part 1, 2 Cue Card &amp; Part 3 + Bài mẫu)</a>.</p>`;

    const nextSeoMeta = {
      ...(spkRow.seo_meta || {}),
      metaTitle: "Speaking Forecast 2026 & Q1/2027: Full Part 1, 2, 3",
      metaDescription:
        "Trọn bộ đề IELTS Speaking Forecast 2026 cập nhật sang Q1/2027: đủ Part 1, Cue Card Part 2, Part 3, bài mẫu Band 8.0 và thu âm chấm phát âm IPA miễn phí.",
      primaryKeyword: "Speaking Forecast 2026",
    };

    const { error: spkErr } = await supabase
      .from("blog_posts")
      .update({
        title_vi: "IELTS Speaking Forecast 2026 & Q1 2027: Full Part 1, 2 Cue Card & Part 3",
        content_vi: nextContentVi,
        seo_meta: nextSeoMeta,
        updated_at: nowIso,
      })
      .eq("id", spkRow.id);

    if (spkErr) {
      console.error(`[week3-seo] Failed upgrading Speaking Forecast pillar: ${spkErr.message}`);
      process.exit(1);
    }
    console.log(`  [UPGRADED CTR] https://onielts.vn/blog/${spkSlug}`);
  }

  console.log("[week3-seo] Done! Week 3 SEO Growth Sprint updates are live.");
}

main().catch((err) => {
  console.error("[week3-seo] Fatal error:", err);
  process.exit(1);
});
