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

/** Dialogue stays in turns. One speaker reads as prose with breaks at long pauses or natural sentence boundaries. */
export function groupListeningReviewCues(cues: readonly ListeningCue[]) {
  const inline = new Set(cues.map(cue => cue.speaker.trim().toLowerCase())).size === 1;
  if (!inline) return cues.map(cue => ({ inline, cues: [cue] }));

  const blocks: { inline: boolean; cues: ListeningCue[] }[] = [];
  for (const cue of cues) {
    const block = blocks.at(-1);
    const previous = block?.cues.at(-1);
    if (!block || !previous || cue.startTime - previous.endTime > 8 ||
        (block.cues.length >= 5 && /[.!?]['"’”]?$/.test(previous.text.trim()))) {
      blocks.push({ inline, cues: [cue] });
    } else {
      block.cues.push(cue);
    }
  }
  return blocks;
}

export function listeningEvidenceQuestionNumbers(details: readonly { number: number; evidence?: ListeningEvidence[] }[]) {
  const map = new Map<string, number[]>();
  for (const detail of details) {
    for (const item of detail.evidence ?? []) {
      const numbers = map.get(item.transcriptId) ?? [];
      if (!numbers.includes(detail.number)) numbers.push(detail.number);
      map.set(item.transcriptId, numbers);
    }
  }
  return map;
}

export function findListeningAnswerCue(
  cues: readonly ListeningCue[],
  detail: { acceptedAnswers: readonly string[]; evidence?: ListeningEvidence[] },
): ListeningCue | undefined {
  const evidenceIds = new Set(detail.evidence?.map(item => item.transcriptId));
  const evidenceCues = cues.filter(cue => evidenceIds.has(cue.id));
  const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const answers = detail.acceptedAnswers.map(normalize).filter(answer => answer.length > 1);
  return evidenceCues.find(cue => {
    const text = ` ${normalize(cue.text)} `;
    return answers.some(answer => text.includes(` ${answer} `));
  }) ?? evidenceCues[0];
}
