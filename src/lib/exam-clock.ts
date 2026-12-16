export type ExamClockMode = "countdown" | "countup";

export interface ExamClockDisplay {
  formatted: string;
  isLowTime: boolean;
  isOverTime: boolean;
}

export function formatClockSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Formats an IELTS exam timer in either countdown (remaining time, `+MM:SS` if overtime)
 * or count-up (elapsed time) mode.
 */
export function formatExamClockDisplay(
  elapsedSeconds: number,
  limitSeconds: number,
  mode: ExamClockMode,
  lowTimeThresholdSeconds = 300
): ExamClockDisplay {
  const safeElapsed = Math.max(0, Math.floor(elapsedSeconds));
  const safeLimit = Math.max(0, Math.floor(limitSeconds));
  const isOverTime = safeLimit > 0 && safeElapsed > safeLimit;

  if (mode === "countup" || safeLimit <= 0) {
    return {
      formatted: formatClockSeconds(safeElapsed),
      isLowTime: false,
      isOverTime: safeLimit > 0 && safeElapsed >= safeLimit,
    };
  }

  if (isOverTime) {
    return {
      formatted: `+${formatClockSeconds(safeElapsed - safeLimit)}`,
      isLowTime: false,
      isOverTime: true,
    };
  }

  const remaining = Math.max(0, safeLimit - safeElapsed);
  return {
    formatted: formatClockSeconds(remaining),
    isLowTime: remaining > 0 && remaining <= lowTimeThresholdSeconds,
    isOverTime: false,
  };
}
