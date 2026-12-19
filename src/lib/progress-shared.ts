import type { IeltsSkill, QuestionType } from "./types";
import type { ActivityHeatmapData } from "./daily-warmup";

export const QUESTION_TYPE_LABELS: Record<
  QuestionType,
  { vi: string; en: string; short: string }
> = {
  tfng: { vi: "True / False / Not Given", en: "True / False / Not Given", short: "T/F/NG" },
  ynng: { vi: "Yes / No / Not Given", en: "Yes / No / Not Given", short: "Y/N/NG" },
  mcq: { vi: "Trắc nghiệm (1 đáp án)", en: "Multiple Choice", short: "MCQ" },
  mcq_multi: { vi: "Trắc nghiệm (nhiều đáp án)", en: "Multiple Choice (Multi)", short: "MCQ Multi" },
  matching_headings: { vi: "Nối tiêu đề (Matching Headings)", en: "Matching Headings", short: "Headings" },
  matching_info: { vi: "Nối thông tin (Matching Info)", en: "Matching Information", short: "Matching Info" },
  matching_features: { vi: "Nối đặc điểm / nhân vật (Matching Features)", en: "Matching Features", short: "Features" },
  matching_sentence_endings: { vi: "Nối vế câu (Matching Sentence Endings)", en: "Matching Sentence Endings", short: "Endings" },
  sentence_completion: { vi: "Điền vào câu", en: "Sentence Completion", short: "Sentence" },
  summary_completion: { vi: "Điền đoạn tóm tắt", en: "Summary Completion", short: "Summary" },
  table_completion: { vi: "Điền bảng biểu", en: "Table Completion", short: "Table" },
  note_completion: { vi: "Điền ghi chú", en: "Note Completion", short: "Note" },
  flowchart_completion: { vi: "Điền lưu đồ (Flowchart)", en: "Flowchart Completion", short: "Flowchart" },
  map_labelling: { vi: "Điền nhãn bản đồ / sơ đồ", en: "Map / Diagram Labelling", short: "Map/Diagram" },
  short_answer: { vi: "Trả lời ngắn", en: "Short Answer", short: "Short Answer" },
};

const EXTRA_QUESTION_TYPE_LABELS: Record<string, { vi: string; en: string }> = {
  multiple_choice: { vi: "Trắc nghiệm (1 đáp án)", en: "Multiple Choice" },
  multiple_choice_multi: { vi: "Trắc nghiệm (nhiều đáp án)", en: "Multiple Choice (Multi)" },
  multiple_choice_multiple: { vi: "Trắc nghiệm (nhiều đáp án)", en: "Multiple Choice (Multi)" },
  form_completion: { vi: "Điền biểu mẫu (Form)", en: "Form Completion" },
  matching: { vi: "Nối thông tin (Matching)", en: "Matching" },
  flow_chart_completion: { vi: "Điền lưu đồ (Flowchart)", en: "Flowchart Completion" },
  plan_labelling: { vi: "Điền nhãn sơ đồ / mặt bằng", en: "Plan / Map Labelling" },
  diagram_labelling: { vi: "Điền nhãn sơ đồ", en: "Diagram Labelling" },
  map_diagram_labelling: { vi: "Điền nhãn bản đồ / sơ đồ", en: "Map / Diagram Labelling" },
};

export function getQuestionTypeLabel(type: string, isEn = false): string {
  const normalized = type.trim().toLowerCase();
  const found = QUESTION_TYPE_LABELS[normalized as QuestionType];
  if (found) return isEn ? found.en : found.vi;
  const extra = EXTRA_QUESTION_TYPE_LABELS[normalized];
  if (extra) return isEn ? extra.en : extra.vi;
  return type
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatWritingTaskLabel(taskType: string, isEn = false): string {
  const norm = taskType.trim().toLowerCase();
  if (norm === "academic_t1" || norm === "task_1_academic") {
    return isEn ? "Writing Task 1 (Academic)" : "Writing Task 1 (Academic)";
  }
  if (norm === "general_t1" || norm === "task_1_general") {
    return isEn ? "Writing Task 1 (General)" : "Writing Task 1 (General)";
  }
  if (norm === "task_1") {
    return "Writing Task 1";
  }
  if (norm === "task_2" || norm === "academic_t2" || norm === "general_t2") {
    return "Writing Task 2";
  }
  return `Writing ${taskType.replace(/_/g, " ").toUpperCase()}`;
}

export function formatSpeakingPartLabel(part: string, isEn = false): string {
  const norm = part.trim().toLowerCase();
  if (norm === "part_1" || norm === "1") return isEn ? "Speaking Part 1" : "Speaking Part 1";
  if (norm === "part_2" || norm === "2") return isEn ? "Speaking Part 2 (Cue Card)" : "Speaking Part 2 (Cue Card)";
  if (norm === "part_3" || norm === "3") return isEn ? "Speaking Part 3" : "Speaking Part 3";
  return `Speaking ${part.replace(/_/g, " ").toUpperCase()}`;
}

/**
 * Returns the previous calendar date string (YYYY-MM-DD) for a given YYYY-MM-DD date.
 */
export function getPreviousDateString(ymd: string): string {
  const [y, m, d] = ymd.split("-").map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return "";
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

/**
 * Computes the next study streak count using Vietnam calendar dates (YYYY-MM-DD):
 * - Same day -> unchanged (at least 1)
 * - Consecutive day (yesterday) -> prevStreak + 1
 * - Gap > 1 day or first activity -> reset to 1
 */
export function computeNextStreak(
  lastActiveDate: string | null | undefined,
  currentStreak: number,
  vnToday: string
): { streakCount: number; changed: boolean } {
  const cleanPrev = (lastActiveDate ?? "").slice(0, 10);
  if (cleanPrev === vnToday) {
    const safe = Math.max(1, currentStreak);
    return { streakCount: safe, changed: safe !== currentStreak };
  }
  const yesterday = getPreviousDateString(vnToday);
  if (cleanPrev && cleanPrev === yesterday) {
    return { streakCount: Math.max(1, currentStreak) + 1, changed: true };
  }
  return { streakCount: 1, changed: true };
}

export function calculateBandGap(
  currentBand: number | null,
  targetBand: number
): number | null {
  if (currentBand === null || !Number.isFinite(currentBand)) return null;
  return Math.round((targetBand - currentBand) * 10) / 10;
}

export function formatStudyTime(seconds: number, isEn = false): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) {
    return isEn ? `${safe}s` : `${safe} giây`;
  }
  const mins = Math.round(safe / 60);
  if (mins < 60) {
    return isEn ? `${mins}m` : `${mins} phút`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (remMins === 0) {
    return isEn ? `${hours}h` : `${hours} giờ`;
  }
  return isEn ? `${hours}h ${remMins}m` : `${hours}g ${remMins}p`;
}

// =============================================================================
// SHARED PAYLOAD INTERFACES
// =============================================================================
export interface SkillBandPoint {
  date: string; // ISO
  label: string; // e.g. "26/11"
  band: number;
  title: string;
}

export interface CompletedTestBadgeInfo {
  slug: string;
  skill: IeltsSkill;
  bandScore: number | null;
  rawScore?: number;
  maxScore?: number;
  latestAttemptId?: string;
  count: number;
  completedAt: string;
}

export interface QuestionTypeStatItem {
  type: string;
  labelVi: string;
  labelEn: string;
  correct: number;
  wrong: number;
  total: number;
  accuracyPercent: number;
  practiceHref: string;
  practiceTestTitle?: string;
}

export interface RecommendedPracticeItem {
  reasonVi: string;
  reasonEn: string;
  titleVi: string;
  titleEn: string;
  skill: IeltsSkill;
  href: string;
  weakType?: string;
  badgeText: string;
}

export interface ProgressSummaryPayload {
  isPremium: boolean;
  targetBand: number;
  streakCount: number;
  weeklyStudySeconds: number;
  counts: {
    testsCompleted: number;
    dailyExamsCompleted: number;
    writingCount: number;
    speakingCount: number;
    flashcardsTotal: number;
    flashcardsLearned: number;
  };
    estimatedBands: {
    reading: number | null;
    listening: number | null;
    writing: number | null;
    speaking: number | null;
    overall: number | null;
  };
  latestScores: {
    reading: { band: number | null; rawScore: number; maxScore: number; completedAt: string; title: string } | null;
    listening: { band: number | null; rawScore: number; maxScore: number; completedAt: string; title: string } | null;
    writing: { band: number; taskType: string; completedAt: string } | null;
    speaking: { band: number; part: string; completedAt: string } | null;
  };
  /** Populated ONLY when server confirms user.isPremium === true (or admin) */
  charts: {
    reading: SkillBandPoint[];
    listening: SkillBandPoint[];
    writing: SkillBandPoint[];
    speaking: SkillBandPoint[];
  } | null;
  questionTypeStats: QuestionTypeStatItem[] | null;
  recommendations: RecommendedPracticeItem[] | null;
  /** Safe teaser metadata for Free users (never exposes private locked breakdown) */
  lockedMeta: {
    trackedQuestionTypesCount: number;
    chartPointsCount: number;
  };
  courseProgress: Array<{
    courseId: string;
    slug: string;
    titleVi: string;
    titleEn: string;
    progressPercent: number;
  }>;
  activityHeatmap?: ActivityHeatmapData;
  todayQuestSignals?: {
    activeToday: boolean;
    practiceDone: boolean;
    breakthroughDone: boolean;
  };
}

export type HistorySkillFilter =
  | "all"
  | "reading"
  | "listening"
  | "writing"
  | "speaking"
  | "daily";

export interface ProgressHistoryItem {
  id: string;
  kind: "test" | "daily" | "writing" | "speaking";
  skill: IeltsSkill;
  title: string;
  subtitle: string;
  testSlug?: string;
  rawScore?: number;
  maxScore?: number;
  bandScore: number | null;
  durationSeconds: number;
  completedAt: string;
  isPublic?: boolean;
}

export interface ProgressHistoryPage {
  items: ProgressHistoryItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ProgressAttemptReviewPayload {
  kind: "test" | "daily" | "writing" | "speaking";
  id: string;
  title: string;
  skill: IeltsSkill;
  completedAt: string;
  durationSeconds: number;
  rawScore?: number;
  maxScore?: number;
  bandScore: number | null;
  testSlug?: string;
  breakdownByType?: Record<string, { correct: number; total: number }>;
  questionDetails?: Array<{
    questionId: string;
    number: number;
    type: string;
    prompt: string;
    userAnswer: string;
    acceptedAnswers: string[];
    isCorrect: boolean;
    explanationVi: string;
    explanationEn: string;
    sectionRef?: string;
  }>;
  writingReview?: {
    taskType: string;
    promptText: string;
    essayText: string;
    wordCount: number;
    isPublic: boolean;
    chartImageUrl?: string;
    summaryVi: string;
    strengthsVi?: string[];
    improvementsVi?: string[];
    criteria: {
      taskResponse: { band: number; feedbackVi: string };
      coherenceCohesion: { band: number; feedbackVi: string };
      lexicalResource: { band: number; feedbackVi: string };
      grammaticalRange: { band: number; feedbackVi: string };
    };
    band8Rewrite: string;
  };
  speakingReview?: {
    part: string;
    promptText: string;
    transcript: string;
    isPublic: boolean;
    strengthsVi?: string[];
    improvementsVi?: string[];
    pronunciationDetails?: {
      accuracyScore: number;
      fluencyScore: number;
      prosodyScore?: number | null;
      completenessScore?: number;
      words?: Array<{
        word: string;
        accuracyScore: number;
        errorType?: string;
        ipa?: string;
      }>;
    };
    criteria: {
      fluencyCoherence: { band: number; feedbackVi: string };
      lexicalResource: { band: number; feedbackVi: string };
      grammaticalRange: { band: number; feedbackVi: string };
      pronunciation: { band: number; feedbackVi: string; referenceNoteVi: string };
    };
    improvedAnswer: string;
  };
}

export interface AdminAnonymousAnalyticsPayload {
  totals: {
    testAttempts: number;
    dailyExamAttempts: number;
    writingSubmissions: number;
    speakingSubmissions: number;
    trackedAnswers: number;
  };
  topTests: Array<{
    testId: string;
    testSlug: string;
    testTitle: string;
    skill: IeltsSkill;
    attemptCount: number;
    avgAccuracyPercent: number;
    avgBand: number | null;
  }>;
  hardestQuestions: Array<{
    testId: string;
    testSlug: string;
    testTitle: string;
    skill: IeltsSkill;
    questionNumber: number;
    questionType: string;
    promptSnippet: string;
    totalAnswers: number;
    wrongAnswers: number;
    wrongRatePercent: number;
  }>;
  questionTypeOverview: Array<{
    type: string;
    labelVi: string;
    totalAnswers: number;
    wrongAnswers: number;
    wrongRatePercent: number;
  }>;
  answerTableReady: boolean;
}
