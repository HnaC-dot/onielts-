import { countWords } from "./writing-diff";
import type { GradingResult, TaskGradingResult } from "./writing.types";

export interface WritingCriteriaScoresSnapshot {
  taskResponse: number;
  coherenceCohesion: number;
  lexicalResource: number;
  grammaticalRangeAccuracy: number;
}

export interface WritingAttemptSnapshot {
  attemptNumber: number;
  overallBand: number;
  gradedAt: string;
  answers: Record<1 | 2, string>;
  tasks: Record<
    1 | 2,
    {
      overallBand: number;
      criteria: WritingCriteriaScoresSnapshot;
    }
  >;
}

export interface WritingBandDelta {
  attemptBefore: number;
  attemptAfter: number;
  overallBefore: number;
  overallAfter: number;
  overallDelta: number;
  taskBefore: number;
  taskAfter: number;
  taskDelta: number;
  criteria: Record<
    keyof WritingCriteriaScoresSnapshot,
    { before: number; after: number; delta: number }
  >;
  wordCountBefore: number;
  wordCountAfter: number;
  improvedCriteriaCount: number;
  summaryVi: string;
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

export function buildWritingAttemptSnapshot(
  grading: GradingResult,
  answers: Record<1 | 2, string>,
  attemptNumber: number
): WritingAttemptSnapshot {
  const mapTask = (t: TaskGradingResult) => ({
    overallBand: t.overallBand,
    criteria: {
      taskResponse: t.criteria.taskResponse.score,
      coherenceCohesion: t.criteria.coherenceCohesion.score,
      lexicalResource: t.criteria.lexicalResource.score,
      grammaticalRangeAccuracy: t.criteria.grammaticalRangeAccuracy.score,
    },
  });

  return {
    attemptNumber,
    overallBand: grading.overallBand,
    gradedAt: grading.gradedAt,
    answers: { 1: answers[1] ?? "", 2: answers[2] ?? "" },
    tasks: {
      1: mapTask(grading.tasks[1]),
      2: mapTask(grading.tasks[2]),
    },
  };
}

export function formatBandDelta(delta: number): string {
  const rounded = roundOneDecimal(delta);
  if (rounded > 0) return `+${rounded.toFixed(1)}`;
  if (rounded < 0) return rounded.toFixed(1);
  return "0.0";
}

/**
 * Compares a learner's previous Writing submission snapshot against their newly
 * rewritten & regraded attempt for a specific Task (1 or 2).
 */
export function computeWritingBandDelta(
  previous: WritingAttemptSnapshot,
  currentTask: TaskGradingResult,
  currentOverallBand: number,
  currentEssay: string,
  partNumber: 1 | 2
): WritingBandDelta {
  const prevTask = previous.tasks[partNumber];
  const prevEssay = previous.answers[partNumber] ?? "";

  const keys: Array<keyof WritingCriteriaScoresSnapshot> = [
    "taskResponse",
    "coherenceCohesion",
    "lexicalResource",
    "grammaticalRangeAccuracy",
  ];

  const criteria = {} as WritingBandDelta["criteria"];
  let improvedCriteriaCount = 0;

  for (const key of keys) {
    const before = prevTask.criteria[key];
    const after = currentTask.criteria[key].score;
    const delta = roundOneDecimal(after - before);
    if (delta > 0) improvedCriteriaCount += 1;
    criteria[key] = { before, after, delta };
  }

  const overallDelta = roundOneDecimal(currentOverallBand - previous.overallBand);
  const taskDelta = roundOneDecimal(currentTask.overallBand - prevTask.overallBand);
  const wordCountBefore = countWords(prevEssay);
  const wordCountAfter = countWords(currentEssay);

  let summaryVi: string;
  if (taskDelta > 0) {
    summaryVi = `Tuyệt vời! Bài viết lại Task ${partNumber} đã tăng ${formatBandDelta(taskDelta)} Band (${prevTask.overallBand.toFixed(1)} → ${currentTask.overallBand.toFixed(1)}), cải thiện rõ ở ${improvedCriteriaCount}/4 tiêu chí.`;
  } else if (improvedCriteriaCount > 0) {
    summaryVi = `Bài viết lại đã cải thiện điểm ở ${improvedCriteriaCount}/4 tiêu chí dù Band tổng Task ${partNumber} vẫn giữ mức ${currentTask.overallBand.toFixed(1)}. Xem phần diff bên dưới để tiếp tục tối ưu!`;
  } else if (taskDelta === 0) {
    summaryVi = `Band Task ${partNumber} giữ ổn định ở ${currentTask.overallBand.toFixed(1)}. Thử áp dụng sâu hơn phần Nâng cấp từ vựng/cấu trúc của Onie cho lần sửa tới.`;
  } else {
    summaryVi = `Bản sửa mới giảm nhẹ ${formatBandDelta(taskDelta)} Band so với lần trước (${prevTask.overallBand.toFixed(1)} → ${currentTask.overallBand.toFixed(1)}). Hãy đối chiếu bản 1 và bản 2 bên dưới để giữ lại các đoạn diễn đạt tốt của bản cũ.`;
  }

  return {
    attemptBefore: previous.attemptNumber,
    attemptAfter: previous.attemptNumber + 1,
    overallBefore: previous.overallBand,
    overallAfter: currentOverallBand,
    overallDelta,
    taskBefore: prevTask.overallBand,
    taskAfter: currentTask.overallBand,
    taskDelta,
    criteria,
    wordCountBefore,
    wordCountAfter,
    improvedCriteriaCount,
    summaryVi,
  };
}
