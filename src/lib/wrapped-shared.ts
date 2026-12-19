/**
 * Shared types & pure monthly aggregation helpers for "IELTS Wrapped" (/wrapped).
 * All timezone calculations use Asia/Ho_Chi_Minh (UTC+7).
 */

export type WrappedPeakBucket = "night_owl" | "early_bird" | "noon_warrior" | "evening_grinder";
export type WrappedSkillKey = "reading" | "listening" | "writing" | "speaking" | "vocab";

export interface WrappedStubbornWord {
  term: string;
  definitionVi: string;
  lapses: number;
}

export interface MonthlyWrappedData {
  monthKey: string; // YYYY-MM
  monthLabelVi: string;
  monthLabelEn: string;
  hasRealData: boolean;
  isSample?: boolean;
  totalActivities: number;
  totalTestsAndSkills: number;
  peakBucket: WrappedPeakBucket;
  peakTitleVi: string;
  peakTitleEn: string;
  peakWindowLabelVi: string;
  peakWindowLabelEn: string;
  strongestSkill: WrappedSkillKey;
  strongestSkillCount: number;
  averageBand: number | null;
  skillCounts: Record<WrappedSkillKey, number>;
  totalVocabReviewed: number;
  vocabStreak: number;
  vocabXp: number;
  stubbornWord: WrappedStubbornWord | null;
}

export interface WrappedRawInputs {
  monthKey: string;
  testAttempts: Array<{ skill: string; band_score: number | null; completed_at: string }>;
  writingSubmissions: Array<{ overall_band: number; created_at: string }>;
  speakingSubmissions: Array<{ overall_band: number; created_at: string }>;
  vocabReviews: Array<{ card_id: string; rating: number; reviewed_at: string }>;
  flashcards: Array<{
    id: string;
    term: string;
    definition_vi: string;
    fsrs_lapses?: number;
    is_leech?: boolean;
  }>;
  vocabStats: {
    current_streak: number;
    longest_streak: number;
    total_xp: number;
  };
}

const PEAK_META: Record<
  WrappedPeakBucket,
  { titleVi: string; titleEn: string; windowVi: string; windowEn: string }
> = {
  night_owl: {
    titleVi: "Cú đêm cày IELTS",
    titleEn: "Midnight IELTS Owl",
    windowVi: "22:00 – 04:59",
    windowEn: "10 PM – 5 AM",
  },
  early_bird: {
    titleVi: "Chim sớm săn Band",
    titleEn: "Early Bird Band Hunter",
    windowVi: "05:00 – 10:59",
    windowEn: "5 AM – 11 AM",
  },
  noon_warrior: {
    titleVi: "Chiến thần giờ trưa",
    titleEn: "Midday Sprint Warrior",
    windowVi: "11:00 – 15:59",
    windowEn: "11 AM – 4 PM",
  },
  evening_grinder: {
    titleVi: "Chiến binh chiều tối",
    titleEn: "Evening Study Grinder",
    windowVi: "16:00 – 21:59",
    windowEn: "4 PM – 10 PM",
  },
};

export function getVietnamMonthKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "12";
  return `${year}-${month}`;
}

export function formatMonthLabels(monthKey: string): { vi: string; en: string } {
  const [yStr, mStr] = monthKey.split("-");
  const year = Number.parseInt(yStr, 10) || 2026;
  const month = Number.parseInt(mStr, 10) || 1;
  const enMonths = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  return {
    vi: `Tháng ${month}/${year}`,
    en: `${enMonths[Math.max(0, Math.min(11, month - 1))]} ${year}`,
  };
}

export function extractVietnamHour(isoString: string): number | null {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return null;
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    hour12: false,
  }).format(dt);
  const parsed = Number.parseInt(hourStr, 10);
  if (!Number.isFinite(parsed)) return null;
  return parsed % 24;
}

export function hourToPeakBucket(hour: number): WrappedPeakBucket {
  if (hour >= 5 && hour <= 10) return "early_bird";
  if (hour >= 11 && hour <= 15) return "noon_warrior";
  if (hour >= 16 && hour <= 21) return "evening_grinder";
  return "night_owl";
}

export function classifyVietnamPeakHour(timestamps: ReadonlyArray<string>): {
  bucket: WrappedPeakBucket;
  titleVi: string;
  titleEn: string;
  windowVi: string;
  windowEn: string;
} {
  const counts: Record<WrappedPeakBucket, number> = {
    night_owl: 0,
    early_bird: 0,
    noon_warrior: 0,
    evening_grinder: 0,
  };

  for (const ts of timestamps) {
    const h = extractVietnamHour(ts);
    if (h === null) continue;
    counts[hourToPeakBucket(h)] += 1;
  }

  let best: WrappedPeakBucket = "evening_grinder";
  let bestCount = -1;
  for (const key of ["night_owl", "early_bird", "noon_warrior", "evening_grinder"] as const) {
    if (counts[key] > bestCount) {
      bestCount = counts[key];
      best = key;
    }
  }

  const meta = PEAK_META[best];
  return {
    bucket: best,
    titleVi: meta.titleVi,
    titleEn: meta.titleEn,
    windowVi: meta.windowVi,
    windowEn: meta.windowEn,
  };
}

export function roundToHalfBand(raw: number): number {
  return Math.round(raw * 2) / 2;
}

export function computeMonthlyWrappedSummary(inputs: WrappedRawInputs): MonthlyWrappedData {
  const labels = formatMonthLabels(inputs.monthKey);

  const skillCounts: Record<WrappedSkillKey, number> = {
    reading: 0,
    listening: 0,
    writing: inputs.writingSubmissions.length,
    speaking: inputs.speakingSubmissions.length,
    vocab: inputs.vocabReviews.length,
  };

  const bandValues: number[] = [];
  const timestamps: string[] = [];

  for (const attempt of inputs.testAttempts) {
    if (attempt.skill === "reading") skillCounts.reading += 1;
    else if (attempt.skill === "listening") skillCounts.listening += 1;
    else if (attempt.skill === "writing") skillCounts.writing += 1;
    else if (attempt.skill === "speaking") skillCounts.speaking += 1;

    if (typeof attempt.band_score === "number" && attempt.band_score > 0) {
      bandValues.push(attempt.band_score);
    }
    if (attempt.completed_at) timestamps.push(attempt.completed_at);
  }

  for (const w of inputs.writingSubmissions) {
    if (typeof w.overall_band === "number" && w.overall_band > 0) {
      bandValues.push(w.overall_band);
    }
    if (w.created_at) timestamps.push(w.created_at);
  }

  for (const s of inputs.speakingSubmissions) {
    if (typeof s.overall_band === "number" && s.overall_band > 0) {
      bandValues.push(s.overall_band);
    }
    if (s.created_at) timestamps.push(s.created_at);
  }

  for (const log of inputs.vocabReviews) {
    if (log.reviewed_at) timestamps.push(log.reviewed_at);
  }

  const totalTestsAndSkills =
    skillCounts.reading + skillCounts.listening + skillCounts.writing + skillCounts.speaking;
  const totalVocabReviewed = inputs.vocabReviews.length;
  const totalActivities = totalTestsAndSkills + totalVocabReviewed;
  const hasRealData = totalActivities > 0;

  const peak = classifyVietnamPeakHour(timestamps);

  // Pick strongest skill (prefer IELTS 4 skills if present, otherwise vocab)
  const coreSkills: WrappedSkillKey[] = ["reading", "listening", "writing", "speaking"];
  let strongestSkill: WrappedSkillKey = "vocab";
  let strongestSkillCount = skillCounts.vocab;

  if (totalTestsAndSkills > 0) {
    strongestSkill = "reading";
    strongestSkillCount = -1;
    for (const sk of coreSkills) {
      if (skillCounts[sk] > strongestSkillCount) {
        strongestSkillCount = skillCounts[sk];
        strongestSkill = sk;
      }
    }
  }

  const averageBand =
    bandValues.length > 0
      ? roundToHalfBand(bandValues.reduce((sum, b) => sum + b, 0) / bandValues.length)
      : null;

  // Pick most stubborn word (highest fsrs_lapses / leech, fallback to most failed in logs)
  let stubbornWord: WrappedStubbornWord | null = null;
  const failedCounts = new Map<string, number>();
  for (const log of inputs.vocabReviews) {
    if (log.rating === 1) {
      failedCounts.set(log.card_id, (failedCounts.get(log.card_id) ?? 0) + 1);
    }
  }

  const rankedCards = [...inputs.flashcards]
    .map((card) => ({
      card,
      score: Math.max(card.fsrs_lapses ?? 0, failedCounts.get(card.id) ?? 0),
    }))
    .filter((entry) => entry.score > 0 || entry.card.is_leech)
    .sort((a, b) => b.score - a.score);

  if (rankedCards.length > 0) {
    const top = rankedCards[0];
    stubbornWord = {
      term: top.card.term,
      definitionVi: top.card.definition_vi,
      lapses: Math.max(1, top.score),
    };
  } else if (inputs.vocabReviews.length > 0 && inputs.flashcards.length > 0) {
    const firstCard =
      inputs.flashcards.find((c) => c.id === inputs.vocabReviews[0].card_id) ??
      inputs.flashcards[0];
    stubbornWord = {
      term: firstCard.term,
      definitionVi: firstCard.definition_vi,
      lapses: Math.max(0, firstCard.fsrs_lapses ?? 0),
    };
  }

  return {
    monthKey: inputs.monthKey,
    monthLabelVi: labels.vi,
    monthLabelEn: labels.en,
    hasRealData,
    totalActivities,
    totalTestsAndSkills,
    peakBucket: peak.bucket,
    peakTitleVi: peak.titleVi,
    peakTitleEn: peak.titleEn,
    peakWindowLabelVi: peak.windowVi,
    peakWindowLabelEn: peak.windowEn,
    strongestSkill,
    strongestSkillCount: Math.max(0, strongestSkillCount),
    averageBand,
    skillCounts,
    totalVocabReviewed,
    vocabStreak: Math.max(inputs.vocabStats.current_streak, inputs.vocabStats.longest_streak),
    vocabXp: inputs.vocabStats.total_xp,
    stubbornWord,
  };
}

export function buildSampleWrappedData(monthKey: string): MonthlyWrappedData {
  const labels = formatMonthLabels(monthKey);
  return {
    monthKey,
    monthLabelVi: labels.vi,
    monthLabelEn: labels.en,
    hasRealData: true,
    isSample: true,
    totalActivities: 164,
    totalTestsAndSkills: 18,
    peakBucket: "night_owl",
    peakTitleVi: "Cú đêm cày IELTS",
    peakTitleEn: "Midnight IELTS Owl",
    peakWindowLabelVi: "22:00 – 04:59",
    peakWindowLabelEn: "10 PM – 5 AM",
    strongestSkill: "reading",
    strongestSkillCount: 8,
    averageBand: 7.0,
    skillCounts: {
      reading: 8,
      listening: 5,
      writing: 3,
      speaking: 2,
      vocab: 146,
    },
    totalVocabReviewed: 146,
    vocabStreak: 11,
    vocabXp: 1680,
    stubbornWord: {
      term: "exacerbate",
      definitionVi: "làm trầm trọng thêm (vấn đề sẵn có)",
      lapses: 4,
    },
  };
}
