import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card as FsrsCard,
  type Grade,
} from "ts-fsrs";
import type { FlashcardItem, UserVocabStats } from "./types";

export type VocabFsrsRating = 1 | 2 | 3 | 4;
export type VocabExerciseLevel = 1 | 2 | 3 | 4;
export type CardEnergyStatus = "critical" | "fading" | "fresh";

export interface VocabBehaviorInput {
  isCorrect: boolean;
  responseMs: number;
  usedHint?: boolean;
  exerciseLevel: VocabExerciseLevel;
}

export interface VocabScheduleResult {
  fsrs_state: 0 | 1 | 2 | 3;
  fsrs_stability: number;
  fsrs_difficulty: number;
  fsrs_elapsed_days: number;
  fsrs_scheduled_days: number;
  fsrs_lapses: number;
  last_review_at: string;
  next_review_at: string;
  mastery_level: 1 | 2 | 3 | 4;
  is_leech: boolean;
  // Legacy SM-2 mirrored fields for 100% backward compatibility
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  xp_delta: number;
}

export interface McqChoiceOption {
  id: string;
  label: string;
  isCorrect: boolean;
}

export interface SentenceValidationResult {
  valid: boolean;
  wordCount: number;
  containsTerm: boolean;
  reason?: "too_short" | "missing_term";
}

const FSRS_SCHEDULER = fsrs(
  generatorParameters({
    enable_fuzz: false,
    enable_short_term: true,
    request_retention: 0.9,
    maximum_interval: 365,
  })
);

const DAY_MS = 24 * 60 * 60 * 1000;

const FALLBACK_DISTRACTORS_VI: readonly string[] = [
  "tăng trưởng mạnh mẽ và đột biến",
  "duy trì trạng thái cân bằng ổn định",
  "hạn chế tiếp cận nguồn lực công cộng",
  "thúc đẩy quá trình chuyển đổi số",
  "phân bổ ngân sách chưa đồng đều",
  "suy giảm chất lượng môi trường sống",
  "khuyến khích đổi mới sáng tạo bền vững",
  "mở rộng quy mô hạ tầng đô thị",
  "điều chỉnh chính sách theo thực tiễn",
  "bảo tồn bản sắc văn hóa truyền thống",
];

const FALLBACK_DISTRACTORS_EN: readonly string[] = [
  "to accelerate long-term economic expansion",
  "to maintain ecological balance over time",
  "to restrict access to public resources",
  "to promote sustainable urban innovation",
  "to preserve cultural heritage and traditions",
  "to allocate funding across regional sectors",
  "to measure demographic shifts accurately",
  "to strengthen institutional accountability",
];

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function normalizeCardMasteryLevel(card: Pick<FlashcardItem, "mastery_level" | "repetitions">): 1 | 2 | 3 | 4 {
  if (
    card.mastery_level === 1 ||
    card.mastery_level === 2 ||
    card.mastery_level === 3 ||
    card.mastery_level === 4
  ) {
    return card.mastery_level;
  }
  const reps = card.repetitions ?? 0;
  if (reps >= 4) return 4;
  if (reps >= 3) return 3;
  if (reps >= 1) return 2;
  return 1;
}

export function resolveCardStability(card: Pick<FlashcardItem, "fsrs_stability" | "interval_days" | "repetitions">): number {
  if (typeof card.fsrs_stability === "number" && Number.isFinite(card.fsrs_stability) && card.fsrs_stability > 0) {
    return card.fsrs_stability;
  }
  if ((card.repetitions ?? 0) > 0) {
    return Math.max(1, card.interval_days || 1);
  }
  return 0;
}

export function resolveCardLastReviewMs(
  card: Pick<FlashcardItem, "last_review_at" | "next_review_at" | "interval_days" | "created_at" | "repetitions">,
  nowMs: number
): number {
  if (card.last_review_at) {
    const parsed = Date.parse(card.last_review_at);
    if (!Number.isNaN(parsed)) return parsed;
  }
  // Legacy cards migrated from SM-2 without last_review_at: infer from next_review_at - interval_days
  const nextMs = Date.parse(card.next_review_at || "");
  if (!Number.isNaN(nextMs) && (card.repetitions ?? 0) > 0) {
    const inferred = nextMs - Math.max(1, card.interval_days || 1) * DAY_MS;
    if (Number.isFinite(inferred)) return inferred;
  }
  const createdMs = Date.parse(card.created_at || "");
  return Number.isNaN(createdMs) ? nowMs : createdMs;
}

/**
 * Computes on-the-fly Memory Energy (0–100%) using the FSRS forgetting curve:
 * - New cards (`repetitions === 0` or `fsrs_stability <= 0`): initialized at 25%
 * - Reviewed cards: `round(100 * (1 + elapsedDays / (9 * fsrs_stability))^-1)`
 */
export function computeCardEnergy(
  card: Pick<
    FlashcardItem,
    "repetitions" | "fsrs_stability" | "interval_days" | "last_review_at" | "next_review_at" | "created_at"
  >,
  now: Date | number = Date.now()
): number {
  const stability = resolveCardStability(card);
  if ((card.repetitions ?? 0) <= 0 || stability <= 0) {
    return 25;
  }
  const nowMs = typeof now === "number" ? now : now.getTime();
  const lastMs = resolveCardLastReviewMs(card, nowMs);
  const elapsedDays = Math.max(0, (nowMs - lastMs) / DAY_MS);
  const retrievability = Math.pow(1 + elapsedDays / (9 * stability), -1);
  return clamp(Math.round(100 * retrievability), 0, 100);
}

/**
 * Thresholds:
 * - `<40%` -> critical ("Báo động quên")
 * - `40–74%` -> fading ("Sắp phai")
 * - `>=75%` -> fresh ("Đang tươi")
 */
export function classifyCardEnergy(energy: number): CardEnergyStatus {
  if (energy < 40) return "critical";
  if (energy < 75) return "fading";
  return "fresh";
}

export function isCardLeech(card: Pick<FlashcardItem, "is_leech" | "fsrs_lapses">): boolean {
  if (typeof card.is_leech === "boolean") return card.is_leech;
  return (card.fsrs_lapses ?? 0) >= 3;
}

/**
 * Automatically maps learner exercise behavior to FSRS Rating (1=Again, 2=Hard, 3=Good, 4=Easy),
 * eliminating tedious manual 4-button SM-2 self-grading.
 */
export function mapBehaviorToFsrsRating(input: VocabBehaviorInput): VocabFsrsRating {
  if (!input.isCorrect) return 1;
  const responseMs = Math.max(0, input.responseMs);
  if (input.usedHint) return 2;

  if (input.exerciseLevel === 1) {
    if (responseMs > 0 && responseMs <= 3500) return 4;
    if (responseMs > 12000) return 2;
    return 3;
  }

  if (input.exerciseLevel === 2) {
    if (responseMs > 0 && responseMs <= 6000) return 4;
    if (responseMs > 25000) return 2;
    return 3;
  }

  // Level 3: Speed Recall (8s)
  if (input.exerciseLevel === 3) {
    if (responseMs > 0 && responseMs <= 4500) return 4;
    if (responseMs > 7000) return 2;
    return 3;
  }

  // Level 4: Short Sentence Production
  if (responseMs > 0 && responseMs <= 20000) return 4;
  if (responseMs > 60000) return 2;
  return 3;
}

export function mapLegacySm2QualityToFsrsRating(quality: 1 | 3 | 4 | 5): VocabFsrsRating {
  if (quality === 1) return 1;
  if (quality === 3) return 2;
  if (quality === 4) return 3;
  return 4;
}

function toFsrsCard(card: FlashcardItem, now: Date): FsrsCard {
  const empty = createEmptyCard(now);
  const stability = resolveCardStability(card);
  const reps = Math.max(0, card.repetitions ?? 0);

  if (reps === 0 && stability <= 0 && (card.fsrs_state ?? 0) === 0) {
    return empty;
  }

  const stateNum =
    card.fsrs_state === 0 || card.fsrs_state === 1 || card.fsrs_state === 2 || card.fsrs_state === 3
      ? card.fsrs_state
      : reps > 0
      ? State.Review
      : State.New;

  const dueDate = card.next_review_at ? new Date(card.next_review_at) : now;
  const lastReviewMs = resolveCardLastReviewMs(card, now.getTime());

  return {
    ...empty,
    due: Number.isNaN(dueDate.getTime()) ? now : dueDate,
    stability: Math.max(0.1, stability || 1),
    difficulty:
      typeof card.fsrs_difficulty === "number" && card.fsrs_difficulty > 0
        ? clamp(card.fsrs_difficulty, 1, 10)
        : 5,
    scheduled_days: Math.max(0, card.fsrs_scheduled_days ?? card.interval_days ?? 0),
    learning_steps: 0,
    reps,
    lapses: Math.max(0, card.fsrs_lapses ?? 0),
    state: stateNum as State,
    last_review: new Date(lastReviewMs),
  };
}

function toFsrsGrade(rating: VocabFsrsRating): Grade {
  switch (rating) {
    case 1:
      return Rating.Again;
    case 2:
      return Rating.Hard;
    case 3:
      return Rating.Good;
    case 4:
      return Rating.Easy;
  }
}

export function isVocabCardDueForXp(
  card: Pick<FlashcardItem, "last_review_at" | "next_review_at">,
  now: Date = new Date()
): boolean {
  if (!card.last_review_at || !card.next_review_at) return true;
  const dueMs = Date.parse(card.next_review_at);
  if (!Number.isFinite(dueMs)) return true;
  return dueMs <= now.getTime();
}

export function computeReviewXpDelta(
  rating: VocabFsrsRating,
  exerciseLevel: VocabExerciseLevel,
  responseMs: number,
  speedRecallBonus = false
): number {
  const baseByRating: Record<VocabFsrsRating, number> = {
    1: 2,
    2: 8,
    3: 12,
    4: 15,
  };
  let xp = baseByRating[rating];
  if (rating >= 3 && exerciseLevel === 3 && speedRecallBonus && responseMs > 0 && responseMs <= 4500) {
    xp += 10;
  }
  return clamp(xp, 0, 50);
}

function formatFsrsIntervalLabel(diffMs: number, isEn: boolean): string {
  const safeMs = Math.max(0, diffMs);
  if (safeMs < 60_000) return isEn ? "<1m" : "<1 phút";
  if (safeMs < 3_600_000) {
    const mins = Math.max(1, Math.round(safeMs / 60_000));
    return isEn ? `${mins}m` : `${mins} phút`;
  }
  if (safeMs < DAY_MS) {
    const hrs = Math.max(1, Math.round(safeMs / 3_600_000));
    return isEn ? `${hrs}h` : `${hrs} giờ`;
  }
  if (safeMs < 30 * DAY_MS) {
    const days = Math.max(1, Math.round(safeMs / DAY_MS));
    return isEn ? `${days}d` : `${days} ngày`;
  }
  if (safeMs < 365 * DAY_MS) {
    const months = (safeMs / (30 * DAY_MS)).toFixed(1).replace(/\.0$/, "");
    return isEn ? `${months}mo` : `${months} tháng`;
  }
  const years = (safeMs / (365 * DAY_MS)).toFixed(1).replace(/\.0$/, "");
  return isEn ? `${years}y` : `${years} năm`;
}

/**
 * Previews Anki-style next review intervals for all 4 FSRS ratings (Again/Hard/Good/Easy).
 */
export function previewFsrsIntervalLabels(
  card: FlashcardItem,
  nowMs: number,
  isEn: boolean
): Record<VocabFsrsRating, string> {
  const now = new Date(nowMs > 0 ? nowMs : Date.now());
  const fsrsCard = toFsrsCard(card, now);
  const preview = FSRS_SCHEDULER.repeat(fsrsCard, now);
  const originMs = now.getTime();
  return {
    1: formatFsrsIntervalLabel(preview[Rating.Again].card.due.getTime() - originMs, isEn),
    2: formatFsrsIntervalLabel(preview[Rating.Hard].card.due.getTime() - originMs, isEn),
    3: formatFsrsIntervalLabel(preview[Rating.Good].card.due.getTime() - originMs, isEn),
    4: formatFsrsIntervalLabel(preview[Rating.Easy].card.due.getTime() - originMs, isEn),
  };
}

/**
 * Runs ts-fsrs scheduling and computes next FSRS state, 3-level mastery progression,
 * Leech status, XP delta, and backward-compatible SM-2 mirror fields.
 */
export function scheduleVocabLoopCard(
  card: FlashcardItem,
  params: {
    rating: VocabFsrsRating;
    exerciseLevel?: VocabExerciseLevel;
    responseMs?: number;
    speedRecallBonus?: boolean;
    now?: Date;
    enforceDueXp?: boolean;
  }
): VocabScheduleResult {
  const now = params.now ?? new Date();
  const exerciseLevel = params.exerciseLevel ?? normalizeCardMasteryLevel(card);
  const responseMs = Math.max(0, params.responseMs ?? 0);
  const fsrsCard = toFsrsCard(card, now);

  const preview = FSRS_SCHEDULER.repeat(fsrsCard, now);
  const chosen = preview[toFsrsGrade(params.rating)];
  const nextCard = chosen.card;

  const prevLastMs = resolveCardLastReviewMs(card, now.getTime());
  const elapsedDays =
    (card.repetitions ?? 0) > 0
      ? Math.max(0, Math.round((now.getTime() - prevLastMs) / DAY_MS))
      : 0;

  // Ensure repeated misses also count toward Leech detection cleanly
  const prevLapses = Math.max(0, card.fsrs_lapses ?? 0);
  const computedLapses =
    params.rating === 1
      ? Math.max(nextCard.lapses, (card.repetitions ?? 0) > 0 || prevLapses > 0 ? prevLapses + 1 : nextCard.lapses)
      : Math.max(prevLapses, nextCard.lapses);

  const currentMastery = normalizeCardMasteryLevel(card);
  let nextMastery: 1 | 2 | 3 | 4 = currentMastery;
  if (params.rating === 1) {
    nextMastery = Math.max(1, currentMastery - 1) as 1 | 2 | 3 | 4;
  } else if (params.rating >= 3) {
    if (exerciseLevel >= currentMastery && currentMastery < 4) {
      nextMastery = (currentMastery + 1) as 1 | 2 | 3 | 4;
    }
  }

  const nextState = clamp(Number(nextCard.state), 0, 3) as 0 | 1 | 2 | 3;
  const scheduledDays = Math.max(0, Math.round(nextCard.scheduled_days));
  const nextReps = params.rating === 1 ? 0 : Math.max(0, card.repetitions ?? 0) + 1;

  // Mirror an approximate SM-2 ease_factor cleanly within [1.30, 3.00]
  const currentEase = Number.isFinite(card.ease_factor) ? card.ease_factor : 2.5;
  const easeDelta = params.rating === 1 ? -0.2 : params.rating === 2 ? -0.05 : params.rating === 3 ? 0.05 : 0.12;
  const nextEase = Number(clamp(currentEase + easeDelta, 1.3, 3.0).toFixed(2));

  return {
    fsrs_state: nextState,
    fsrs_stability: Number(Math.max(0.1, nextCard.stability).toFixed(4)),
    fsrs_difficulty: Number(clamp(nextCard.difficulty, 1, 10).toFixed(4)),
    fsrs_elapsed_days: elapsedDays,
    fsrs_scheduled_days: scheduledDays,
    fsrs_lapses: computedLapses,
    last_review_at: now.toISOString(),
    next_review_at: nextCard.due.toISOString(),
    mastery_level: nextMastery,
    is_leech: computedLapses >= 3,
    ease_factor: nextEase,
    interval_days: scheduledDays,
    repetitions: nextReps,
    xp_delta:
      !params.enforceDueXp || isVocabCardDueForXp(card, now)
        ? computeReviewXpDelta(
            params.rating,
            exerciseLevel,
            responseMs,
            Boolean(params.speedRecallBonus)
          )
        : 0,
  };
}

/**
 * Deterministic shuffle seeded by card ID + session salt so options appear well-mixed
 * while avoiding React hydration mismatches when called on user actions.
 */
function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Builds 4 MCQ choices for Level 1 (Quick Recognition).
 * Uses `card.distractors` when available, automatically topping up from other cards
 * in the learner's vocabulary deck and curated academic IELTS fallbacks.
 */
export function buildMcqChoices(
  targetCard: FlashcardItem,
  allCards: ReadonlyArray<FlashcardItem>,
  locale: "vi" | "en" = "vi",
  seedSalt = ""
): McqChoiceOption[] {
  const correctLabel = (
    locale === "en"
      ? targetCard.definition_en || targetCard.definition_vi
      : targetCard.definition_vi || targetCard.definition_en
  ).trim();

  const seen = new Set<string>([correctLabel.toLowerCase()]);
  const distractorPool: string[] = [];

  const pushCandidate = (raw: string | undefined) => {
    const cleaned = (raw ?? "").trim();
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    distractorPool.push(cleaned);
  };

  // 1. Card's stored distractors first
  if (Array.isArray(targetCard.distractors)) {
    for (const d of targetCard.distractors) {
      if (typeof d === "string") pushCandidate(d);
    }
  }

  // 2. Other cards from the user's vocabulary collection (prefer same POS first)
  const otherCards = allCards
    .filter((c) => c.id !== targetCard.id)
    .sort((a, b) => {
      const aSamePos = a.part_of_speech && a.part_of_speech === targetCard.part_of_speech ? 0 : 1;
      const bSamePos = b.part_of_speech && b.part_of_speech === targetCard.part_of_speech ? 0 : 1;
      if (aSamePos !== bSamePos) return aSamePos - bSamePos;
      return (
        deterministicHash(`${targetCard.id}:${a.id}:${seedSalt}`) -
        deterministicHash(`${targetCard.id}:${b.id}:${seedSalt}`)
      );
    });

  for (const c of otherCards) {
    if (distractorPool.length >= 3) break;
    const label =
      locale === "en" ? c.definition_en || c.definition_vi : c.definition_vi || c.definition_en;
    pushCandidate(label);
  }

  // 3. Curated IELTS academic fallbacks if the deck has fewer than 4 distinct meanings
  const fallbacks = locale === "en" ? FALLBACK_DISTRACTORS_EN : FALLBACK_DISTRACTORS_VI;
  const startOffset = deterministicHash(`${targetCard.id}:${seedSalt}`) % fallbacks.length;
  for (let i = 0; i < fallbacks.length && distractorPool.length < 3; i += 1) {
    pushCandidate(fallbacks[(startOffset + i) % fallbacks.length]);
  }

  const options: McqChoiceOption[] = [
    { id: "correct", label: correctLabel || targetCard.term, isCorrect: true },
    ...distractorPool.slice(0, 3).map((label, idx) => ({
      id: `d-${idx}`,
      label,
      isCorrect: false,
    })),
  ];

  // Deterministic order per card + session salt
  return options.sort(
    (a, b) =>
      deterministicHash(`${targetCard.id}:${a.label}:${seedSalt}`) -
      deterministicHash(`${targetCard.id}:${b.label}:${seedSalt}`)
  );
}

/**
 * Local Level 3 short-sentence check (>= 5 words and uses the target word or inflected stem).
 */
export function evaluateShortSentence(term: string, sentence: string): SentenceValidationResult {
  const cleanSentence = sentence.trim();
  const words = cleanSentence.split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w));
  const wordCount = words.length;

  const cleanTerm = term.trim().toLowerCase();
  const lowerSentence = cleanSentence.toLowerCase();

  let containsTerm = false;
  if (cleanTerm) {
    const escaped = cleanTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`, "i").test(lowerSentence)) {
      containsTerm = true;
    } else if (!/\s/.test(cleanTerm) && cleanTerm.length >= 4) {
      const stem = cleanTerm.replace(/(?:e|y|ing|ed|s)$/i, "");
      if (stem.length >= 3) {
        const stemEscaped = stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        containsTerm = new RegExp(`\\b${stemEscaped}[a-z]{0,6}\\b`, "i").test(lowerSentence);
      }
    } else if (cleanTerm.includes(" ")) {
      // Multi-word phrase: allow simple inflections on the first verb/word
      const parts = cleanTerm.split(/\s+/).filter(Boolean);
      const firstStem = parts[0].length >= 4 ? parts[0].replace(/(?:e|y)$/i, "") : parts[0];
      const rest = parts.slice(1).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
      const phraseRegex = new RegExp(
        `\\b${firstStem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[a-z]{0,5}\\s+${rest}\\b`,
        "i"
      );
      containsTerm = phraseRegex.test(lowerSentence);
    }
  }

  if (wordCount < 5) {
    return { valid: false, wordCount, containsTerm, reason: "too_short" };
  }
  if (!containsTerm) {
    return { valid: false, wordCount, containsTerm, reason: "missing_term" };
  }
  return { valid: true, wordCount, containsTerm: true };
}

/**
 * Pure Vietnam-timezone streak + shield progression logic (mirrors Postgres RPC
 * `public.submit_vocabloop_review` for local-store dev mode and unit testing).
 */
export function applyVocabStreakUpdate(
  current: UserVocabStats,
  vnToday: string,
  xpDelta: number
): { nextStats: UserVocabStats; shieldUsed: boolean } {
  const safeXp = clamp(Math.round(xpDelta), 0, 50);
  let currentStreak = current.current_streak;
  let streakShields = current.streak_shields;
  let shieldUsed = false;

  const lastDate = current.last_study_date;
  if (!lastDate) {
    currentStreak = 1;
  } else if (lastDate === vnToday) {
    // Already studied today — keep streak intact
  } else {
    const todayMs = Date.parse(`${vnToday}T00:00:00Z`);
    const lastMs = Date.parse(`${lastDate}T00:00:00Z`);
    const dayDiff = Math.round((todayMs - lastMs) / DAY_MS);

    if (dayDiff === 1) {
      currentStreak = Math.max(1, currentStreak + 1);
    } else if (dayDiff === 2 && streakShields > 0) {
      currentStreak = Math.max(1, currentStreak + 1);
      streakShields -= 1;
      shieldUsed = true;
    } else if (dayDiff > 1) {
      currentStreak = 1;
    }
  }

  const longestStreak = Math.max(current.longest_streak, currentStreak);
  const nextDate = !lastDate || lastDate < vnToday ? vnToday : lastDate;

  return {
    shieldUsed,
    nextStats: {
      ...current,
      current_streak: currentStreak,
      longest_streak: longestStreak,
      streak_shields: streakShields,
      total_xp: current.total_xp + safeXp,
      last_study_date: nextDate,
      updated_at: new Date().toISOString(),
    },
  };
}
