export type PacingStatus = "optimal" | "over" | "rushed";

export interface SectionPacingItem {
  id: string;
  label: string;
  elapsedSeconds: number;
  sharePercent: number;
  targetMinutes: number;
  maxRecommendedMinutes: number;
  status: PacingStatus;
}

export interface PacingAnalyticsReport {
  totalSeconds: number;
  items: SectionPacingItem[];
  warningVi: string | null;
  warningEn: string | null;
}

const READING_PASSAGE_BUDGETS: ReadonlyArray<{
  targetMinutes: number;
  maxMinutes: number;
}> = [
  { targetMinutes: 18, maxMinutes: 20 },
  { targetMinutes: 20, maxMinutes: 22 },
  { targetMinutes: 22, maxMinutes: 25 },
];

export function formatMinutesCompact(seconds: number, isEn = false): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return isEn ? `${secs}s` : `${secs} giây`;
  if (secs === 0) return isEn ? `${mins} min` : `${mins} phút`;
  return isEn
    ? `${mins}m ${String(secs).padStart(2, "0")}s`
    : `${mins}p ${String(secs).padStart(2, "0")}s`;
}

/**
 * Analyzes per-passage time allocation for IELTS Reading (60 min total:
 * Passage 1 ~18m / max 20m, Passage 2 ~20m / max 22m, Passage 3 ~22m / max 25m).
 */
export function analyzeReadingPacing(
  sections: ReadonlyArray<{ id: string; title?: string }>,
  sectionDurations?: Record<string, number> | null
): PacingAnalyticsReport | null {
  if (!sectionDurations || sections.length === 0) return null;

  const rawEntries = sections.map((sec, idx) => {
    const budget = READING_PASSAGE_BUDGETS[idx] ?? {
      targetMinutes: 20,
      maxMinutes: 22,
    };
    const elapsedSeconds = Math.max(
      0,
      Math.round(Number(sectionDurations[sec.id] ?? 0))
    );
    return {
      id: sec.id,
      label: `Passage ${idx + 1}`,
      elapsedSeconds,
      targetMinutes: budget.targetMinutes,
      maxRecommendedMinutes: budget.maxMinutes,
    };
  });

  const totalSeconds = rawEntries.reduce((sum, e) => sum + e.elapsedSeconds, 0);
  if (totalSeconds <= 0) return null;

  const hasOverItem = rawEntries.some(
    (e) => e.elapsedSeconds > e.maxRecommendedMinutes * 60
  );

  const items: SectionPacingItem[] = rawEntries.map((entry) => {
    const sharePercent = Math.round((entry.elapsedSeconds / totalSeconds) * 100);
    let status: PacingStatus = "optimal";
    if (entry.elapsedSeconds > entry.maxRecommendedMinutes * 60) {
      status = "over";
    } else if (
      hasOverItem &&
      rawEntries.length > 1 &&
      totalSeconds >= 600 &&
      entry.elapsedSeconds < entry.targetMinutes * 60 * 0.45
    ) {
      status = "rushed";
    }
    return {
      ...entry,
      sharePercent,
      status,
    };
  });

  const worstOver = items
    .filter((i) => i.status === "over")
    .sort(
      (a, b) =>
        b.elapsedSeconds -
        b.maxRecommendedMinutes * 60 -
        (a.elapsedSeconds - a.maxRecommendedMinutes * 60)
    )[0];

  let warningVi: string | null = null;
  let warningEn: string | null = null;

  if (worstOver) {
    const actualMins = Math.round(worstOver.elapsedSeconds / 60);
    const overMins = Math.max(1, actualMins - worstOver.maxRecommendedMinutes);
    warningVi = `Bạn dành ${actualMins} phút cho ${worstOver.label} — vượt ${overMins} phút so với khuyến nghị (tối đa ${worstOver.maxRecommendedMinutes} phút). Hãy chốt mốc chuyển bài đúng giờ để tránh thiếu thời gian ở đoạn cuối.`;
    warningEn = `You spent ${actualMins} min on ${worstOver.label} — ${overMins} min above the recommended cap (${worstOver.maxRecommendedMinutes} min). Move on at your checkpoint to protect the final passage.`;
  }

  return {
    totalSeconds,
    items,
    warningVi,
    warningEn,
  };
}

/**
 * Analyzes per-task time allocation for IELTS Writing (60 min total:
 * Task 1 = 20 min / max 22 min; Task 2 = 40 min / max 42 min — Task 2 carries 2× weight).
 */
export function analyzeWritingPacing(
  taskDurations?: { task1Seconds: number; task2Seconds: number } | null,
  practicePart?: 1 | 2 | null
): PacingAnalyticsReport | null {
  if (!taskDurations) return null;

  const rawEntries: Array<{
    id: string;
    label: string;
    elapsedSeconds: number;
    targetMinutes: number;
    maxRecommendedMinutes: number;
  }> = [];

  if (practicePart !== 2) {
    rawEntries.push({
      id: "task-1",
      label: "Writing Task 1",
      elapsedSeconds: Math.max(0, Math.round(taskDurations.task1Seconds || 0)),
      targetMinutes: 20,
      maxRecommendedMinutes: 22,
    });
  }
  if (practicePart !== 1) {
    rawEntries.push({
      id: "task-2",
      label: "Writing Task 2",
      elapsedSeconds: Math.max(0, Math.round(taskDurations.task2Seconds || 0)),
      targetMinutes: 40,
      maxRecommendedMinutes: 42,
    });
  }

  const totalSeconds = rawEntries.reduce((sum, e) => sum + e.elapsedSeconds, 0);
  if (totalSeconds <= 0) return null;

  const task1 = rawEntries.find((e) => e.id === "task-1");
  const task1Over = Boolean(
    task1 && task1.elapsedSeconds > task1.maxRecommendedMinutes * 60
  );

  const items: SectionPacingItem[] = rawEntries.map((entry) => {
    const sharePercent = Math.round((entry.elapsedSeconds / totalSeconds) * 100);
    let status: PacingStatus = "optimal";
    if (entry.elapsedSeconds > entry.maxRecommendedMinutes * 60) {
      status = "over";
    } else if (
      entry.id === "task-2" &&
      task1Over &&
      entry.elapsedSeconds < 25 * 60
    ) {
      status = "rushed";
    }
    return {
      ...entry,
      sharePercent,
      status,
    };
  });

  let warningVi: string | null = null;
  let warningEn: string | null = null;

  const overItem = items.find((i) => i.status === "over");
  if (overItem?.id === "task-1") {
    const actualMins = Math.round(overItem.elapsedSeconds / 60);
    warningVi = `Bạn dành ${actualMins} phút cho Task 1 (khuyến nghị tối đa 20 phút). Vì Task 2 chiếm gấp đôi trọng số (2/3 điểm Writing), hãy dành ít nhất 40 phút cho Task 2.`;
    warningEn = `You spent ${actualMins} min on Task 1 (recommended max 20 min). Task 2 carries double weight (2/3 of Writing), so protect at least 40 min for Task 2.`;
  } else if (overItem?.id === "task-2") {
    const actualMins = Math.round(overItem.elapsedSeconds / 60);
    warningVi = `Bạn dành ${actualMins} phút cho Task 2 (khuyến nghị 40 phút). Hãy dành 3–4 phút cuối để soát lỗi chính tả và ngữ pháp.`;
    warningEn = `You spent ${actualMins} min on Task 2 (target 40 min). Leave 3–4 minutes at the end to proofread grammar and spelling.`;
  }

  return {
    totalSeconds,
    items,
    warningVi,
    warningEn,
  };
}
