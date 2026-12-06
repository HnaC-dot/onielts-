#!/usr/bin/env tsx
/**
 * Strict Validator & Idempotent Supabase Importer for Merged IELTS Reading Tests (252 tests)
 *
 * Pre-flight checks (always run before any DB write):
 *  1. Strict Zod `fullReadingTestSchema` validation on every test (252/252)
 *  2. Admin CMS `validateTestForPublish` validation on every test (252/252)
 *  3. Local diagram asset existence check under `public/` (29/29 images)
 *  4. Grader smoke-check on `mcq_multi` (incl. single-slot Q13 & split Cam 17 Q23-26) and `wordLimit`
 *
 * Live DB sync (when run without `--dry-run`):
 *  - Upserts all 252 Reading tests into `public.ielts_tests` by `slug` (omitting `id` so existing
 *    UUIDs and foreign-keyed `test_attempts` are preserved!)
 *  - Deletes the 2 confirmed duplicate Vol 4 tests from `public.ielts_tests`:
 *      - `ielts-vol-4-academic-reading-test-7` (exact duplicate of Vol 3 Test 9)
 *      - `ielts-vol-4-academic-reading-test-10` (exact duplicate of Vol 3 Test 10)
 *
 * Usage:
 *   npx tsx scripts/import-reading-to-supabase.ts --dry-run
 *   npx tsx scripts/import-reading-to-supabase.ts                # requires NEXT_PUBLIC_SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { fullReadingTestSchema } from "../src/lib/test-schema";
import { validateTestForPublish } from "../src/lib/test-cms-shared";
import { evaluateAnswer } from "../src/lib/test-grader";
import type { IeltsTest } from "../src/lib/types";

const DUPLICATE_SLUGS_TO_DELETE = [
  "ielts-vol-4-academic-reading-test-7",
  "ielts-vol-4-academic-reading-test-10",
] as const;

function getArg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

function loadEnvFile(filename: string): void {
  const full = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(full)) return;
  const lines = fs.readFileSync(full, "utf-8").split(/\r?\n/);
  for (const rawLine of lines) {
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
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const inputPath = getArg(
    "input",
    "/Users/paull/Downloads/read/reading_import_ready/ALL-252-reading-merged.json"
  );
  const projectRoot = process.cwd();

  loadEnvFile(".env.local");
  loadEnvFile(".env");

  if (!fs.existsSync(inputPath)) {
    console.error(`[import-reading] Input file not found: ${inputPath}`);
    process.exit(1);
  }

  const tests = JSON.parse(fs.readFileSync(inputPath, "utf-8")) as IeltsTest[];
  console.log(`[import-reading] Loaded ${tests.length} tests from ${inputPath}`);

  const zodErrors: string[] = [];
  const cmsErrors: string[] = [];
  const missingImages: string[] = [];
  const graderSmokeFailures: string[] = [];
  const seenSlugs = new Set<string>();
  let totalQuestions = 0;
  let totalDiagrams = 0;
  let missingExplanationVi = 0;
  let missingExplanationEn = 0;

  for (const test of tests) {
    if (seenSlugs.has(test.slug)) {
      zodErrors.push(`Duplicate slug in batch: ${test.slug}`);
    }
    seenSlugs.add(test.slug);

    // 1. Strict Zod validation
    const parsed = fullReadingTestSchema.safeParse(test);
    if (!parsed.success) {
      for (const issue of parsed.error.issues.slice(0, 5)) {
        zodErrors.push(`${test.slug} [${issue.path.join(".")}]: ${issue.message}`);
      }
    }

    // 2. CMS publish validator
    const publishReport = validateTestForPublish(test);
    if (!publishReport.canPublish) {
      for (const err of publishReport.errors) {
        cmsErrors.push(`${test.slug}: ${err}`);
      }
    }

    // 3. Asset & explanation & grader checks
    for (const sec of test.sections) {
      const groupById = new Map((sec.groups ?? []).map((g) => [g.id, g]));
      for (const grp of sec.groups ?? []) {
        if (grp.diagram?.imageUrl) {
          totalDiagrams++;
          const rel = grp.diagram.imageUrl.replace(/^\/+/, "");
          const abs = path.join(projectRoot, "public", rel);
          if (!fs.existsSync(abs) || fs.statSync(abs).size < 1000) {
            missingImages.push(`${test.slug} (${grp.id}): ${grp.diagram.imageUrl}`);
          }
        }
      }
      for (const q of sec.questions) {
        totalQuestions++;
        if (!q.explanation_vi || q.explanation_vi.trim().length < 10) missingExplanationVi++;
        if (!q.explanation_en || q.explanation_en.trim().length < 10) missingExplanationEn++;

        const parentGroup = q.groupId ? groupById.get(q.groupId) : undefined;
        // Smoke-check every question's own first correctAnswer passes evaluateAnswer (for non-multi-slot)
        const isMultiSlotMcq =
          q.type === "mcq_multi" && (parentGroup?.questionIds?.length ?? 0) > 1;
        if (!isMultiSlotMcq && q.correctAnswers.length > 0) {
          const sampleAns = q.correctAnswers[0];
          const res = evaluateAnswer(sampleAns, q.correctAnswers, q.type, {
            wordLimit: parentGroup?.wordLimit,
            hasAnswerBank: Boolean(parentGroup?.answerBank?.length),
            allowNumberWordEquivalence: parentGroup?.allowNumberWordEquivalence ?? true,
          });
          if (!res.isCorrect) {
            graderSmokeFailures.push(
              `${test.slug} Q${q.number} (${q.type}): own answer "${sampleAns}" failed evaluateAnswer (wordLimitExceeded=${res.wordLimitExceeded})`
            );
          }
        }
      }
    }
  }

  console.log("[import-reading] Validation summary:", {
    testsChecked: tests.length,
    totalQuestions,
    totalDiagrams,
    zodErrors: zodErrors.length,
    cmsErrors: cmsErrors.length,
    missingImages: missingImages.length,
    graderSmokeFailures: graderSmokeFailures.length,
    missingExplanationVi,
    missingExplanationEn,
  });

  if (zodErrors.length || cmsErrors.length || missingImages.length || graderSmokeFailures.length) {
    if (zodErrors.length) {
      console.error("\n[Zod errors] (showing up to 20):");
      zodErrors.slice(0, 20).forEach((e) => console.error("  -", e));
    }
    if (cmsErrors.length) {
      console.error("\n[CMS publish errors] (showing up to 20):");
      cmsErrors.slice(0, 20).forEach((e) => console.error("  -", e));
    }
    if (missingImages.length) {
      console.error("\n[Missing diagram assets]:");
      missingImages.forEach((e) => console.error("  -", e));
    }
    if (graderSmokeFailures.length) {
      console.error("\n[Grader smoke failures]:");
      graderSmokeFailures.slice(0, 20).forEach((e) => console.error("  -", e));
    }
    process.exit(1);
  }

  if (dryRun) {
    console.log(
      `[import-reading] --dry-run PASSED 100%! Ready to upsert ${tests.length} tests and delete ${DUPLICATE_SLUGS_TO_DELETE.length} duplicate Vol 4 rows (${DUPLICATE_SLUGS_TO_DELETE.join(", ")}).`
    );
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      "[import-reading] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local or environment."
    );
    process.exit(1);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Upsert all 252 Reading tests in batches of 20 (omit `id` so existing UUIDs & test_attempts stay intact)
  const BATCH_SIZE = 20;
  let upsertedCount = 0;
  for (let i = 0; i < tests.length; i += BATCH_SIZE) {
    const batch = tests.slice(i, i + BATCH_SIZE);
    const rows = batch.map((t) => ({
      slug: t.slug,
      skill: t.skill,
      module: t.module,
      title_vi: t.title_vi,
      title_en: t.title_en,
      description_vi: t.description_vi,
      description_en: t.description_en,
      duration_minutes: t.duration_minutes,
      difficulty: t.difficulty,
      audio_url: null,
      test_data: {
        questionCount: t.questionCount,
        sections: t.sections,
        writingPrompt: null,
        speakingPrompts: null,
      },
      is_published: t.is_published,
      is_daily_eligible: Boolean(t.is_daily_eligible),
    }));

    const { error } = await admin
      .from("ielts_tests")
      .upsert(rows, { onConflict: "slug" });
    if (error) {
      throw new Error(`Upsert failed on batch ${i}-${i + batch.length - 1}: ${error.message}`);
    }
    upsertedCount += batch.length;
    console.log(`[import-reading] Upserted ${upsertedCount}/${tests.length} tests...`);
  }

  // 2. Delete the 2 duplicate Vol 4 tests
  const { data: deletedRows, error: delErr } = await admin
    .from("ielts_tests")
    .delete()
    .in("slug", [...DUPLICATE_SLUGS_TO_DELETE])
    .select("id, slug");

  if (delErr) {
    throw new Error(`Delete duplicate Vol 4 rows failed: ${delErr.message}`);
  }

  console.log(
    `[import-reading] Deleted ${deletedRows?.length ?? 0} duplicate Vol 4 row(s):`,
    deletedRows ?? []
  );
  console.log(`[import-reading] DONE! Upserted ${upsertedCount} Reading tests & removed duplicates.`);
}

main().catch((err) => {
  console.error("[import-reading] Fatal error:", err);
  process.exit(1);
});
