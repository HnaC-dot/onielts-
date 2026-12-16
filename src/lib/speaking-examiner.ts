import type { SpeakingDraftResult } from "./speaking-service";
import type { SpeakingPartGroup, SpeakingPartNumber } from "./speaking.types";

export const PART2_PREP_SECONDS = 60;
export const PART2_SPEAK_SECONDS = 120;

export type OfficialSpeakingCriterionKey =
  | "fluencyCoherence"
  | "lexicalResource"
  | "grammaticalRangeAccuracy"
  | "pronunciation";

export interface ExaminerPartBreakdown {
  partNumber: SpeakingPartNumber;
  title: string;
  gradedCount: number;
  totalCount: number;
  band: number | null;
  speakingSeconds: number;
}

export interface RecurringPronunciationIssue {
  word: string;
  ipa?: string;
  occurrences: number;
  minAccuracy: number;
}

export interface SpeakingExaminerReport {
  overallBand: number | null;
  gradedCount: number;
  totalQuestions: number;
  partsCovered: number;
  totalSpeakingSeconds: number;
  totalWords: number;
  averageWpm: number;
  criteriaAverages: Record<OfficialSpeakingCriterionKey, number | null>;
  strongestCriterion: OfficialSpeakingCriterionKey | null;
  weakestCriterion: OfficialSpeakingCriterionKey | null;
  partBreakdown: ExaminerPartBreakdown[];
  recurringMispronouncedWords: RecurringPronunciationIssue[];
  coachingNoteVi: string;
}

export const SPEAKING_CRITERION_LABELS: Record<
  OfficialSpeakingCriterionKey,
  { vi: string; short: string }
> = {
  fluencyCoherence: { vi: "Độ trôi chảy & Mạch lạc (FC)", short: "FC" },
  lexicalResource: { vi: "Vốn từ vựng (LR)", short: "LR" },
  grammaticalRangeAccuracy: { vi: "Ngữ pháp (GRA)", short: "GRA" },
  pronunciation: { vi: "Phát âm (Pronunciation)", short: "PR" },
};

function roundHalfBand(value: number): number {
  return Math.round(value * 2) / 2;
}

/**
 * Aggregates individual graded answers across Speaking Parts 1, 2, and 3 into a
 * holistic IELTS Speaking Examiner report (balanced across Parts so Part 1 does not
 * outweigh Part 2 & Part 3, plus cross-part recurring pronunciation weaknesses).
 */
export function buildSpeakingExaminerReport(
  parts: SpeakingPartGroup[],
  gradedByQuestion: Record<number, SpeakingDraftResult | undefined>
): SpeakingExaminerReport {
  const criteriaKeys: OfficialSpeakingCriterionKey[] = [
    "fluencyCoherence",
    "lexicalResource",
    "grammaticalRangeAccuracy",
    "pronunciation",
  ];

  let gradedCount = 0;
  let totalQuestions = 0;
  let totalSpeakingSeconds = 0;
  let totalWords = 0;

  const partBreakdown: ExaminerPartBreakdown[] = [];
  const perPartCriteriaMeans: Record<OfficialSpeakingCriterionKey, number[]> = {
    fluencyCoherence: [],
    lexicalResource: [],
    grammaticalRangeAccuracy: [],
    pronunciation: [],
  };
  const mispronouncedMap = new Map<
    string,
    { word: string; ipa?: string; occurrences: number; minAccuracy: number }
  >();

  for (const part of parts) {
    totalQuestions += part.questions.length;
    const partResults: SpeakingDraftResult[] = [];
    let partSeconds = 0;

    for (const q of part.questions) {
      const res = gradedByQuestion[q.questionNumber];
      if (!res || res.overallBand <= 0) continue;
      partResults.push(res);
      gradedCount += 1;
      partSeconds += Math.max(0, res.speakingTimeSeconds || 0);
      totalSpeakingSeconds += Math.max(0, res.speakingTimeSeconds || 0);
      totalWords += Math.max(0, res.wordCount || 0);

      for (const token of res.pronunciation?.actualTranscriptWords ?? []) {
        const cleanWord = token.word
          .replace(/^[^a-zA-Z']+|[^a-zA-Z']+$/g, "")
          .toLowerCase();
        if (!cleanWord || cleanWord.length < 3) continue;
        const isWeak =
          token.errorType === "mispronunciation" ||
          (Number.isFinite(token.accuracyScore) && token.accuracyScore < 72);
        if (!isWeak) continue;

        const existing = mispronouncedMap.get(cleanWord);
        if (!existing) {
          mispronouncedMap.set(cleanWord, {
            word: cleanWord,
            ipa: token.ipa,
            occurrences: 1,
            minAccuracy: Math.round(token.accuracyScore),
          });
        } else {
          existing.occurrences += 1;
          existing.minAccuracy = Math.min(
            existing.minAccuracy,
            Math.round(token.accuracyScore)
          );
          if (!existing.ipa && token.ipa) existing.ipa = token.ipa;
        }
      }
    }

    if (partResults.length > 0) {
      for (const key of criteriaKeys) {
        const scores = partResults
          .map((r) => r.criteria?.[key]?.score)
          .filter((s): s is number => typeof s === "number" && Number.isFinite(s) && s > 0);
        if (scores.length > 0) {
          perPartCriteriaMeans[key].push(
            scores.reduce((sum, s) => sum + s, 0) / scores.length
          );
        }
      }
    }

    const partMean =
      partResults.length > 0
        ? roundHalfBand(
            partResults.reduce((s, r) => s + r.overallBand, 0) / partResults.length
          )
        : null;

    partBreakdown.push({
      partNumber: part.partNumber,
      title: part.title,
      gradedCount: partResults.length,
      totalCount: part.questions.length,
      band: partMean,
      speakingSeconds: partSeconds,
    });
  }

  const criteriaAverages: Record<OfficialSpeakingCriterionKey, number | null> = {
    fluencyCoherence: null,
    lexicalResource: null,
    grammaticalRangeAccuracy: null,
    pronunciation: null,
  };

  const validCriteriaScores: Array<{
    key: OfficialSpeakingCriterionKey;
    rounded: number;
    rawMean: number;
  }> = [];
  for (const key of criteriaKeys) {
    const arr = perPartCriteriaMeans[key];
    if (arr.length > 0) {
      const rawMean = arr.reduce((s, v) => s + v, 0) / arr.length;
      const rounded = roundHalfBand(rawMean);
      criteriaAverages[key] = rounded;
      validCriteriaScores.push({ key, rounded, rawMean });
    }
  }

  const overallBand =
    validCriteriaScores.length > 0
      ? roundHalfBand(
          validCriteriaScores.reduce((s, item) => s + item.rounded, 0) /
            validCriteriaScores.length
        )
      : null;

  let strongestCriterion: OfficialSpeakingCriterionKey | null = null;
  let weakestCriterion: OfficialSpeakingCriterionKey | null = null;
  if (validCriteriaScores.length > 0) {
    const sorted = [...validCriteriaScores].sort((a, b) => a.rawMean - b.rawMean);
    weakestCriterion = sorted[0].key;
    strongestCriterion = sorted[sorted.length - 1].key;
  }

  const recurringMispronouncedWords = [...mispronouncedMap.values()]
    .sort((a, b) => b.occurrences - a.occurrences || a.minAccuracy - b.minAccuracy)
    .slice(0, 6);

  const partsCovered = partBreakdown.filter((p) => p.gradedCount > 0).length;
  const averageWpm =
    totalSpeakingSeconds >= 10
      ? Math.round((totalWords / totalSpeakingSeconds) * 60)
      : 0;

  let coachingNoteVi =
    "Hoàn thành câu trả lời xuyên suốt cả 3 Parts để Onie tổng hợp Band điểm toàn diện.";
  if (overallBand !== null && weakestCriterion && strongestCriterion) {
    const weakLabel = SPEAKING_CRITERION_LABELS[weakestCriterion].vi;
    const strongLabel = SPEAKING_CRITERION_LABELS[strongestCriterion].vi;
    if (partsCovered < parts.length) {
      coachingNoteVi = `Bạn đã hoàn thành ${partsCovered}/${parts.length} phần. Điểm nổi bật nhất hiện tại là ${strongLabel}, nên ưu tiên cải thiện ${weakLabel} ở các phần còn lại.`;
    } else {
      coachingNoteVi = `Chúc mừng bạn đã hoàn thành trọn vẹn cả 3 Parts! Thế mạnh của bạn là ${strongLabel}. Để bứt tốc thêm +0.5 đến +1.0 Band, hãy tập trung nâng cấp ${weakLabel}.`;
    }
  }

  return {
    overallBand,
    gradedCount,
    totalQuestions,
    partsCovered,
    totalSpeakingSeconds,
    totalWords,
    averageWpm,
    criteriaAverages,
    strongestCriterion,
    weakestCriterion,
    partBreakdown,
    recurringMispronouncedWords,
    coachingNoteVi,
  };
}
