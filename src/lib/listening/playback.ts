import type { ListeningCue, ListeningEvidence, TestSection } from "../types";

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

/** Locate the opening cue for each group using the preceding group's last evidence. */
export function listeningGroupStarts(
  section: Pick<TestSection, "transcript" | "questions">,
  groups: readonly { id: string; questionIds: string[] }[],
): Record<string, number> {
  const cues = section.transcript ?? [];
  if (!cues.length) return {};

  const evidenceByQuestion = new Map(section.questions.map(q => [q.id, q.evidence ?? []]));
  const cueIndexById = new Map(cues.map((cue, index) => [cue.id, index]));
  let previousLastCue: number | undefined;

  return Object.fromEntries(groups.map((group, index) => {
    const evidenceIndexes = group.questionIds.flatMap(id =>
      (evidenceByQuestion.get(id) ?? []).flatMap(evidence => {
        const cueIndex = cueIndexById.get(evidence.transcriptId);
        return cueIndex === undefined ? [] : [cueIndex];
      }),
    );
    const firstEvidence = evidenceIndexes.length ? Math.min(...evidenceIndexes) : undefined;
    let start = 0;
    if (index > 0 && firstEvidence !== undefined) {
      start = previousLastCue !== undefined && previousLastCue < firstEvidence
        ? previousLastCue + 1
        : Math.max(0, firstEvidence - 1);
    }
    previousLastCue = evidenceIndexes.length ? Math.max(...evidenceIndexes) : undefined;
    return [group.id, cues[start].startTime];
  }));
}
