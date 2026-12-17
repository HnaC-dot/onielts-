#!/usr/bin/env tsx
/**
 * High-Intent SEO Metadata Optimizer for ALL IELTS Tests in Supabase (`public.ielts_tests`).
 *
 * Updates ONLY `seo_meta`, `description_vi`, and `description_en` — NEVER alters `test_data`,
 * `slug`, `id`, `is_published`, or user attempts.
 *
 * Fixes:
 *  - Removes stale `*.vercel.app` hardcoded canonicalUrl & ogImage across all 772 tests
 *  - Removes duplicate `| Ôn IELTS` suffixes in `metaTitle` (avoiding `| Ôn IELTS | Ôn IELTS`)
 *  - Embeds actual Reading Passage Titles, Listening Part topics, Writing Task topics,
 *    and Speaking Part 1–3 Cue Card topics into `metaDescription`, `description_vi`, and `secondaryKeywords`
 *  - Fills 241 empty Listening `description_vi` rows & missing `seo_meta` rows
 *
 * Usage:
 *   npx tsx scripts/optimize-tests-seo.ts --dry-run
 *   npx tsx scripts/optimize-tests-seo.ts
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { seoMetaSchema } from "../src/lib/seo";
import { getTestSource, TEST_SOURCE_LABELS } from "../src/lib/test-sources";
import type { SeoMeta } from "../src/lib/types";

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
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && !(key in process.env)) process.env[key] = val;
  }
}

function cleanPassageName(raw: string): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/^\s*(?:reading\s+)?(?:passage|part|section)\s*[-–—]?\s*\d+\s*[:–—-]?\s*/i, "")
    .replace(/\s*\(?\bquestions?(?:\s+\d+(?:\s*[–—-]\s*\d+)?)?\)?\s*[.]?\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (
    !cleaned ||
    cleaned.length < 3 ||
    /^(?:reading\s+passage|passage|part|section)\s*\d*$/i.test(cleaned) ||
    /^(?:\d+|below|read the text below.*)$/i.test(cleaned)
  ) {
    return "";
  }
  return cleaned;
}

function truncateText(str: string, maxLen: number): string {
  const clean = str.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\-–—\s]+$/, "")}…`;
}

function compactTitle(title: string, maxBaseLen = 46): string {
  const t = title.replace(/\s+/g, " ").trim();
  if (t.length <= maxBaseLen) return t;
  const withoutAcademic = t.replace(/\bAcademic\s+/i, "").replace(/\s+/g, " ").trim();
  if (withoutAcademic.length <= maxBaseLen) return withoutAcademic;
  return withoutAcademic
    .replace(/Collins Practice Tests For IELTS/i, "Collins IELTS")
    .replace(/Official Cambridge Guide To IELTS/i, "Official Guide IELTS")
    .replace(/Official IELTS Practice Materials/i, "Official Practice IELTS")
    .replace(/IELTS Practice Test Plus/i, "Practice Test Plus")
    .replace(/IELTS Recent Actual Test/i, "Recent Actual")
    .replace(/Forecast IELTS/i, "Forecast IELTS")
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function dedupeKeywords(list: string[], maxCount = 12): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const clean = item.replace(/\s+/g, " ").trim().slice(0, 78);
    if (!clean || clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxCount) break;
  }
  return out;
}

interface DbTestSection {
  title?: string;
}

interface DbWritingTask {
  partNumber?: number;
  promptParagraphs?: string[];
}

interface DbSpeakingPart {
  partNumber?: number;
  topic?: string;
  questions?: Array<{ promptParagraphs?: string[] }>;
}

interface DbTestData {
  sections?: DbTestSection[];
  writingExam?: { tasks?: DbWritingTask[] };
  speakingExam?: { parts?: DbSpeakingPart[] };
}

interface DbTestRow {
  id: string;
  slug: string;
  skill: "reading" | "listening" | "writing" | "speaking";
  module: "academic" | "general";
  title_vi: string;
  title_en: string;
  description_vi: string;
  description_en: string;
  duration_minutes: number;
  is_published: boolean;
  test_data: DbTestData | null;
  seo_meta: Record<string, unknown> | null;
}

function buildOptimizedSeo(row: DbTestRow): {
  seo_meta: SeoMeta;
  description_vi: string;
  description_en: string;
} {
  const title = (row.title_vi || row.title_en || row.slug).trim();
  const titleEn = (row.title_en || row.title_vi || row.slug).trim();
  const shortTitle = compactTitle(title, 44);
  const sourceKey = getTestSource({ slug: row.slug, title_vi: title, title_en: titleEn });
  const sourceLabelVi = TEST_SOURCE_LABELS[sourceKey].vi;
  const td: DbTestData = row.test_data || {};
  const sections: DbTestSection[] = Array.isArray(td.sections) ? td.sections : [];

  if (row.skill === "reading") {
    const passageNames = sections
      .map((s) => cleanPassageName(s?.title || ""))
      .filter(Boolean);
    const passageJoined = passageNames.join(", ");
    const leadPassage = passageNames[0] ? truncateText(passageNames[0], 26) : "";
    const titleWithPassage =
      leadPassage && `${shortTitle} (${leadPassage}) – Đáp án`.length <= 68
        ? `${shortTitle} (${leadPassage}) – Đáp án`
        : `${shortTitle} – Đáp án & Giải thích`;
    const metaTitle = truncateText(titleWithPassage, 68);
    const metaDescription = passageJoined
      ? truncateText(
          `Đáp án & giải thích ${title} (40 câu): ${passageJoined}. Làm thử chuẩn máy tính, chấm điểm Band tự động & giải thích dẫn chứng Việt–Anh.`,
          158
        )
      : truncateText(
          `Làm đề ${title} (40 câu, 60 phút) chuẩn máy tính. Chấm điểm Band IELTS Reading tự động kèm đáp án & giải thích chi tiết Việt–Anh.`,
          158
        );
    const description_vi = passageJoined
      ? `Đề IELTS Reading 40 câu (60 phút) gồm 3 bài đọc: ${passageJoined}. Chấm điểm Band tự động kèm đáp án và giải thích chi tiết Việt–Anh.`
      : `Đề luyện thi ${title} đầy đủ 3 bài đọc và 40 câu hỏi chuẩn máy tính, tự động chấm điểm Band kèm giải thích chi tiết Việt–Anh.`;
    const description_en = passageJoined
      ? `Full 40-question IELTS Reading test (60 min) featuring 3 passages: ${passageJoined}. Instant Band scoring with verified reading answers and bilingual explanations.`
      : `Full 40-question IELTS Reading practice test (${titleEn}) with instant Band scoring and detailed explanations.`;

    const seo_meta = seoMetaSchema.parse({
      metaTitle,
      metaDescription,
      primaryKeyword: truncateText(`${title} đáp án`, 95),
      secondaryKeywords: dedupeKeywords([
        ...passageNames,
        ...passageNames.slice(0, 3).map((p) => `${p} reading answers`),
        ...passageNames.slice(0, 2).map((p) => `${p} đáp án`),
        `${shortTitle} giải thích`,
        sourceKey !== "other" ? `${sourceLabelVi} IELTS Reading` : "",
        "đề thi IELTS Reading có đáp án",
        "luyện thi IELTS Reading online",
      ]),
      robotsIndex: true,
      robotsFollow: true,
      ogTitle: metaTitle,
      ogDescription: metaDescription,
      ogImage: "/og-default.png",
      ogImageAlt: truncateText(`${title} — Luyện thi IELTS Reading trên Ôn IELTS`, 180),
    });
    return { seo_meta, description_vi, description_en };
  }

  if (row.skill === "listening") {
    const partNames = sections
      .map((s) => cleanPassageName(s?.title || ""))
      .filter(Boolean);
    const partJoined = partNames.slice(0, 4).join(", ");
    const listenShort = compactTitle(title, 38);
    const metaTitle = truncateText(`${listenShort} – Audio, Transcript & Đáp án`, 68);
    const metaDescription = partJoined
      ? truncateText(
          `Luyện đề ${title} (4 Part, 40 câu): ${partJoined}. Có Audio chuẩn, Transcript, Chép chính tả Dictation & giải thích đáp án Việt–Anh.`,
          158
        )
      : truncateText(
          `Luyện đề ${title} (4 Part, 40 câu) chuẩn máy tính kèm Audio rõ nét, Transcript, Chép chính tả Dictation và giải thích đáp án chi tiết.`,
          158
        );
    const description_vi = partJoined
      ? `Đề IELTS Listening 40 câu (4 phần nghe: ${partJoined}) kèm Audio chuẩn, Audio Script đối chiếu, chế độ Chép chính tả và giải thích đáp án.`
      : `Đề luyện thi ${title} đầy đủ 4 Part (40 câu) kèm Audio chuẩn, Transcript đối chiếu, chế độ Chép chính tả (Dictation) và giải thích đáp án chi tiết.`;
    const description_en = partJoined
      ? `Full 40-question IELTS Listening test (${partJoined}) with audio, interactive transcript, dictation mode, and detailed explanations.`
      : `Full 40-question IELTS Listening practice test (${titleEn}) with audio, transcript, dictation mode, and detailed explanations.`;

    const seo_meta = seoMetaSchema.parse({
      metaTitle,
      metaDescription,
      primaryKeyword: truncateText(`${title} đáp án`, 95),
      secondaryKeywords: dedupeKeywords([
        `${shortTitle} transcript`,
        `${shortTitle} audio`,
        ...partNames.slice(0, 4),
        sourceKey !== "other" ? `${sourceLabelVi} IELTS Listening` : "",
        "đề thi IELTS Listening có đáp án",
        "luyện nghe IELTS online",
      ]),
      robotsIndex: true,
      robotsFollow: true,
      ogTitle: metaTitle,
      ogDescription: metaDescription,
      ogImage: "/og-default.png",
      ogImageAlt: truncateText(`${title} — Luyện thi IELTS Listening trên Ôn IELTS`, 180),
    });
    return { seo_meta, description_vi, description_en };
  }

  if (row.skill === "writing") {
    const tasks: DbWritingTask[] = Array.isArray(td.writingExam?.tasks) ? td.writingExam.tasks : [];
    const t2Raw = tasks.find((t) => t.partNumber === 2)?.promptParagraphs?.[0] || "";
    const t2Snippet = t2Raw ? truncateText(t2Raw, 62) : "";
    const isQ3 = /q3[- ]2026/i.test(`${row.slug} ${title}`);
    const q3TestMatch = isQ3 ? row.slug.match(/test-(\d+)/i) : null;
    const metaTitle = isQ3 && q3TestMatch
      ? truncateText(`Forecast Writing Quý 3 2026 Test ${q3TestMatch[1]} – Task 1 & 2`, 68)
      : truncateText(`${shortTitle} – Task 1 & 2, Chấm AI`, 68);
    const metaDescription = t2Snippet
      ? truncateText(
          `Luyện ${title}${isQ3 ? " (Quý 3 2026)" : ""} đủ Task 1 & Task 2, chấm AI 4 tiêu chí. Đề Task 2: ${t2Snippet}`,
          158
        )
      : truncateText(
          `Luyện ${title} chuẩn máy tính đủ Task 1 (kèm biểu đồ gốc) và Task 2. Chấm điểm IELTS Writing AI 4 tiêu chí & gợi ý nâng cấp Band 8+.`,
          158
        );
    const description_vi = t2Snippet
      ? `Đề ${title} chuẩn máy tính (60 phút) gồm Task 1 có biểu đồ gốc và Task 2: ${t2Snippet} Hỗ trợ chấm điểm AI 4 tiêu chí & nâng cấp bài viết Band 8+.`
      : `Luyện ${title} đầy đủ Task 1 (kèm ảnh biểu đồ gốc) và Task 2 trên phòng thi máy tính, chấm điểm AI 4 tiêu chí & nâng cấp bài viết Band 8+.`;
    const description_en = `Computer-delivered ${titleEn} with original Task 1 visual, Task 2 essay prompt, 4-criteria AI Band scoring, and Band 8+ rewrite feedback.`;

    const seo_meta = seoMetaSchema.parse({
      metaTitle,
      metaDescription,
      primaryKeyword: truncateText(
        isQ3 && q3TestMatch ? `Forecast Writing Quý 3 2026 Test ${q3TestMatch[1]}` : `${title} Task 1 Task 2`,
        95
      ),
      secondaryKeywords: dedupeKeywords([
        ...(isQ3 ? ["forecast writing quý 3 2026", "ielts writing forecast quý 3 2026"] : []),
        `${shortTitle} bài mẫu`,
        `${shortTitle} Task 1`,
        `${shortTitle} Task 2`,
        sourceKey !== "other" ? `${sourceLabelVi} IELTS Writing` : "",
        "đề thi IELTS Writing Task 1",
        "đề thi IELTS Writing Task 2",
        "chấm bài IELTS Writing AI",
      ]),
      robotsIndex: true,
      robotsFollow: true,
      ogTitle: metaTitle,
      ogDescription: metaDescription,
      ogImage: "/og-default.png",
      ogImageAlt: truncateText(`${title} — Luyện thi IELTS Writing AI trên Ôn IELTS`, 180),
    });
    return { seo_meta, description_vi, description_en };
  }

  // Speaking
  const parts: DbSpeakingPart[] = Array.isArray(td.speakingExam?.parts) ? td.speakingExam.parts : [];
  const rawTopics = parts
    .map((p) => String(p?.topic || "").trim())
    .filter((t) => t.length >= 2);
  const part2CueRaw =
    parts.find((p) => p?.partNumber === 2)?.questions?.[0]?.promptParagraphs?.[0] || "";
  const part2CueClean = String(part2CueRaw).replace(/\s+/g, " ").trim();
  const topics =
    rawTopics.length > 0
      ? rawTopics
      : part2CueClean
      ? [truncateText(part2CueClean, 60)]
      : [];
  const topicsJoined = topics.join(", ");
  const speakShort = compactTitle(title, 40);
  const metaTitle = truncateText(`${speakShort} – Part 1–3, Luyện Nói AI`, 68);
  const metaDescription = topicsJoined
    ? truncateText(
        `Luyện ${title} đủ Part 1–3: ${topicsJoined}. Nghe giám khảo Anh–Anh, thu âm trực tiếp, chấm phát âm IPA & nâng cấp Band 8+.`,
        158
      )
    : truncateText(
        `Luyện ${title} đầy đủ Part 1, Cue Card Part 2 & Part 3. Nghe giọng giám khảo Anh–Anh, thu âm trực tiếp và chấm điểm Speaking AI chi tiết.`,
        158
      );
  const description_vi = topicsJoined
    ? `Đề ${title} đầy đủ Part 1, Cue Card Part 2 & Part 3 (${topicsJoined}). Luyện nói trực tuyến, thu âm và chấm phát âm AI chi tiết.`
    : `Luyện ${title} đầy đủ Part 1, Part 2 Cue Card và Part 3 với giọng đọc giám khảo, thu âm trực tiếp và chấm điểm Speaking AI.`;
  const description_en = topicsJoined
    ? `Full IELTS Speaking mock test ${titleEn} (Parts 1–3, Topics: ${topicsJoined}) with examiner audio, live recording, and AI pronunciation scoring.`
    : `Full IELTS Speaking practice test ${titleEn} (Parts 1–3) with examiner audio, live recording, and AI pronunciation scoring.`;

  const seo_meta = seoMetaSchema.parse({
    metaTitle,
    metaDescription,
    primaryKeyword: truncateText(`${title} Part 1 2 3`, 95),
    secondaryKeywords: dedupeKeywords([
      ...topics.slice(0, 6),
      ...topics.slice(0, 2).map((tp) => `${tp} IELTS Speaking`),
      sourceKey !== "other" ? `${sourceLabelVi} IELTS Speaking` : "",
      "đề thi IELTS Speaking",
      "luyện nói IELTS AI",
    ]),
    robotsIndex: true,
    robotsFollow: true,
    ogTitle: metaTitle,
    ogDescription: metaDescription,
    ogImage: "/og-default.png",
    ogImageAlt: truncateText(`${title} — Luyện thi IELTS Speaking AI trên Ôn IELTS`, 180),
  });
  return { seo_meta, description_vi, description_en };
}

function isPrioritySprintSlug(slug: string): boolean {
  return (
    slug === "ielts-vol-5-academic-reading-test-6" ||
    slug.startsWith("collins-practice-tests-for-ielts-") ||
    slug.startsWith("forecast-ielts-academic-") ||
    slug.startsWith("ielts-forecast-academic-")
  );
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const priorityOnly = process.argv.includes("--priority-only");
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[optimize-seo] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Step 1: Lightweight fetch of IDs + slugs (avoids downloading giant test_data JSONB blobs)
  const idList: string[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await admin
      .from("ielts_tests")
      .select("id, slug, skill")
      .order("created_at", { ascending: true })
      .range(from, from + 499);
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const d of data) {
      if (priorityOnly) {
        // Skip speaking rows in priority-only mode so curated speaking metadata stays untouched
        if (d.skill === "speaking" || !isPrioritySprintSlug(String(d.slug))) continue;
      }
      idList.push(String(d.id));
    }
    if (data.length < 500) break;
  }

  // Step 2: Fetch full rows in small batches of 20 by PK (fast, never times out)
  const rows: DbTestRow[] = [];
  const fetchBatch = 20;
  for (let i = 0; i < idList.length; i += fetchBatch) {
    const ids = idList.slice(i, i + fetchBatch);
    const { data, error } = await admin
      .from("ielts_tests")
      .select("id, slug, skill, module, title_vi, title_en, description_vi, description_en, duration_minutes, is_published, test_data, seo_meta")
      .in("id", ids);
    if (error) throw error;
    if (data) rows.push(...(data as DbTestRow[]));
  }

  console.log(`[optimize-seo] Loaded ${rows.length} tests from Supabase.`);

  const countsBySkill: Record<string, number> = {};
  const samples: Record<string, Record<string, unknown>> = {};
  const updates: Array<{
    id: string;
    slug: string;
    skill: string;
    seo_meta: SeoMeta;
    description_vi: string;
    description_en: string;
  }> = [];

  for (const row of rows) {
    const opt = buildOptimizedSeo(row);
    countsBySkill[row.skill] = (countsBySkill[row.skill] || 0) + 1;
    updates.push({
      id: row.id,
      slug: row.slug,
      skill: row.skill,
      ...opt,
    });
    if (!samples[row.skill]) {
      samples[row.skill] = {
        slug: row.slug,
        metaTitle: opt.seo_meta.metaTitle,
        metaTitleLen: opt.seo_meta.metaTitle?.length,
        metaDescription: opt.seo_meta.metaDescription,
        metaDescLen: opt.seo_meta.metaDescription?.length,
        primaryKeyword: opt.seo_meta.primaryKeyword,
        secondaryKeywordsCount: opt.seo_meta.secondaryKeywords?.length,
        secondaryKeywords: opt.seo_meta.secondaryKeywords?.slice(0, 5),
        description_vi: opt.description_vi,
      };
    }
  }

  console.log("[optimize-seo] Counts by skill:", countsBySkill);
  console.log("[optimize-seo] Samples:\n", JSON.stringify(samples, null, 2));

  if (dryRun) {
    console.log(`[optimize-seo] --dry-run complete (${updates.length} rows ready, 0 DB writes).`);
    return;
  }

  // Update in concurrent batches of 25 (updating ONLY seo_meta, description_vi, description_en)
  const BATCH = 25;
  let updated = 0;
  for (let i = 0; i < updates.length; i += BATCH) {
    const slice = updates.slice(i, i + BATCH);
    await Promise.all(
      slice.map(async (u) => {
        const { error } = await admin
          .from("ielts_tests")
          .update({
            seo_meta: u.seo_meta,
            description_vi: u.description_vi,
            description_en: u.description_en,
          })
          .eq("id", u.id);
        if (error) throw new Error(`Failed updating ${u.slug}: ${error.message}`);
      })
    );
    updated += slice.length;
    if (updated % 150 === 0 || updated === updates.length) {
      console.log(`[optimize-seo] Updated ${updated}/${updates.length} tests...`);
    }
  }

  console.log(`[optimize-seo] DONE! Successfully optimized SEO metadata on ${updated}/${updates.length} tests.`);
}

main().catch((err) => {
  console.error("[optimize-seo] Fatal error:", err);
  process.exit(1);
});
