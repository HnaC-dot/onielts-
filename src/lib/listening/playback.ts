import type { ListeningCue, ListeningEvidence } from "../types";

export function activeListeningCue(cues: readonly ListeningCue[], time: number): number {
  let low = 0;
  let high = cues.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (cues[mid].startTime <= time) low = mid + 1;
    else high = mid;
  }
  const index = low - 1;
  return index >= 0 && time < cues[index].endTime ? index : -1;
}

export function listeningEvidenceRange(evidence: ListeningEvidence, duration: number) {
  const { startTime, endTime } = evidence;
  if (!Number.isFinite(duration) || !Number.isFinite(startTime) || !Number.isFinite(endTime) ||
    startTime < 0 || startTime >= duration || endTime <= startTime) return null;
  return { start: startTime, end: Math.min(endTime, duration) };
}
