import "server-only";
import { logError } from "./logger";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
  isSupabaseConfigured,
} from "./supabase/server";
import {
  getBandConversionTables,
  getCourses,
  getIeltsTests,
  getAttemptTestById,
  getUserCourseProgress,
  isValidUuid,
} from "./db";
import { getVietnamDateString } from "./utils";
import { buildActivityHeatmap } from "./daily-warmup";
import { readStore, updateStore } from "./store";
import { gradeObjectiveTest, type GradedTestResult } from "./test-grader";
import { calculateOverallBand } from "./band-calculator";
import {
  formatSpeakingPartLabel,
  formatWritingTaskLabel,
  getQuestionTypeLabel,
  type AdminAnonymousAnalyticsPayload,
  type CompletedTestBadgeInfo,
  type HistorySkillFilter,
  type ProgressAttemptReviewPayload,
  type ProgressHistoryItem,
  type ProgressHistoryPage,
  type ProgressSummaryPayload,
  type QuestionTypeStatItem,
  type RecommendedPracticeItem,
} from "./progress-shared";
import type {
  IeltsSkill,
  IeltsTest,
  SessionUser,
  SpeakingEvaluation,
  WritingEvaluation,
} from "./types";

function formatShortDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  // Vietnam UTC+7 display dd/MM
  const vn = new Date(dt.getTime() + 7 * 60 * 60 * 1000);
  const dd = String(vn.getUTCDate()).padStart(2, "0");
  const mm = String(vn.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}`;
}

function roundToHalf(val: number): number {
  return Math.round(val * 2) / 2;
}

function averageOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  return roundToHalf(avg);
}

function isWritingTask1(taskType: string): boolean {
  const norm = taskType.trim().toLowerCase();
  return norm === "academic_t1" || norm === "general_t1" || norm === "task_1" || norm === "task_1_academic" || norm === "task_1_general";
}

function isWritingTask2(taskType: string): boolean {
  const norm = taskType.trim().toLowerCase();
  return norm === "task_2" || norm === "academic_t2" || norm === "general_t2";
}

/**
 * Resolves the real elapsed duration of a Writing submission from
 * `evaluation_json.elapsedSeconds`. Falls back to a bounded word-count estimate
 * only for legacy rows stored before elapsedSeconds tracking existed, keeping
 * Summary (weekly study time), History rows, and Attempt Review 100% consistent.
 */
export function resolveWritingDurationSeconds(
  elapsedSeconds: unknown,
  wordCount: number
): number {
  const parsed =
    typeof elapsedSeconds === "number"
      ? elapsedSeconds
      : typeof elapsedSeconds === "string" && elapsedSeconds.trim() !== ""
      ? Number(elapsedSeconds)
      : NaN;
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.min(86_400, Math.round(parsed));
  }
  return Math.min(2400, Math.max(300, Math.round((Math.max(0, wordCount) / 12) * 60)));
}

function isValidBandScore(band: number | null | undefined): band is number {
  return typeof band === "number" && Number.isFinite(band) && band >= 0 && band <= 9;
}

function parseNullableBand(raw: unknown, maxScore?: number): number | null {
  if (typeof maxScore === "number" && maxScore < 40) return null;
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  return isValidBandScore(n) ? n : null;
}

interface WritingSubLite {
  id: string;
  task_type: string;
  overall_band: number;
  word_count: number;
  created_at: string;
  test_slug?: string | null;
  submission_id?: string | null;
}

interface SpeakingSubLite {
  id: string;
  part: string;
  overall_band: number;
  audio_duration_sec: number;
  created_at: string;
  test_slug?: string | null;
}

/**
 * Groups paired Task 1 + Task 2 submissions (by shared `submission_id` first,
 * or same test within 10s for legacy rows) using official IELTS Writing
 * weighting: (Task 1 + Task 2 * 2) / 3, rounded to nearest 0.5.
 */
export function computeWritingSessions(subs: WritingSubLite[]): Array<{
  band: number;
  createdAt: string;
  title: string;
  taskType: string;
  latestId: string;
}> {
  const valid = subs
    .filter((w) => isValidBandScore(w.overall_band) && (w.overall_band > 0 || w.word_count > 0))
    .slice()
    .sort((a, b) => {
      const diff = Date.parse(b.created_at) - Date.parse(a.created_at);
      if (diff !== 0) return diff;
      // Deterministic tie-breaker when Task 1 & Task 2 are inserted in the same batch
      if (isWritingTask2(a.task_type) && !isWritingTask2(b.task_type)) return -1;
      if (!isWritingTask2(a.task_type) && isWritingTask2(b.task_type)) return 1;
      return b.id.localeCompare(a.id);
    });

  const used = new Set<string>();
  const sessions: Array<{ band: number; createdAt: string; title: string; taskType: string; latestId: string }> = [];

  for (let i = 0; i < valid.length; i++) {
    const item = valid[i];
    if (used.has(item.id)) continue;
    used.add(item.id);
    const ts = Date.parse(item.created_at);

    let partner: WritingSubLite | null = null;
    if (item.submission_id) {
      for (let j = i + 1; j < valid.length; j++) {
        const candidate = valid[j];
        if (used.has(candidate.id)) continue;
        if (candidate.submission_id !== item.submission_id) continue;
        const isPair =
          (isWritingTask1(item.task_type) && isWritingTask2(candidate.task_type)) ||
          (isWritingTask2(item.task_type) && isWritingTask1(candidate.task_type));
        if (isPair) {
          partner = candidate;
          break;
        }
      }
    } else {
      for (let j = i + 1; j < valid.length; j++) {
        const candidate = valid[j];
        if (used.has(candidate.id) || candidate.submission_id) continue;
        if (Math.abs(ts - Date.parse(candidate.created_at)) > 10_000) break;
        if (item.test_slug && candidate.test_slug && item.test_slug !== candidate.test_slug) {
          continue;
        }
        const isPair =
          (isWritingTask1(item.task_type) && isWritingTask2(candidate.task_type)) ||
          (isWritingTask2(item.task_type) && isWritingTask1(candidate.task_type));
        if (isPair) {
          partner = candidate;
          break;
        }
      }
    }

    if (partner) {
      used.add(partner.id);
      const t1 = isWritingTask1(item.task_type) ? item : partner;
      const t2 = isWritingTask2(item.task_type) ? item : partner;
      const weighted = roundToHalf((t1.overall_band + t2.overall_band * 2) / 3);
      sessions.push({
        band: weighted,
        createdAt: item.created_at,
        title: "Writing Task 1 & 2",
        taskType: "full_test",
        latestId: item.id,
      });
    } else {
      sessions.push({
        band: roundToHalf(item.overall_band),
        createdAt: item.created_at,
        title: formatWritingTaskLabel(item.task_type),
        taskType: item.task_type,
        latestId: item.id,
      });
    }
  }

  return sessions;
}

/**
 * Groups consecutive Speaking question submissions (<= 30 min gap, same test when known)
 * into sessions and balances across Parts present (Part 1, Part 2, Part 3) so a full
 * test doesn't drop Part 1 & Part 2 when estimating Speaking Band.
 */
export function computeSpeakingSessions(subs: SpeakingSubLite[]): Array<{
  band: number;
  createdAt: string;
  title: string;
  part: string;
  latestId: string;
}> {
  const valid = subs
    .filter((s) => isValidBandScore(s.overall_band))
    .slice()
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  const groups: SpeakingSubLite[][] = [];
  for (const item of valid) {
    const itemMs = Date.parse(item.created_at);
    const currentGroup = groups[groups.length - 1];
    if (!currentGroup) {
      groups.push([item]);
      continue;
    }
    const prevItem = currentGroup[currentGroup.length - 1];
    const lastMs = Date.parse(prevItem.created_at);
    const sameTest =
      !item.test_slug || !prevItem.test_slug || item.test_slug === prevItem.test_slug;
    if (
      sameTest &&
      Number.isFinite(itemMs) &&
      Number.isFinite(lastMs) &&
      Math.abs(lastMs - itemMs) <= 30 * 60 * 1000
    ) {
      currentGroup.push(item);
    } else {
      groups.push([item]);
    }
  }

  return groups.map((group) => {
    const byPart = new Map<string, number[]>();
    for (const row of group) {
      const p = row.part || "part_1";
      const arr = byPart.get(p) ?? [];
      arr.push(row.overall_band);
      byPart.set(p, arr);
    }
    const partAverages = Array.from(byPart.values()).map(
      (scores) => scores.reduce((a, b) => a + b, 0) / scores.length
    );
    const band = roundToHalf(
      partAverages.reduce((a, b) => a + b, 0) / Math.max(1, partAverages.length)
    );
    const distinctParts = Array.from(byPart.keys()).sort();
    const title =
      distinctParts.length > 1
        ? `Speaking (${distinctParts.length} Parts)`
        : formatSpeakingPartLabel(distinctParts[0] ?? "part_1");
    return {
      band,
      createdAt: group[0].created_at,
      title,
      part: distinctParts.length > 1 ? "full_test" : (distinctParts[0] ?? "part_1"),
      latestId: group[0].id,
    };
  });
}

type PracticeTest = {
  slug: string;
  title_vi: string;
  title_en: string;
  skill: IeltsSkill;
  breakdown: Record<string, { total: number }>;
};

// Reuse the attempt's question counts instead of downloading every question in the catalog.
function buildPracticeLinkForQuestionType(qType: string, tests: PracticeTest[]) {
  const best = tests.filter(t => t.breakdown[qType]?.total > 0)
    .sort((a, b) => b.breakdown[qType].total - a.breakdown[qType].total)[0];
  if (best) return { href: '/tests/' + best.slug, title: best.title_vi, skill: best.skill };

  const listeningTypes = new Set([
    "map_labelling",
    "note_completion",
    "table_completion",
    "flowchart_completion",
  ]);
  const fallbackSkill: IeltsSkill = listeningTypes.has(qType)
    ? "listening"
    : "reading";
  return {
    href: fallbackSkill === "listening" ? "/tests/listening" : "/tests/reading",
    skill: fallbackSkill,
  };
}

function buildRecommendations(
  questionStats: QuestionTypeStatItem[],
  estimatedBands: ProgressSummaryPayload["estimatedBands"],
  publishedTests: PracticeTest[]
): RecommendedPracticeItem[] {
  const recs: RecommendedPracticeItem[] = [];
  const usedHrefs = new Set<string>();

  // 1. Weakest question types first (accuracy < 80% or lowest accuracy)
  const sortedWeak = [...questionStats]
    .filter((s) => s.total > 0)
    .sort((a, b) => a.accuracyPercent - b.accuracyPercent || b.wrong - a.wrong);

  for (const stat of sortedWeak.slice(0, 2)) {
    const href = stat.practiceHref;
    const chosen = publishedTests.find(t => '/tests/' + t.slug === href);
    if (usedHrefs.has(href)) continue;
    usedHrefs.add(href);

    recs.push({
      reasonVi: `Dạng "${stat.labelVi}" đang đạt ${stat.accuracyPercent}% (${stat.wrong} câu sai)`,
      reasonEn: `"${stat.labelEn}" is currently at ${stat.accuracyPercent}% (${stat.wrong} missed)`,
      titleVi: chosen ? chosen.title_vi : `Luyện tập dạng ${stat.labelVi}`,
      titleEn: chosen ? chosen.title_en : `Practice ${stat.labelEn}`,
      skill: chosen?.skill ?? (href === "/tests/listening" ? "listening" : "reading"),
      href,
      weakType: stat.type,
      badgeText: `${stat.accuracyPercent}%`,
    });
  }

  // 2. Weakest overall skill (or unpracticed skill)
  const skillEntries: Array<{
    skill: IeltsSkill;
    band: number;
    href: string;
    titleVi: string;
    titleEn: string;
  }> = [
    {
      skill: "reading",
      band: estimatedBands.reading ?? -1,
      href: "/tests/reading",
      titleVi: "Làm 1 đề Reading 40 câu chuẩn máy tính",
      titleEn: "Complete a full 40-question Reading test",
    },
    {
      skill: "listening",
      band: estimatedBands.listening ?? -1,
      href: "/tests/listening",
      titleVi: "Làm 1 đề Listening 40 câu có MP3 thật",
      titleEn: "Complete a full 40-question Listening test",
    },
    {
      skill: "writing",
      band: estimatedBands.writing ?? -1,
      href: "/writing",
      titleVi: "Nộp 1 bài Writing để Onie chấm theo 4 tiêu chí",
      titleEn: "Submit a Writing essay for 4-criterion feedback from Onie",
    },
    {
      skill: "speaking",
      band: estimatedBands.speaking ?? -1,
      href: "/speaking",
      titleVi: "Ghi âm Speaking Part 1–3 chấm điểm tham khảo",
      titleEn: "Record Speaking Parts 1–3 for feedback from Onie",
    },
  ];
  skillEntries.sort((a, b) => a.band - b.band);

  for (const sk of skillEntries) {
    if (recs.length >= 3) break;
    if (usedHrefs.has(sk.href)) continue;
    usedHrefs.add(sk.href);
    recs.push({
      reasonVi:
        sk.band < 0
          ? `Bạn chưa có điểm đánh giá kỹ năng ${sk.skill.toUpperCase()}`
          : `${sk.skill.toUpperCase()} đang là kỹ năng thấp nhất (Band ${sk.band.toFixed(1)})`,
      reasonEn:
        sk.band < 0
          ? `No baseline score yet for ${sk.skill.toUpperCase()}`
          : `${sk.skill.toUpperCase()} is currently your lowest skill (Band ${sk.band.toFixed(1)})`,
      titleVi: sk.titleVi,
      titleEn: sk.titleEn,
      skill: sk.skill,
      href: sk.href,
      badgeText: sk.band < 0 ? "Mới" : `Band ${sk.band.toFixed(1)}`,
    });
  }

  return recs.slice(0, 3);
}

// =============================================================================
// 1. AGGREGATED USER PROGRESS SUMMARY (Server-side, Premium-gated, Privacy-safe)
// =============================================================================
export async function getUserProgressSummary(
  user: Pick<SessionUser, "id" | "role" | "isPremium" | "target_band" | "streak_count"> & {
    last_active_date?: string | null;
  }
): Promise<ProgressSummaryPayload> {
  const canViewPremium = Boolean(user.isPremium || user.role === "admin");
  const sevenDaysAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [courses, courseProgs] = await Promise.all([
    getCourses(false, { skipSeed: true }),
    getUserCourseProgress(user.id),
  ]);

  type LightAttempt = {
    id: string;
    test_id: string;
    test_title: string;
    practiceSlug?: string;
    practiceTitleEn?: string;
    skill: IeltsSkill;
    raw_score: number;
    max_score: number;
    band_score: number | null;
    breakdown_by_type: Record<string, { correct: number; total: number }>;
    duration_seconds: number;
    completed_at: string;
  };
  type LightDaily = {
    id: string;
    raw_score: number;
    max_score: number;
    band_score: number;
    breakdown_by_type: Record<string, { correct: number; total: number }>;
    duration_seconds: number;
    submitted_at: string;
  };
  type LightWriting = {
    id: string;
    task_type: string;
    overall_band: number;
    word_count: number;
    elapsed_seconds?: number | null;
    test_slug?: string | null;
    submission_id?: string | null;
    created_at: string;
  };
  type LightSpeaking = {
    id: string;
    part: string;
    overall_band: number;
    audio_duration_sec: number;
    test_slug?: string | null;
    created_at: string;
  };

  let attempts: LightAttempt[] = [];
  let dailyAttempts: LightDaily[] = [];
  let writingSubs: LightWriting[] = [];
  let speakingSubs: LightSpeaking[] = [];
  let testsTotalCount = 0;
  let dailyTotalCount = 0;
  let writingTotalCount = 0;
  let speakingTotalCount = 0;
  let flashcardsTotal = 0;
  let flashcardsLearned = 0;
  const typeTotals: Record<string, { correct: number; total: number }> = {};

  if (!isSupabaseConfigured()) {
    const store = readStore();
    const published = new Map(store.ielts_tests.filter(t => t.is_published).map(t => [t.id, t]));
    attempts = store.test_attempts
      .filter((a) => a.user_id === user.id)
      .sort((a, b) => Date.parse(b.completed_at) - Date.parse(a.completed_at))
      .map((a) => ({
        id: a.id,
        test_id: a.test_id,
        test_title: a.test_title,
        practiceSlug: published.get(a.test_id)?.slug,
        practiceTitleEn: published.get(a.test_id)?.title_en,
        skill: a.skill,
        raw_score: a.raw_score,
        max_score: a.max_score,
        band_score: parseNullableBand(a.band_score, a.max_score),
        breakdown_by_type: a.breakdown_by_type ?? {},
        duration_seconds: a.duration_seconds,
        completed_at: a.completed_at,
      }));

    dailyAttempts = store.daily_exam_attempts
      .filter((d) => d.user_id === user.id && d.is_completed)
      .map((d) => ({
        id: d.id,
        raw_score: d.raw_score,
        max_score: d.max_score,
        band_score: d.band_score,
        breakdown_by_type: d.breakdown_by_type ?? {},
        duration_seconds: d.duration_seconds,
        submitted_at: d.submitted_at || d.started_at,
      }));

    writingSubs = store.writing_submissions
      .filter((w) => w.user_id === user.id)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((w) => ({
        id: w.id,
        task_type: w.task_type,
        overall_band: w.overall_band,
        word_count: w.word_count,
        elapsed_seconds: w.evaluation?.elapsedSeconds ?? null,
        test_slug: (w.evaluation as { testSlug?: string } | undefined)?.testSlug ?? null,
        submission_id: w.submission_id ?? null,
        created_at: w.created_at,
      }));

    speakingSubs = store.speaking_submissions
      .filter((s) => s.user_id === user.id)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((s) => ({
        id: s.id,
        part: s.part,
        overall_band: s.overall_band,
        audio_duration_sec: s.audio_duration_sec,
        test_slug: (s.evaluation as { testSlug?: string } | undefined)?.testSlug ?? null,
        created_at: s.created_at,
      }));

    testsTotalCount = attempts.length;
    dailyTotalCount = dailyAttempts.length;
    writingTotalCount = writingSubs.length;
    speakingTotalCount = speakingSubs.length;

    const userCards = store.flashcards.filter((c) => c.user_id === user.id);
    flashcardsTotal = userCards.length;
    flashcardsLearned = userCards.filter((c) => c.repetitions > 0).length;

    const normalizedAnswers = (store.test_attempt_answers ?? []).filter(
      (r) => r.user_id === user.id
    );
    if (normalizedAnswers.length > 0) {
      for (const r of normalizedAnswers) {
        if (!typeTotals[r.question_type]) {
          typeTotals[r.question_type] = { correct: 0, total: 0 };
        }
        typeTotals[r.question_type].total += 1;
        if (r.is_correct) typeTotals[r.question_type].correct += 1;
      }
    } else {
      for (const a of attempts) {
        for (const [k, st] of Object.entries(a.breakdown_by_type)) {
          if (!typeTotals[k]) typeTotals[k] = { correct: 0, total: 0 };
          typeTotals[k].correct += st.correct;
          typeTotals[k].total += st.total;
        }
      }
    }
  } else if (isValidUuid(user.id)) {
    const sb = await createSupabaseServerClient();
    if (sb) {
      // Lightweight column-projected queries backed by composite user_id indexes (NO full JSON essays/answers fetched!)
      const [attRes, dailyRes, wrRes, spRes, fcTotalRes, fcLearnedRes, ansRes] =
        await Promise.all([
          sb
            .from("test_attempts")
            .select(
              "id, test_id, skill, raw_score, max_score, band_score, breakdown_by_type, duration_seconds, completed_at, ielts_tests(slug, title_vi, title_en, is_published)",
              { count: "exact" }
            )
            .eq("user_id", user.id)
            .order("completed_at", { ascending: false })
            .limit(200),
          sb
            .from("daily_exam_attempts")
            .select(
              "id, raw_score, max_score, band_score, breakdown_by_type, duration_seconds, submitted_at, started_at, is_completed",
              { count: "exact" }
            )
            .eq("user_id", user.id)
            .eq("is_completed", true)
            .order("submitted_at", { ascending: false })
            .limit(100),
          sb
            .from("writing_submissions")
            .select(
              "id, task_type, overall_band, word_count, created_at, submission_id, test_slug:evaluation_json->>testSlug, elapsed_seconds:evaluation_json->>elapsedSeconds",
              { count: "exact" }
            )
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
            .limit(100),
          sb
            .from("speaking_submissions")
            .select("id, part, overall_band, audio_duration_sec, created_at, test_slug:evaluation_json->>testSlug", {
              count: "exact",
            })
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
            .limit(100),
          sb
            .from("flashcards")
            .select("id", { count: "exact", head: true })
            .eq("user_id", user.id),
          sb
            .from("flashcards")
            .select("id", { count: "exact", head: true })
            .eq("user_id", user.id)
            .gt("repetitions", 0),
          sb
            .from("test_attempt_answers")
            .select("question_type, is_correct")
            .eq("user_id", user.id)
            .limit(2500),
        ]);

      attempts = (attRes.data ?? []).map((row) => {
        const joined = row.ielts_tests as { slug?: string; title_vi?: string; title_en?: string; is_published?: boolean } | null;
        return {
          id: String(row.id),
          test_id: String(row.test_id),
          test_title: String(joined?.title_vi ?? "IELTS Test"),
          practiceSlug: joined?.is_published ? joined.slug : undefined,
          practiceTitleEn: joined?.title_en,
          skill: row.skill as IeltsSkill,
          raw_score: Number(row.raw_score ?? 0),
          max_score: Number(row.max_score ?? 40),
          band_score: parseNullableBand(row.band_score, Number(row.max_score ?? 40)),
          breakdown_by_type:
            (row.breakdown_by_type as Record<
              string,
              { correct: number; total: number }
            >) ?? {},
          duration_seconds: Number(row.duration_seconds ?? 0),
          completed_at: String(row.completed_at),
        };
      });

      dailyAttempts = (dailyRes.data ?? []).map((row) => ({
        id: String(row.id),
        raw_score: Number(row.raw_score ?? 0),
        max_score: Number(row.max_score ?? 10),
        band_score: Number(row.band_score ?? 0),
        breakdown_by_type:
          (row.breakdown_by_type as Record<string, { correct: number; total: number }>) ?? {},
        duration_seconds: Number(row.duration_seconds ?? 0),
        submitted_at: String(row.submitted_at || row.started_at),
      }));

      writingSubs = (wrRes.data ?? []).map((row) => {
        const rec = row as Record<string, unknown>;
        const rawElapsed = rec.elapsed_seconds;
        const parsedElapsed = rawElapsed != null && String(rawElapsed).trim() !== "" ? Number(rawElapsed) : null;
        return {
          id: String(row.id),
          task_type: String(row.task_type),
          overall_band: Number(row.overall_band ?? 0),
          word_count: Number(row.word_count ?? 0),
          elapsed_seconds: parsedElapsed !== null && Number.isFinite(parsedElapsed) ? parsedElapsed : null,
          test_slug: typeof rec.test_slug === "string" && rec.test_slug.trim() ? rec.test_slug.trim() : null,
          submission_id: typeof rec.submission_id === "string" && rec.submission_id.trim() ? rec.submission_id.trim() : null,
          created_at: String(row.created_at),
        };
      });

      speakingSubs = (spRes.data ?? []).map((row) => {
        const rec = row as Record<string, unknown>;
        return {
          id: String(row.id),
          part: String(row.part),
          overall_band: Number(row.overall_band ?? 0),
          audio_duration_sec: Number(row.audio_duration_sec ?? 0),
          test_slug: typeof rec.test_slug === "string" && rec.test_slug.trim() ? rec.test_slug.trim() : null,
          created_at: String(row.created_at),
        };
      });

      testsTotalCount = attRes.count ?? attempts.length;
      dailyTotalCount = dailyRes.count ?? dailyAttempts.length;
      writingTotalCount = wrRes.count ?? writingSubs.length;
      speakingTotalCount = spRes.count ?? speakingSubs.length;

      flashcardsTotal = fcTotalRes.count ?? 0;
      flashcardsLearned = fcLearnedRes.count ?? 0;

      // Prefer normalized test_attempt_answers (migration 0006); fallback to breakdown_by_type
      if (!ansRes.error && Array.isArray(ansRes.data) && ansRes.data.length > 0) {
        for (const r of ansRes.data) {
          const qt = String(r.question_type || "");
          if (!qt) continue;
          if (!typeTotals[qt]) typeTotals[qt] = { correct: 0, total: 0 };
          typeTotals[qt].total += 1;
          if (r.is_correct) typeTotals[qt].correct += 1;
        }
      } else {
        for (const a of attempts) {
          for (const [k, st] of Object.entries(a.breakdown_by_type)) {
            if (!typeTotals[k]) typeTotals[k] = { correct: 0, total: 0 };
            typeTotals[k].correct += st.correct;
            typeTotals[k].total += st.total;
          }
        }
      }
    }
  }

  // Merge any daily breakdown_by_type into typeTotals
  for (const d of dailyAttempts) {
    for (const [k, st] of Object.entries(d.breakdown_by_type ?? {})) {
      if (!typeTotals[k]) typeTotals[k] = { correct: 0, total: 0 };
      typeTotals[k].correct += st.correct;
      typeTotals[k].total += st.total;
    }
  }

  // Weekly study time (last 7 days)
  const sevenDaysMs = Date.parse(sevenDaysAgoIso);
  const weeklyStudySeconds =
    attempts
      .filter((a) => Date.parse(a.completed_at) >= sevenDaysMs)
      .reduce((sum, a) => sum + Math.max(0, a.duration_seconds), 0) +
    dailyAttempts
      .filter((d) => Date.parse(d.submitted_at) >= sevenDaysMs)
      .reduce((sum, d) => sum + Math.max(0, d.duration_seconds), 0) +
    speakingSubs
      .filter((s) => Date.parse(s.created_at) >= sevenDaysMs)
      .reduce((sum, s) => sum + Math.max(30, s.audio_duration_sec), 0) +
    writingSubs
      .filter((w) => Date.parse(w.created_at) >= sevenDaysMs)
      .reduce(
        (sum, w) => sum + resolveWritingDurationSeconds(w.elapsed_seconds, w.word_count),
        0
      );

  // Skill band averages (last 5 recent official/graded entries, preserving genuine 0.0 full-test scores)
  const fullReading = attempts.filter(
    (a): a is LightAttempt & { band_score: number } =>
      a.skill === "reading" && a.max_score >= 40 && isValidBandScore(a.band_score)
  );
  const fullListening = attempts.filter(
    (a): a is LightAttempt & { band_score: number } =>
      a.skill === "listening" && a.max_score >= 40 && isValidBandScore(a.band_score)
  );

  const writingSessions = computeWritingSessions(writingSubs);
  const speakingSessions = computeSpeakingSessions(speakingSubs);

  const readingBand = averageOrNull(fullReading.slice(0, 5).map((a) => a.band_score));
  const listeningBand = averageOrNull(
    fullListening.slice(0, 5).map((a) => a.band_score)
  );
  const writingBand = averageOrNull(
    writingSessions.slice(0, 5).map((w) => w.band)
  );
  const speakingBand = averageOrNull(
    speakingSessions.slice(0, 5).map((s) => s.band)
  );

  const availableBands = [readingBand, listeningBand, writingBand, speakingBand].filter(
    (v): v is number => v !== null
  );
  const overallBand =
    readingBand !== null &&
    listeningBand !== null &&
    writingBand !== null &&
    speakingBand !== null
      ? calculateOverallBand({
          listening: listeningBand,
          reading: readingBand,
          writing: writingBand,
          speaking: speakingBand,
        }).overall
      : averageOrNull(availableBands);

  const latestReading = attempts.find((a) => a.skill === "reading") ?? null;
  const latestListening = attempts.find((a) => a.skill === "listening") ?? null;
  const latestWriting = writingSessions[0] ?? null;
  const latestSpeaking = speakingSessions[0] ?? null;

  // Build Premium analytics ONLY when server verifies canViewPremium
  const allChartPointsCount =
    fullReading.length +
    fullListening.length +
    writingSessions.length +
    speakingSessions.length;

  let charts: ProgressSummaryPayload["charts"] = null;
  let questionTypeStats: QuestionTypeStatItem[] | null = null;
  let recommendations: RecommendedPracticeItem[] | null = null;

  if (canViewPremium) {
    charts = {
      reading: fullReading
        .slice(0, 15)
        .reverse()
        .map((a) => ({
          date: a.completed_at,
          label: formatShortDate(a.completed_at),
          band: a.band_score,
          title: a.test_title,
        })),
      listening: fullListening
        .slice(0, 15)
        .reverse()
        .map((a) => ({
          date: a.completed_at,
          label: formatShortDate(a.completed_at),
          band: a.band_score,
          title: a.test_title,
        })),
      writing: writingSessions
        .slice(0, 15)
        .reverse()
        .map((w) => ({
          date: w.createdAt,
          label: formatShortDate(w.createdAt),
          band: w.band,
          title: w.title,
        })),
      speaking: speakingSessions
        .slice(0, 15)
        .reverse()
        .map((s) => ({
          date: s.createdAt,
          label: formatShortDate(s.createdAt),
          band: s.band,
          title: s.title,
        })),
    };

    const publishedTests = attempts.flatMap(a => a.practiceSlug ? [{
      slug: a.practiceSlug,
      skill: a.skill,
      title_vi: a.test_title,
      title_en: a.practiceTitleEn || a.test_title,
      breakdown: a.breakdown_by_type,
    }] : []);
    questionTypeStats = Object.entries(typeTotals)
      .filter(([, st]) => st.total > 0)
      .map(([type, st]) => {
        const accuracyPercent = Math.round((st.correct / st.total) * 100);
        const practice = buildPracticeLinkForQuestionType(type, publishedTests);
        return {
          type,
          labelVi: getQuestionTypeLabel(type, false),
          labelEn: getQuestionTypeLabel(type, true),
          correct: st.correct,
          wrong: Math.max(0, st.total - st.correct),
          total: st.total,
          accuracyPercent,
          practiceHref: practice.href,
          practiceTestTitle: practice.title,
        };
      })
      .sort(
        (a, b) =>
          a.accuracyPercent - b.accuracyPercent || b.wrong - a.wrong
      );

    recommendations = buildRecommendations(
      questionTypeStats,
      {
        reading: readingBand,
        listening: listeningBand,
        writing: writingBand,
        speaking: speakingBand,
        overall: overallBand,
      },
      publishedTests
    );
  }

  const vnToday = getVietnamDateString();
  const isSameVnDay = (iso: string) => {
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return false;
    return new Date(ms + 7 * 60 * 60 * 1000).toISOString().slice(0, 10) === vnToday;
  };
  const allActivityTimestamps: Array<string | null | undefined> = [
    ...attempts.map((a) => a.completed_at),
    ...dailyAttempts.map((d) => d.submitted_at),
    ...writingSubs.map((w) => w.created_at),
    ...speakingSubs.map((s) => s.created_at),
  ];
  const hasSubmissionToday = allActivityTimestamps.some(
    (ts) => typeof ts === "string" && isSameVnDay(ts)
  );
  if (!hasSubmissionToday && user.last_active_date?.slice(0, 10) === vnToday) {
    allActivityTimestamps.push(vnToday);
  }
  const activityHeatmap = buildActivityHeatmap(allActivityTimestamps, vnToday, 12);
  const todayQuestSignals = {
    activeToday: activityHeatmap.activeToday,
    practiceDone: attempts.some((a) => isSameVnDay(a.completed_at)),
    breakthroughDone:
      dailyAttempts.some((d) => isSameVnDay(d.submitted_at)) ||
      writingSubs.some((w) => isSameVnDay(w.created_at)) ||
      speakingSubs.some((s) => isSameVnDay(s.created_at)),
  };

  return {
    isPremium: canViewPremium,
    targetBand: Number(user.target_band ?? 7.0),
    streakCount: Number(user.streak_count ?? 0),
    weeklyStudySeconds,
    activityHeatmap,
    todayQuestSignals,
    counts: {
      testsCompleted: testsTotalCount,
      dailyExamsCompleted: dailyTotalCount,
      writingCount: writingTotalCount,
      speakingCount: speakingTotalCount,
      flashcardsTotal,
      flashcardsLearned,
    },
    estimatedBands: {
      reading: readingBand,
      listening: listeningBand,
      writing: writingBand,
      speaking: speakingBand,
      overall: overallBand,
    },
    latestScores: {
      reading: latestReading
        ? {
            band:
              latestReading.max_score >= 40 && isValidBandScore(latestReading.band_score)
                ? latestReading.band_score
                : null,
            rawScore: latestReading.raw_score,
            maxScore: latestReading.max_score,
            completedAt: latestReading.completed_at,
            title: latestReading.test_title,
          }
        : null,
      listening: latestListening
        ? {
            band:
              latestListening.max_score >= 40 && isValidBandScore(latestListening.band_score)
                ? latestListening.band_score
                : null,
            rawScore: latestListening.raw_score,
            maxScore: latestListening.max_score,
            completedAt: latestListening.completed_at,
            title: latestListening.test_title,
          }
        : null,
      writing: latestWriting
        ? {
            band: latestWriting.band,
            taskType: latestWriting.taskType,
            completedAt: latestWriting.createdAt,
          }
        : null,
      speaking: latestSpeaking
        ? {
            band: latestSpeaking.band,
            part: latestSpeaking.part,
            completedAt: latestSpeaking.createdAt,
          }
        : null,
    },
    charts,
    questionTypeStats,
    recommendations,
    lockedMeta: {
      trackedQuestionTypesCount: Object.keys(typeTotals).length,
      chartPointsCount: allChartPointsCount,
    },
    courseProgress: courses.slice(0, 6).map((c) => {
      const prog = courseProgs.find((p) => p.course_id === c.id);
      return {
        courseId: c.id,
        slug: c.slug,
        titleVi: c.title_vi,
        titleEn: c.title_en,
        progressPercent: prog?.progress_percent ?? 0,
      };
    }),
  };
}

// =============================================================================
// 2. SERVER-SIDE PAGINATED & FILTERED HISTORY (Never loads all rows to client)
// =============================================================================
export async function getUserProgressHistory(
  userId: string,
  options: {
    skill?: HistorySkillFilter;
    page?: number;
    pageSize?: number;
  } = {}
): Promise<ProgressHistoryPage> {
  const skill: HistorySkillFilter = options.skill ?? "all";
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const pageSize = Math.max(5, Math.min(25, Math.floor(options.pageSize ?? 10)));
  const offset = (page - 1) * pageSize;

  if (!isSupabaseConfigured()) {
    const store = readStore();
    const all: ProgressHistoryItem[] = [];

    if (skill === "all" || skill === "reading" || skill === "listening") {
      for (const a of store.test_attempts) {
        if (a.user_id !== userId) continue;
        if (skill !== "all" && a.skill !== skill) continue;
        all.push({
          id: a.id,
          kind: "test",
          skill: a.skill,
          title: a.test_title,
          subtitle: `${a.raw_score}/${a.max_score} câu đúng`,
          testSlug: a.test_slug,
          rawScore: a.raw_score,
          maxScore: a.max_score,
          bandScore: a.max_score >= 40 ? a.band_score : null,
          durationSeconds: a.duration_seconds,
          completedAt: a.completed_at,
        });
      }
    }

    if (skill === "all" || skill === "daily") {
      for (const d of store.daily_exam_attempts) {
        if (d.user_id !== userId || !d.is_completed) continue;
        all.push({
          id: d.id,
          kind: "daily",
          skill: "reading",
          title: `Đề thi mỗi ngày (${d.exam_date})`,
          subtitle: `${d.raw_score}/${d.max_score} câu đúng`,
          testSlug: d.test_slug,
          rawScore: d.raw_score,
          maxScore: d.max_score,
          bandScore: d.band_score != null ? d.band_score : null,
          durationSeconds: d.duration_seconds,
          completedAt: d.submitted_at || d.started_at,
        });
      }
    }

    if (skill === "all" || skill === "writing") {
      for (const w of store.writing_submissions) {
        if (w.user_id !== userId) continue;
        all.push({
          id: w.id,
          kind: "writing",
          skill: "writing",
          title: formatWritingTaskLabel(w.task_type),
          subtitle: `${w.word_count} từ · ${w.prompt_text.slice(0, 65)}`,
          bandScore: w.overall_band,
          durationSeconds: resolveWritingDurationSeconds(
            w.evaluation?.elapsedSeconds,
            w.word_count
          ),
          completedAt: w.created_at,
          isPublic: w.is_public,
        });
      }
    }

    if (skill === "all" || skill === "speaking") {
      for (const s of store.speaking_submissions) {
        if (s.user_id !== userId) continue;
        all.push({
          id: s.id,
          kind: "speaking",
          skill: "speaking",
          title: formatSpeakingPartLabel(s.part),
          subtitle: s.prompt_text.slice(0, 75),
          bandScore: s.overall_band,
          durationSeconds: s.audio_duration_sec,
          completedAt: s.created_at,
          isPublic: s.is_public,
        });
      }
    }

    all.sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
    const total = all.length;
    return {
      items: all.slice(offset, offset + pageSize),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  if (!isValidUuid(userId)) {
    return { items: [], total: 0, page, pageSize, totalPages: 1 };
  }
  const sb = await createSupabaseServerClient();
  if (!sb) {
    return { items: [], total: 0, page, pageSize, totalPages: 1 };
  }

  // Single-table direct SQL pagination when filtered by a specific skill
  if (skill === "reading" || skill === "listening") {
    const { data, count } = await sb
      .from("test_attempts")
      .select(
        "id, skill, raw_score, max_score, band_score, duration_seconds, completed_at, ielts_tests(slug, title_vi)",
        { count: "exact" }
      )
      .eq("user_id", userId)
      .eq("skill", skill)
      .order("completed_at", { ascending: false })
      .range(offset, offset + pageSize - 1);

    const total = count ?? 0;
    const items: ProgressHistoryItem[] = (data ?? []).map((row) => {
      const joined = row.ielts_tests as { slug?: string; title_vi?: string } | null;
      const maxScore = Number(row.max_score ?? 40);
      return {
        id: String(row.id),
        kind: "test",
        skill: row.skill as IeltsSkill,
        title: String(joined?.title_vi ?? "IELTS Test"),
        subtitle: `${row.raw_score}/${maxScore} câu đúng`,
        testSlug: joined?.slug ? String(joined.slug) : undefined,
        rawScore: Number(row.raw_score ?? 0),
        maxScore,
        bandScore: maxScore >= 40 ? Number(row.band_score ?? 0) : null,
        durationSeconds: Number(row.duration_seconds ?? 0),
        completedAt: String(row.completed_at),
      };
    });
    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  if (skill === "writing") {
    const { data, count } = await sb
      .from("writing_submissions")
      .select(
        "id, task_type, prompt_text, word_count, overall_band, is_public, created_at, elapsed_seconds:evaluation_json->>elapsedSeconds",
        {
          count: "exact",
        }
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(offset, offset + pageSize - 1);

    const total = count ?? 0;
    const items: ProgressHistoryItem[] = (data ?? []).map((row) => ({
      id: String(row.id),
      kind: "writing",
      skill: "writing",
      title: formatWritingTaskLabel(String(row.task_type)),
      subtitle: `${row.word_count} từ · ${String(row.prompt_text ?? "").slice(0, 65)}`,
      bandScore: Number(row.overall_band ?? 0),
      durationSeconds: resolveWritingDurationSeconds(
        (row as Record<string, unknown>).elapsed_seconds,
        Number(row.word_count ?? 150)
      ),
      completedAt: String(row.created_at),
      isPublic: Boolean(row.is_public),
    }));
    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  if (skill === "speaking") {
    const { data, count } = await sb
      .from("speaking_submissions")
      .select("id, part, prompt_text, audio_duration_sec, overall_band, is_public, created_at", {
        count: "exact",
      })
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(offset, offset + pageSize - 1);

    const total = count ?? 0;
    const items: ProgressHistoryItem[] = (data ?? []).map((row) => ({
      id: String(row.id),
      kind: "speaking",
      skill: "speaking",
      title: formatSpeakingPartLabel(String(row.part)),
      subtitle: String(row.prompt_text ?? "").slice(0, 75),
      bandScore: Number(row.overall_band ?? 0),
      durationSeconds: Number(row.audio_duration_sec ?? 0),
      completedAt: String(row.created_at),
      isPublic: Boolean(row.is_public),
    }));
    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  if (skill === "daily") {
    const { data, count } = await sb
      .from("daily_exam_attempts")
      .select(
        "id, raw_score, max_score, band_score, duration_seconds, submitted_at, started_at, daily_exams(exam_date, title_vi, ielts_tests(slug, skill))",
        { count: "exact" }
      )
      .eq("user_id", userId)
      .eq("is_completed", true)
      .order("submitted_at", { ascending: false })
      .range(offset, offset + pageSize - 1);

    const total = count ?? 0;
    const items: ProgressHistoryItem[] = (data ?? []).map((row) => {
      const de = row.daily_exams as {
        exam_date?: string;
        title_vi?: string;
        ielts_tests?: { slug?: string; skill?: IeltsSkill } | null;
      } | null;
      const maxScore = Number(row.max_score ?? 10);
      return {
        id: String(row.id),
        kind: "daily",
        skill: de?.ielts_tests?.skill === "listening" ? "listening" : "reading",
        title: de?.title_vi || `Đề thi mỗi ngày (${de?.exam_date ?? ""})`,
        subtitle: `${row.raw_score}/${maxScore} câu đúng · Đề mỗi ngày`,
        testSlug: de?.ielts_tests?.slug,
        rawScore: Number(row.raw_score ?? 0),
        maxScore,
        bandScore: Number(row.band_score ?? 0) > 0 ? Number(row.band_score) : null,
        durationSeconds: Number(row.duration_seconds ?? 0),
        completedAt: String(row.submitted_at || row.started_at),
      };
    });
    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  // "all" combined view: bounded top-N slice per indexed table (offset + pageSize) + exact totals
  const fetchLimit = offset + pageSize;
  const [attRes, dailyRes, wrRes, spRes] = await Promise.all([
    sb
      .from("test_attempts")
      .select(
        "id, skill, raw_score, max_score, band_score, duration_seconds, completed_at, ielts_tests(slug, title_vi)",
        { count: "exact" }
      )
      .eq("user_id", userId)
      .order("completed_at", { ascending: false })
      .limit(fetchLimit),
    sb
      .from("daily_exam_attempts")
      .select(
        "id, raw_score, max_score, band_score, duration_seconds, submitted_at, started_at, daily_exams(exam_date, title_vi, ielts_tests(slug, skill))",
        { count: "exact" }
      )
      .eq("user_id", userId)
      .eq("is_completed", true)
      .order("submitted_at", { ascending: false })
      .limit(fetchLimit),
    sb
      .from("writing_submissions")
      .select(
        "id, task_type, prompt_text, word_count, overall_band, is_public, created_at, elapsed_seconds:evaluation_json->>elapsedSeconds",
        {
          count: "exact",
        }
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(fetchLimit),
    sb
      .from("speaking_submissions")
      .select("id, part, prompt_text, audio_duration_sec, overall_band, is_public, created_at", {
        count: "exact",
      })
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(fetchLimit),
  ]);

  const combined: ProgressHistoryItem[] = [
    ...(attRes.data ?? []).map((row) => {
      const joined = row.ielts_tests as { slug?: string; title_vi?: string } | null;
      const maxScore = Number(row.max_score ?? 40);
      return {
        id: String(row.id),
        kind: "test" as const,
        skill: row.skill as IeltsSkill,
        title: String(joined?.title_vi ?? "IELTS Test"),
        subtitle: `${row.raw_score}/${maxScore} câu đúng`,
        testSlug: joined?.slug ? String(joined.slug) : undefined,
        rawScore: Number(row.raw_score ?? 0),
        maxScore,
        bandScore: maxScore >= 40 ? Number(row.band_score ?? 0) : null,
        durationSeconds: Number(row.duration_seconds ?? 0),
        completedAt: String(row.completed_at),
      };
    }),
    ...(dailyRes.data ?? []).map((row) => {
      const de = row.daily_exams as {
        exam_date?: string;
        title_vi?: string;
        ielts_tests?: { slug?: string; skill?: IeltsSkill } | null;
      } | null;
      const maxScore = Number(row.max_score ?? 10);
      return {
        id: String(row.id),
        kind: "daily" as const,
        skill: (de?.ielts_tests?.skill === "listening" ? "listening" : "reading") as IeltsSkill,
        title: de?.title_vi || `Đề thi mỗi ngày (${de?.exam_date ?? ""})`,
        subtitle: `${row.raw_score}/${maxScore} câu đúng · Đề mỗi ngày`,
        testSlug: de?.ielts_tests?.slug,
        rawScore: Number(row.raw_score ?? 0),
        maxScore,
        bandScore: Number(row.band_score ?? 0) > 0 ? Number(row.band_score) : null,
        durationSeconds: Number(row.duration_seconds ?? 0),
        completedAt: String(row.submitted_at || row.started_at),
      };
    }),
    ...(wrRes.data ?? []).map((row) => ({
      id: String(row.id),
      kind: "writing" as const,
      skill: "writing" as const,
      title: formatWritingTaskLabel(String(row.task_type)),
      subtitle: `${row.word_count} từ · ${String(row.prompt_text ?? "").slice(0, 65)}`,
      bandScore: Number(row.overall_band ?? 0),
      durationSeconds: resolveWritingDurationSeconds(
        (row as Record<string, unknown>).elapsed_seconds,
        Number(row.word_count ?? 150)
      ),
      completedAt: String(row.created_at),
      isPublic: Boolean(row.is_public),
    })),
    ...(spRes.data ?? []).map((row) => ({
      id: String(row.id),
      kind: "speaking" as const,
      skill: "speaking" as const,
      title: formatSpeakingPartLabel(String(row.part)),
      subtitle: String(row.prompt_text ?? "").slice(0, 75),
      bandScore: Number(row.overall_band ?? 0),
      durationSeconds: Number(row.audio_duration_sec ?? 0),
      completedAt: String(row.created_at),
      isPublic: Boolean(row.is_public),
    })),
  ];

  combined.sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
  const total =
    (attRes.count ?? 0) +
    (dailyRes.count ?? 0) +
    (wrRes.count ?? 0) +
    (spRes.count ?? 0);

  return {
    items: combined.slice(offset, offset + pageSize),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

// =============================================================================
// 3. OWN-ONLY ATTEMPT REVIEW (Answers + Correct Keys + Explanations)
// =============================================================================
function readGradeSnapshot(value: unknown): GradedTestResult | null {
  const grade = value as Partial<GradedTestResult> | null;
  if (!Array.isArray(grade?.details) || !grade.details.length ||
      !grade.details.every(d => typeof d?.questionId === "string" && typeof d.type === "string"
        && Array.isArray(d.acceptedAnswers) && typeof d.isCorrect === "boolean")) return null;
  return grade as GradedTestResult;
}

export async function getUserAttemptReview(
  userId: string,
  kind: "test" | "daily" | "writing" | "speaking",
  id: string
): Promise<ProgressAttemptReviewPayload | null> {
  if (!isSupabaseConfigured()) {
    const store = readStore();
    if (kind === "test") {
      const att = store.test_attempts.find(
        (a) => a.id === id && a.user_id === userId
      );
      if (!att) return null;
      const test = store.ielts_tests.find(
        (t) => t.id === att.test_id || t.slug === att.test_slug
      );
      const graded = readGradeSnapshot(att.submission_result) ?? (test
        ? gradeObjectiveTest(test, att.answers ?? {}, store.band_conversion_tables)
        : null);
      const qPromptMap = new Map(
        (test?.sections ?? [])
          .flatMap((s) => s.questions)
          .map((q) => [q.id, q.prompt])
      );
      return {
        kind: "test",
        id: att.id,
        title: att.test_title,
        skill: att.skill,
        completedAt: att.completed_at,
        durationSeconds: att.duration_seconds,
        rawScore: att.raw_score,
        maxScore: att.max_score,
        bandScore: att.max_score >= 40 ? att.band_score : null,
        testSlug: att.test_slug,
        breakdownByType: att.breakdown_by_type,
        questionDetails: graded?.details.map((d) => ({
          questionId: d.questionId,
          number: d.number,
          type: d.type,
          prompt: qPromptMap.get(d.questionId) ?? "",
          userAnswer: d.userAnswer,
          acceptedAnswers: d.acceptedAnswers,
          isCorrect: d.isCorrect,
          explanationVi: d.explanation_vi,
          explanationEn: d.explanation_en,
          sectionRef: d.sectionRef,
        })),
      };
    }

    if (kind === "daily") {
      const d = store.daily_exam_attempts.find(
        (a) => a.id === id && a.user_id === userId && a.is_completed
      );
      if (!d) return null;
      const test = store.ielts_tests.find((t) => t.slug === d.test_slug);
      const sprintTest =
        test && test.sections.length > 0
          ? { ...test, sections: [test.sections[0]] }
          : test;
      const graded = sprintTest
        ? gradeObjectiveTest(sprintTest, d.answers ?? {}, store.band_conversion_tables)
        : null;
      const qPromptMap = new Map(
        (sprintTest?.sections ?? [])
          .flatMap((s) => s.questions)
          .map((q) => [q.id, q.prompt])
      );
      return {
        kind: "daily",
        id: d.id,
        title: `Đề thi mỗi ngày (${d.exam_date})`,
        skill: sprintTest?.skill ?? "reading",
        completedAt: d.submitted_at || d.started_at,
        durationSeconds: d.duration_seconds,
        rawScore: d.raw_score,
        maxScore: d.max_score,
        bandScore: d.band_score != null ? d.band_score : null,
        testSlug: d.test_slug,
        breakdownByType: graded?.breakdownByType ?? d.breakdown_by_type,
        questionDetails: graded?.details.map((det) => ({
          questionId: det.questionId,
          number: det.number,
          type: det.type,
          prompt: qPromptMap.get(det.questionId) ?? "",
          userAnswer: det.userAnswer,
          acceptedAnswers: det.acceptedAnswers,
          isCorrect: det.isCorrect,
          explanationVi: det.explanation_vi,
          explanationEn: det.explanation_en,
          sectionRef: det.sectionRef,
        })),
      };
    }

    if (kind === "writing") {
      const w = store.writing_submissions.find(
        (s) => s.id === id && s.user_id === userId
      );
      if (!w) return null;
      const evExt = w.evaluation as WritingEvaluation & {
        strengthsVi?: string[];
        improvementsVi?: string[];
        testSlug?: string;
        elapsedSeconds?: number;
      };
      return {
        kind: "writing",
        id: w.id,
        title: formatWritingTaskLabel(w.task_type),
        skill: "writing",
        testSlug: evExt.testSlug,
        completedAt: w.created_at,
        durationSeconds: resolveWritingDurationSeconds(
          evExt.elapsedSeconds,
          w.word_count
        ),
        bandScore: w.overall_band,
        writingReview: {
          taskType: w.task_type,
          promptText: w.prompt_text,
          essayText: w.essay_text,
          wordCount: w.word_count,
          isPublic: w.is_public,
          chartImageUrl: w.chart_image_url ?? undefined,
          summaryVi: w.evaluation.summaryVi,
          strengthsVi: evExt.strengthsVi,
          improvementsVi: evExt.improvementsVi,
          criteria: {
            taskResponse: {
              band: w.evaluation.criteria.taskResponse.band,
              feedbackVi: w.evaluation.criteria.taskResponse.feedbackVi,
            },
            coherenceCohesion: {
              band: w.evaluation.criteria.coherenceCohesion.band,
              feedbackVi: w.evaluation.criteria.coherenceCohesion.feedbackVi,
            },
            lexicalResource: {
              band: w.evaluation.criteria.lexicalResource.band,
              feedbackVi: w.evaluation.criteria.lexicalResource.feedbackVi,
            },
            grammaticalRange: {
              band: w.evaluation.criteria.grammaticalRange.band,
              feedbackVi: w.evaluation.criteria.grammaticalRange.feedbackVi,
            },
          },
          band8Rewrite: w.evaluation.band8Rewrite,
        },
      };
    }

    const sp = store.speaking_submissions.find(
      (s) => s.id === id && s.user_id === userId
    );
    if (!sp) return null;
    const spExt = sp.evaluation as SpeakingEvaluation & {
      testSlug?: string;
      pronunciationDetails?: NonNullable<ProgressAttemptReviewPayload["speakingReview"]>["pronunciationDetails"];
    };
    return {
      kind: "speaking",
      id: sp.id,
      title: formatSpeakingPartLabel(sp.part),
      skill: "speaking",
      testSlug: spExt.testSlug,
      completedAt: sp.created_at,
      durationSeconds: sp.audio_duration_sec,
      bandScore: sp.overall_band,
      speakingReview: {
        part: sp.part,
        promptText: sp.prompt_text,
        transcript: sp.transcript,
        isPublic: sp.is_public,
        strengthsVi: sp.evaluation.strengthsVi,
        improvementsVi: sp.evaluation.improvementsVi,
        pronunciationDetails: spExt.pronunciationDetails,
        criteria: sp.evaluation.criteria,
        improvedAnswer: sp.evaluation.improvedAnswer,
      },
    };
  }

  if (!isValidUuid(userId) || !isValidUuid(id)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  if (kind === "test") {
    const { data } = await sb
      .from("test_attempts")
      .select("id, test_id, skill, answers, submission_result, breakdown_by_type, completed_at, duration_seconds, raw_score, max_score, band_score")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!data) return null;
    const snapshot = readGradeSnapshot(data.submission_result);
    const [test, conversionTable] = await Promise.all([
      getAttemptTestById(data.test_id),
      snapshot ? [] : getBandConversionTables({ skipSeed: true }),
    ]);
    const answers = (data.answers as Record<string, string>) ?? {};
    const graded = snapshot ?? (test
      ? gradeObjectiveTest(test, answers, conversionTable)
      : null);
    const qPromptMap = new Map(
      (test?.sections ?? [])
        .flatMap((s) => s.questions)
        .map((q) => [q.id, q.prompt])
    );
    const maxScore = Number(data.max_score ?? 40);
    return {
      kind: "test",
      id: String(data.id),
      title: String(test?.title_vi ?? "IELTS Test"),
      skill: data.skill as IeltsSkill,
      completedAt: String(data.completed_at),
      durationSeconds: Number(data.duration_seconds ?? 0),
      rawScore: Number(data.raw_score ?? 0),
      maxScore,
      bandScore: maxScore >= 40 ? Number(data.band_score ?? 0) : null,
      testSlug: test?.slug,
      breakdownByType:
        (data.breakdown_by_type as Record<
          string,
          { correct: number; total: number }
        >) ?? {},
      questionDetails: graded?.details.map((d) => ({
        questionId: d.questionId,
        number: d.number,
        type: d.type,
        prompt: qPromptMap.get(d.questionId) ?? "",
        userAnswer: d.userAnswer,
        acceptedAnswers: d.acceptedAnswers,
        isCorrect: d.isCorrect,
        explanationVi: d.explanation_vi,
        explanationEn: d.explanation_en,
        sectionRef: d.sectionRef,
      })),
    };
  }

  if (kind === "daily") {
    const { data } = await sb
      .from("daily_exam_attempts")
      .select("id, answers, raw_score, band_score, started_at, submitted_at, duration_seconds, daily_exams(exam_date, title_vi, test_id)")
      .eq("id", id)
      .eq("user_id", userId)
      .eq("is_completed", true)
      .maybeSingle();
    if (!data) return null;
    const de = data.daily_exams as {
      exam_date?: string;
      title_vi?: string;
      test_id?: string;
    } | null;
    const [test, conversionTable] = await Promise.all([
      getAttemptTestById(de?.test_id),
      getBandConversionTables({ skipSeed: true }),
    ]);
    const sprintTest =
      test && test.sections.length > 0
        ? { ...test, sections: [test.sections[0]] }
        : test;
    const answers = (data.answers as Record<string, string>) ?? {};
    const graded = sprintTest
      ? gradeObjectiveTest(sprintTest, answers, conversionTable)
      : null;
    const qPromptMap = new Map(
      (sprintTest?.sections ?? [])
        .flatMap((s) => s.questions)
        .map((q) => [q.id, q.prompt])
    );
    return {
      kind: "daily",
      id: String(data.id),
      title: de?.title_vi || `Đề thi mỗi ngày (${de?.exam_date ?? ""})`,
      skill: sprintTest?.skill ?? "reading",
      completedAt: String(data.submitted_at || data.started_at),
      durationSeconds: Number(data.duration_seconds ?? 0),
      rawScore: Number(data.raw_score ?? 0),
      maxScore: graded?.maxScore ?? 10,
      bandScore: Number(data.band_score ?? 0) > 0 ? Number(data.band_score) : null,
      testSlug: test?.slug,
      breakdownByType: graded?.breakdownByType,
      questionDetails: graded?.details.map((d) => ({
        questionId: d.questionId,
        number: d.number,
        type: d.type,
        prompt: qPromptMap.get(d.questionId) ?? "",
        userAnswer: d.userAnswer,
        acceptedAnswers: d.acceptedAnswers,
        isCorrect: d.isCorrect,
        explanationVi: d.explanation_vi,
        explanationEn: d.explanation_en,
        sectionRef: d.sectionRef,
      })),
    };
  }

  if (kind === "writing") {
    const { data } = await sb
      .from("writing_submissions")
      .select("*")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!data) return null;
    const ev = data.evaluation_json as (WritingEvaluation & {
      strengthsVi?: string[];
      improvementsVi?: string[];
      testSlug?: string;
      elapsedSeconds?: number;
    }) | null;
    return {
      kind: "writing",
      id: String(data.id),
      title: formatWritingTaskLabel(String(data.task_type)),
      skill: "writing",
      testSlug:
        typeof (data as Record<string, unknown>).test_slug === "string"
          ? String((data as Record<string, unknown>).test_slug)
          : ev?.testSlug,
      completedAt: String(data.created_at),
      durationSeconds: resolveWritingDurationSeconds(
        ev?.elapsedSeconds,
        Number(data.word_count ?? 150)
      ),
      bandScore: Number(data.overall_band ?? 0),
      writingReview: {
        taskType: String(data.task_type),
        promptText: String(data.prompt_text),
        essayText: String(data.essay_text),
        wordCount: Number(data.word_count ?? 0),
        isPublic: Boolean(data.is_public),
        chartImageUrl: typeof data.chart_image_url === "string" ? data.chart_image_url : undefined,
        summaryVi: ev?.summaryVi ?? "",
        strengthsVi: ev?.strengthsVi,
        improvementsVi: ev?.improvementsVi,
        criteria: {
          taskResponse: {
            band: ev?.criteria?.taskResponse?.band ?? 0,
            feedbackVi: ev?.criteria?.taskResponse?.feedbackVi ?? "",
          },
          coherenceCohesion: {
            band: ev?.criteria?.coherenceCohesion?.band ?? 0,
            feedbackVi: ev?.criteria?.coherenceCohesion?.feedbackVi ?? "",
          },
          lexicalResource: {
            band: ev?.criteria?.lexicalResource?.band ?? 0,
            feedbackVi: ev?.criteria?.lexicalResource?.feedbackVi ?? "",
          },
          grammaticalRange: {
            band: ev?.criteria?.grammaticalRange?.band ?? 0,
            feedbackVi: ev?.criteria?.grammaticalRange?.feedbackVi ?? "",
          },
        },
        band8Rewrite: ev?.band8Rewrite ?? "",
      },
    };
  }

  const { data } = await sb
    .from("speaking_submissions")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  const ev = data.evaluation_json as (SpeakingEvaluation & {
    testSlug?: string;
    pronunciationDetails?: NonNullable<ProgressAttemptReviewPayload["speakingReview"]>["pronunciationDetails"];
  }) | null;
  return {
    kind: "speaking",
    id: String(data.id),
    title: formatSpeakingPartLabel(String(data.part)),
    skill: "speaking",
    testSlug:
      typeof (data as Record<string, unknown>).test_slug === "string"
        ? String((data as Record<string, unknown>).test_slug)
        : ev?.testSlug,
    completedAt: String(data.created_at),
    durationSeconds: Number(data.audio_duration_sec ?? 0),
    bandScore: Number(data.overall_band ?? 0),
    speakingReview: {
      part: String(data.part),
      promptText: String(data.prompt_text),
      transcript: String(data.transcript ?? ""),
      isPublic: Boolean(data.is_public),
      strengthsVi: ev?.strengthsVi,
      improvementsVi: ev?.improvementsVi,
      pronunciationDetails: ev?.pronunciationDetails,
      criteria: ev?.criteria ?? {
        fluencyCoherence: { band: 0, feedbackVi: "" },
        lexicalResource: { band: 0, feedbackVi: "" },
        grammaticalRange: { band: 0, feedbackVi: "" },
        pronunciation: { band: 0, feedbackVi: "", referenceNoteVi: "" },
      },
      improvedAnswer: ev?.improvedAnswer ?? "",
    },
  };
}

// =============================================================================
// 3B. EXAM ROOM FULL REVIEW HYDRATION (?attemptId=...)
// =============================================================================
export interface ExamRoomReviewAttempt {
  id: string;
  answers: Record<string, string>;
  graded: GradedTestResult;
  durationSeconds: number;
}

export async function getUserAttemptForExamRoom(
  userId: string,
  attemptId: string,
  test: IeltsTest
): Promise<ExamRoomReviewAttempt | null> {
  if (!userId || !attemptId) return null;

  if (!isSupabaseConfigured()) {
    const store = readStore();
    const att = store.test_attempts.find(
      (a) =>
        a.id === attemptId &&
        a.user_id === userId &&
        (a.test_id === test.id || a.test_slug === test.slug)
    );
    if (!att) return null;
    const answers = (att.answers as Record<string, string>) ?? {};
    const graded =
      readGradeSnapshot(att.submission_result) ??
      gradeObjectiveTest(test, answers, store.band_conversion_tables);
    return {
      id: att.id,
      answers,
      graded,
      durationSeconds: Number(att.duration_seconds ?? 0),
    };
  }

  if (!isValidUuid(userId) || !isValidUuid(attemptId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  const { data } = await sb
    .from("test_attempts")
    .select("id, test_id, answers, submission_result, duration_seconds")
    .eq("id", attemptId)
    .eq("user_id", userId)
    .eq("test_id", test.id)
    .maybeSingle();

  if (!data) return null;
  const answers = (data.answers as Record<string, string>) ?? {};
  const snapshot = readGradeSnapshot(data.submission_result);
  const graded =
    snapshot ??
    gradeObjectiveTest(
      test,
      answers,
      await getBandConversionTables({ skipSeed: true })
    );
  return {
    id: String(data.id),
    answers,
    graded,
    durationSeconds: Number(data.duration_seconds ?? 0),
  };
}

// =============================================================================
// 3C. LIGHTWEIGHT COMPLETED TESTS MAP (FOR CATALOG BADGES)
// =============================================================================
export async function getUserCompletedTestsMap(
  userId: string
): Promise<Record<string, CompletedTestBadgeInfo>> {
  const result: Record<string, CompletedTestBadgeInfo> = {};
  if (!userId) return result;

  const mergeEntry = (entry: CompletedTestBadgeInfo) => {
    const existing = result[entry.slug];
    if (!existing) {
      result[entry.slug] = { ...entry };
      return;
    }
    existing.count += entry.count;
    // Prefer full-test bandScore over subset practice; otherwise keep most recent
    if (existing.bandScore === null && entry.bandScore !== null) {
      existing.bandScore = entry.bandScore;
    }
  };

  if (!isSupabaseConfigured()) {
    const store = readStore();
    const myAttempts = store.test_attempts
      .filter((a) => a.user_id === userId)
      .sort((a, b) => Date.parse(b.completed_at) - Date.parse(a.completed_at));
    for (const a of myAttempts) {
      if (!a.test_slug) continue;
      const parsedBand = parseNullableBand(a.band_score, a.max_score);
      mergeEntry({
        slug: a.test_slug,
        skill: a.skill,
        bandScore: parsedBand,
        rawScore: a.raw_score,
        maxScore: a.max_score,
        latestAttemptId: a.id,
        count: 1,
        completedAt: a.completed_at,
      });
    }

    const writingBySlug = new Map<string, WritingSubLite[]>();
    for (const w of store.writing_submissions) {
      if (w.user_id !== userId || !isValidBandScore(w.overall_band)) continue;
      const slug = (w.evaluation as WritingEvaluation & { testSlug?: string })?.testSlug?.trim();
      if (!slug) continue;
      const list = writingBySlug.get(slug) ?? [];
      list.push({
        id: w.id,
        task_type: w.task_type,
        overall_band: w.overall_band,
        word_count: w.word_count,
        created_at: w.created_at,
        test_slug: slug,
        submission_id: w.submission_id ?? null,
      });
      writingBySlug.set(slug, list);
    }
    for (const [slug, slugSubs] of writingBySlug.entries()) {
      const sessions = computeWritingSessions(slugSubs);
      const latest = sessions[0];
      if (!latest) continue;
      mergeEntry({
        slug,
        skill: "writing",
        bandScore: latest.band,
        latestAttemptId: latest.latestId,
        count: sessions.length,
        completedAt: latest.createdAt,
      });
    }

    const speakingBySlug = new Map<string, SpeakingSubLite[]>();
    for (const s of store.speaking_submissions) {
      if (s.user_id !== userId || !isValidBandScore(s.overall_band)) continue;
      const slug = (s.evaluation as SpeakingEvaluation & { testSlug?: string })?.testSlug?.trim();
      if (!slug) continue;
      const list = speakingBySlug.get(slug) ?? [];
      list.push({
        id: s.id,
        part: s.part,
        overall_band: s.overall_band,
        audio_duration_sec: s.audio_duration_sec,
        created_at: s.created_at,
        test_slug: slug,
      });
      speakingBySlug.set(slug, list);
    }
    for (const [slug, slugSubs] of speakingBySlug.entries()) {
      const sessions = computeSpeakingSessions(slugSubs);
      const latest = sessions[0];
      if (!latest) continue;
      mergeEntry({
        slug,
        skill: "speaking",
        bandScore: latest.band,
        latestAttemptId: latest.latestId,
        count: sessions.length,
        completedAt: latest.createdAt,
      });
    }
    return result;
  }

  if (!isValidUuid(userId)) return result;
  const sb = await createSupabaseServerClient();
  if (!sb) return result;

  const [attemptsRes, writingRes, speakingRes] = await Promise.all([
    sb
      .from("test_attempts")
      .select("id, skill, raw_score, max_score, band_score, completed_at, ielts_tests(slug)")
      .eq("user_id", userId)
      .order("completed_at", { ascending: false })
      .limit(200),
    sb
      .from("writing_submissions")
      .select("id, task_type, overall_band, word_count, created_at, submission_id, test_slug:evaluation_json->>testSlug")
      .eq("user_id", userId)
      .gte("overall_band", 0)
      .order("created_at", { ascending: false })
      .limit(100),
    sb
      .from("speaking_submissions")
      .select("id, part, overall_band, audio_duration_sec, created_at, test_slug:evaluation_json->>testSlug")
      .eq("user_id", userId)
      .gte("overall_band", 0)
      .order("created_at", { ascending: false })
      .limit(150),
  ]);

  for (const row of attemptsRes.data ?? []) {
    const rel = row.ielts_tests as { slug?: string } | { slug?: string }[] | null;
    const slug = Array.isArray(rel) ? rel[0]?.slug : rel?.slug;
    if (!slug) continue;
    const maxScore = Number(row.max_score ?? 40);
    const band = parseNullableBand(row.band_score, maxScore);
    mergeEntry({
      slug: String(slug),
      skill: row.skill as IeltsSkill,
      bandScore: band,
      rawScore: Number(row.raw_score ?? 0),
      maxScore,
      latestAttemptId: String(row.id),
      count: 1,
      completedAt: String(row.completed_at),
    });
  }

  const remoteWritingBySlug = new Map<string, WritingSubLite[]>();
  for (const row of writingRes.data ?? []) {
    const rec = row as Record<string, unknown>;
    const slug = typeof rec.test_slug === "string" ? rec.test_slug.trim() : "";
    const overall = Number(row.overall_band);
    if (!slug || !isValidBandScore(overall)) continue;
    const list = remoteWritingBySlug.get(slug) ?? [];
    list.push({
      id: String(row.id),
      task_type: String(row.task_type),
      overall_band: overall,
      word_count: Number(row.word_count ?? 0),
      created_at: String(row.created_at),
      test_slug: slug,
      submission_id: typeof rec.submission_id === "string" ? rec.submission_id.trim() : null,
    });
    remoteWritingBySlug.set(slug, list);
  }
  for (const [slug, slugSubs] of remoteWritingBySlug.entries()) {
    const sessions = computeWritingSessions(slugSubs);
    const latest = sessions[0];
    if (!latest) continue;
    mergeEntry({
      slug,
      skill: "writing",
      bandScore: latest.band,
      latestAttemptId: latest.latestId,
      count: sessions.length,
      completedAt: latest.createdAt,
    });
  }

  const remoteSpeakingBySlug = new Map<string, SpeakingSubLite[]>();
  for (const row of speakingRes.data ?? []) {
    const rec = row as Record<string, unknown>;
    const slug = typeof rec.test_slug === "string" ? rec.test_slug.trim() : "";
    const overall = Number(row.overall_band);
    if (!slug || !isValidBandScore(overall)) continue;
    const list = remoteSpeakingBySlug.get(slug) ?? [];
    list.push({
      id: String(row.id),
      part: String(row.part ?? "part_1"),
      overall_band: overall,
      audio_duration_sec: Number(row.audio_duration_sec ?? 0),
      created_at: String(row.created_at),
      test_slug: slug,
    });
    remoteSpeakingBySlug.set(slug, list);
  }
  for (const [slug, slugSubs] of remoteSpeakingBySlug.entries()) {
    const sessions = computeSpeakingSessions(slugSubs);
    const latest = sessions[0];
    if (!latest) continue;
    mergeEntry({
      slug,
      skill: "speaking",
      bandScore: latest.band,
      latestAttemptId: latest.latestId,
      count: sessions.length,
      completedAt: latest.createdAt,
    });
  }

  return result;
}

// =============================================================================
// 4. CLEAR OWN LEARNING HISTORY (Strict self-only privacy control)
// =============================================================================
export async function clearUserLearningHistory(
  userId: string,
  scope: "all" | "tests" | "writing" | "speaking" | "daily"
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      if (scope === "all" || scope === "tests") {
        store.test_attempts = store.test_attempts.filter((a) => a.user_id !== userId);
        store.test_attempt_answers = (store.test_attempt_answers ?? []).filter(
          (a) => a.user_id !== userId
        );
        store.user_mistake_mastery = (store.user_mistake_mastery ?? []).filter(
          (m) => m.user_id !== userId
        );
        store.test_session_drafts = (store.test_session_drafts ?? []).filter(
          (d) => d.userId !== userId
        );
      }
      if (scope === "all" || scope === "writing") {
        store.writing_submissions = store.writing_submissions.filter(
          (w) => w.user_id !== userId
        );
      }
      if (scope === "all" || scope === "speaking") {
        store.speaking_submissions = store.speaking_submissions.filter(
          (s) => s.user_id !== userId
        );
      }
      if (scope === "all" || scope === "daily") {
        // Protect today's Daily Exam attempt so users cannot delete & retake today's leaderboard exam
        const vnToday = getVietnamDateString();
        store.daily_exam_attempts = store.daily_exam_attempts.filter(
          (d) => d.user_id !== userId || d.exam_date === vnToday
        );
      }
      if (scope === "all") {
        store.course_progress = (store.course_progress ?? []).filter(
          (cp) => cp.user_id !== userId
        );
        const prof = store.profiles.find((p) => p.id === userId);
        if (prof) {
          prof.streak_count = 0;
          prof.last_active_date = null;
        }
      }
    });
    return { ok: true };
  }

  if (!isValidUuid(userId)) {
    return { ok: false, status: 401, error: "Phiên đăng nhập không hợp lệ." };
  }

  let operation = "connect";
  try {
    const admin = createSupabaseAdminClient();
    const client = (await createSupabaseServerClient()) ?? admin;
    const clearDaily = scope === "all" || scope === "daily";
    if (!client || (clearDaily && !admin)) {
      throw new Error("Missing database client for history deletion");
    }

    // Resolve the protected attempt before deleting anything. A failed lookup must never widen a delete.
    let todayId: string | undefined;
    const today = getVietnamDateString();
    if (clearDaily && admin) {
      operation = "daily_exams.lookup";
      const { data, error } = await admin.from("daily_exams").select("id")
        .eq("exam_date", today).maybeSingle();
      if (error) throw error;
      todayId = data?.id;
    }

    // test_attempt_answers is deleted by the FK cascade (migration 0006).
    for (const [key, table] of [
      ["tests", "test_attempts"],
      ["writing", "writing_submissions"],
      ["speaking", "speaking_submissions"],
    ] as const) {
      if (scope !== "all" && scope !== key) continue;
      operation = table + ".delete";
      const { error } = await client.from(table).delete().eq("user_id", userId);
      if (error) throw error;
    }

    // MASTER-063: Also clear secondary learning/draft tables cleanly (tolerate missing table code 42P01)
    const extraTables: string[] = [];
    if (scope === "all" || scope === "tests") {
      extraTables.push("user_mistake_mastery", "test_session_drafts");
    }
    if (scope === "all") {
      extraTables.push("youtube_dictation_progress", "ai_conversations", "course_progress");
    }
    const extraClient = admin ?? client;
    for (const table of extraTables) {
      operation = table + ".delete";
      const { error } = await extraClient.from(table).delete().eq("user_id", userId);
      if (error && error.code !== "42P01" && error.code !== "PGRST205") {
        throw error;
      }
    }
    if (clearDaily && admin) {
      operation = "daily_exam_attempts.delete";
      let query = admin.from("daily_exam_attempts").delete().eq("user_id", userId)
        .lt("started_at", today + "T00:00:00+07:00");
      if (todayId) query = query.neq("daily_exam_id", todayId);
      const { error } = await query;
      if (error) throw error;
    }
    if (scope === "all" && admin) {
      operation = "profiles.reset_streak";
      const { error } = await admin.from("profiles")
        .update({ streak_count: 0, last_active_date: null }).eq("id", userId);
      if (error) throw error;
    }
    return { ok: true };
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? String(err.code) : undefined;
    const message = err && typeof err === "object" && "message" in err ? String(err.message) : "Database unavailable";
    logError("progress.clear_failed", new Error(message), { operation, scope, code });
    return {
      ok: false,
      status: code === "42501" ? 403 : operation === "connect" ? 503 : 500,
      error: "Chưa hoàn tất xóa lịch sử. Vui lòng tải lại để kiểm tra trước khi thử lại.",
    };
  }
}

// =============================================================================
// 5. ADMIN ANONYMOUS AGGREGATE ANALYTICS (Zero PII — never returns user_id/email)
// =============================================================================
export async function getAdminAnonymousAnalytics(): Promise<AdminAnonymousAnalyticsPayload> {
  const allTests = isSupabaseConfigured() ? [] : await getIeltsTests(true);
  type AnalyticsTest = Pick<(typeof allTests)[number], "id" | "slug" | "title_vi" | "skill" | "sections">;
  const testMap = new Map<string, AnalyticsTest>(allTests.map((t) => [t.id, t]));
  const testSlugMap = new Map(allTests.map((t) => [t.slug, t]));

  const testAgg = new Map<
    string,
    {
      testId: string;
      testSlug: string;
      testTitle: string;
      skill: IeltsSkill;
      attemptCount: number;
      accuracySum: number;
      bandSum: number;
      bandCount: number;
    }
  >();

  const questionAgg = new Map<
    string,
    {
      testId: string;
      questionNumber: number;
      questionType: string;
      total: number;
      wrong: number;
    }
  >();

  const typeAgg = new Map<string, { total: number; wrong: number }>();

  let totalTestAttempts = 0;
  let totalDailyAttempts = 0;
  let totalWriting = 0;
  let totalSpeaking = 0;
  let trackedAnswers = 0;
  let answerTableReady = true;

  if (!isSupabaseConfigured()) {
    const store = readStore();
    totalTestAttempts = store.test_attempts.length;
    totalDailyAttempts = store.daily_exam_attempts.filter((d) => d.is_completed).length;
    totalWriting = store.writing_submissions.length;
    totalSpeaking = store.speaking_submissions.length;

    for (const a of store.test_attempts) {
      const t = testMap.get(a.test_id) ?? testSlugMap.get(a.test_slug);
      const key = t?.id ?? a.test_id;
      const cur = testAgg.get(key) ?? {
        testId: key,
        testSlug: t?.slug ?? a.test_slug,
        testTitle: t?.title_vi ?? a.test_title,
        skill: a.skill,
        attemptCount: 0,
        accuracySum: 0,
        bandSum: 0,
        bandCount: 0,
      };
      cur.attemptCount += 1;
      cur.accuracySum += a.max_score > 0 ? (a.raw_score / a.max_score) * 100 : 0;
      if (a.max_score >= 40 && a.band_score !== null && a.band_score >= 0) {
        cur.bandSum += a.band_score;
        cur.bandCount += 1;
      }
      testAgg.set(key, cur);
    }

    const ansRows = store.test_attempt_answers ?? [];
    trackedAnswers = ansRows.length;
    for (const r of ansRows) {
      const qKey = `${r.test_id}#${r.question_number}`;
      const qCur = questionAgg.get(qKey) ?? {
        testId: r.test_id,
        questionNumber: r.question_number,
        questionType: r.question_type,
        total: 0,
        wrong: 0,
      };
      qCur.total += 1;
      if (!r.is_correct) qCur.wrong += 1;
      questionAgg.set(qKey, qCur);

      const tCur = typeAgg.get(r.question_type) ?? { total: 0, wrong: 0 };
      tCur.total += 1;
      if (!r.is_correct) tCur.wrong += 1;
      typeAgg.set(r.question_type, tCur);
    }
  } else {
    const admin = createSupabaseAdminClient();
    if (admin) {
      const [attRes, dailyRes, wrRes, spRes, ansRes] = await Promise.all([
        admin
          .from("test_attempts")
          .select("test_id, skill, raw_score, max_score, band_score, breakdown_by_type", {
            count: "exact",
          })
          .order("completed_at", { ascending: false })
          .limit(2000),
        admin
          .from("daily_exam_attempts")
          .select("id", { count: "exact", head: true })
          .eq("is_completed", true),
        admin
          .from("writing_submissions")
          .select("id", { count: "exact", head: true }),
        admin
          .from("speaking_submissions")
          .select("id", { count: "exact", head: true }),
        admin
          .from("test_attempt_answers")
          .select("test_id, question_number, question_type, is_correct", {
            count: "exact",
          })
          .limit(5000),
      ]);

      totalTestAttempts = attRes.count ?? (attRes.data?.length ?? 0);
      totalDailyAttempts = dailyRes.count ?? 0;
      totalWriting = wrRes.count ?? 0;
      totalSpeaking = spRes.count ?? 0;

      for (const a of attRes.data ?? []) {
        const tid = String(a.test_id);
        const t = testMap.get(tid);
        const cur = testAgg.get(tid) ?? {
          testId: tid,
          testSlug: t?.slug ?? "",
          testTitle: t?.title_vi ?? "IELTS Test",
          skill: (a.skill as IeltsSkill) ?? "reading",
          attemptCount: 0,
          accuracySum: 0,
          bandSum: 0,
          bandCount: 0,
        };
        const maxS = Number(a.max_score ?? 40);
        const rawS = Number(a.raw_score ?? 0);
        const bandS = Number(a.band_score ?? 0);
        cur.attemptCount += 1;
        cur.accuracySum += maxS > 0 ? (rawS / maxS) * 100 : 0;
        if (maxS >= 40 && bandS > 0) {
          cur.bandSum += bandS;
          cur.bandCount += 1;
        }
        testAgg.set(tid, cur);
      }

      if (ansRes.error) {
        answerTableReady = false;
        // Fallback question-type overview from test_attempts.breakdown_by_type
        for (const a of attRes.data ?? []) {
          const br = (a.breakdown_by_type as Record<string, { correct: number; total: number }>) ?? {};
          for (const [qt, st] of Object.entries(br)) {
            const tCur = typeAgg.get(qt) ?? { total: 0, wrong: 0 };
            tCur.total += st.total;
            tCur.wrong += Math.max(0, st.total - st.correct);
            typeAgg.set(qt, tCur);
          }
        }
      } else {
        trackedAnswers = ansRes.count ?? (ansRes.data?.length ?? 0);
        for (const r of ansRes.data ?? []) {
          const tid = String(r.test_id);
          const qNum = Number(r.question_number);
          const qt = String(r.question_type || "unknown");
          const qKey = `${tid}#${qNum}`;
          const qCur = questionAgg.get(qKey) ?? {
            testId: tid,
            questionNumber: qNum,
            questionType: qt,
            total: 0,
            wrong: 0,
          };
          qCur.total += 1;
          if (!r.is_correct) qCur.wrong += 1;
          questionAgg.set(qKey, qCur);

          const tCur = typeAgg.get(qt) ?? { total: 0, wrong: 0 };
          tCur.total += 1;
          if (!r.is_correct) tCur.wrong += 1;
          typeAgg.set(qt, tCur);
        }
      }
    }
  }

  const top = Array.from(testAgg.values())
    .sort((a, b) => b.attemptCount - a.attemptCount)
    .slice(0, 15);
  const hardest = Array.from(questionAgg.values())
    .filter(q => q.total >= 1 && q.wrong > 0)
    .map(q => ({ ...q, wrongRatePercent: Math.round((q.wrong / q.total) * 100) }))
    .sort((a, b) => b.wrongRatePercent - a.wrongRatePercent || b.wrong - a.wrong)
    .slice(0, 20);

  if (isSupabaseConfigured()) {
    const db = createSupabaseAdminClient();
    if (!db) throw new Error("Analytics unavailable");
    const withQuestions = new Set(hardest.map(q => q.testId));
    const labels = top.map(t => t.testId).filter(id => !withQuestions.has(id));
    async function hydrate(ids: string[], questions: boolean) {
      if (!ids.length) return;
      const { data, error } = await db!.from("ielts_tests")
        .select<string>(questions ? "id,slug,title_vi,skill,sections:test_data->sections" : "id,slug,title_vi,skill")
        .in("id", ids).overrideTypes<AnalyticsTest[], { merge: false }>();
      if (error || !data) throw new Error("Analytics test metadata unavailable");
      for (const row of data) testMap.set(row.id, {
        id: row.id, slug: row.slug, title_vi: row.title_vi, skill: row.skill,
        sections: "sections" in row && Array.isArray(row.sections) ? row.sections : [],
      });
    }
    await Promise.all([hydrate(labels, false), hydrate([...withQuestions], true)]);
  }

  const topTests = top.map((t) => ({
      testId: t.testId,
      testSlug: testMap.get(t.testId)?.slug ?? t.testSlug,
      testTitle: testMap.get(t.testId)?.title_vi ?? t.testTitle,
      skill: t.skill,
      attemptCount: t.attemptCount,
      avgAccuracyPercent: Math.round(t.accuracySum / Math.max(1, t.attemptCount)),
      avgBand:
        t.bandCount > 0 ? Math.round((t.bandSum / t.bandCount) * 10) / 10 : null,
    }));

  const hardestQuestions = hardest.map((q) => {
      const test = testMap.get(q.testId);
      const qObj = test?.sections
        .flatMap((s) => s.questions)
        .find((item) => item.number === q.questionNumber);
      return {
        testId: q.testId,
        testSlug: test?.slug ?? "",
        testTitle: test?.title_vi ?? "IELTS Test",
        skill: test?.skill ?? ("reading" as IeltsSkill),
        questionNumber: q.questionNumber,
        questionType: q.questionType,
        promptSnippet: (qObj?.prompt ?? "").slice(0, 110),
        totalAnswers: q.total,
        wrongAnswers: q.wrong,
        wrongRatePercent: q.wrongRatePercent,
      };
    });

  const questionTypeOverview = Array.from(typeAgg.entries())
    .filter(([, st]) => st.total > 0)
    .map(([type, st]) => ({
      type,
      labelVi: getQuestionTypeLabel(type, false),
      totalAnswers: st.total,
      wrongAnswers: st.wrong,
      wrongRatePercent: Math.round((st.wrong / st.total) * 100),
    }))
    .sort((a, b) => b.wrongRatePercent - a.wrongRatePercent);

  return {
    totals: {
      testAttempts: totalTestAttempts,
      dailyExamAttempts: totalDailyAttempts,
      writingSubmissions: totalWriting,
      speakingSubmissions: totalSpeaking,
      trackedAnswers,
    },
    topTests,
    hardestQuestions,
    questionTypeOverview,
    answerTableReady,
  };
}
