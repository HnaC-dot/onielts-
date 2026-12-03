import { canonicalizeNumberWords } from "../test-grader";
import { listeningDictationTarget } from "./dictation-targets";
import type { IeltsTest, ListeningCue, TestQuestion } from "../types";

export type ClozeSegment = { text: string } | { blank: number };
export type ClozeCue = Omit<ListeningCue, "text"> & { segments: ClozeSegment[] };
export interface ClozePart {
  id: string;
  partNumber: number;
  title: string;
  audioUrl: string;
  audioDuration?: number;
  fallbackAudioUrls?: string[];
  cues: ClozeCue[];
  questions: number[];
}

interface BlankLocation {
  number: number;
  start: number;
  end: number;
}

export function normalizeDictationPhrase(value: string): string {
  const normalized = value.toLowerCase().normalize("NFKC")
    .replace(/[’‘]/g, "'").replace(/['’]/g, "")
    .replace(/[\p{P}\p{S}]+/gu, " ").replace(/\s+/g, " ").trim();
  return canonicalizeNumberWords(normalized);
}

function phraseMatch(text: string, phrase: string) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "iu").exec(text);
}

function answerCandidates(q: TestQuestion, testPart: IeltsTest["sections"][number]) {
  const group = testPart.groups?.find(g => g.questionIds.includes(q.id));
  // Multi-select stores a shared answer list per row. Use the original slot order.
  const keys = group?.type === "mcq_multi"
    ? q.correctAnswers.slice(group.questionIds.indexOf(q.id), group.questionIds.indexOf(q.id) + 1)
    : q.correctAnswers;
  const isChoice = Boolean(q.options?.length || group?.answerBank?.length);
  return keys.flatMap(answer => {
    if (!isChoice || !/^[a-z]$/i.test(answer)) return [answer];
    const id = answer.toUpperCase();
    const option = q.options?.find(item => item.startsWith(`${id}. `));
    const item = group?.answerBank?.find(option => option.id === id);
    return option ? [option.slice(3)] : item ? [item.text] : [];
  });
}

/** Build numbered blanks from cues that contain the actual spoken answer. */
export function buildListeningDictation(test: IeltsTest) {
  if (test.skill !== "listening") return null;
  const key: Record<number, string> = {};
  const parts: ClozePart[] = [];

  for (const [index, section] of test.sections.entries()) {
    if (!section.audioUrl) continue;
    const transcript = section.transcript ?? [];
    const cues = new Map(transcript.map(cue => [cue.id, cue]));
    const locations = new Map<string, BlankLocation[]>();

    for (const question of section.questions) {
      const chosen = listeningDictationTarget(test.slug, question.number);
      const accepted = answerCandidates(question, section).filter(value => value.trim());
      const candidates = [
        ...(chosen ? [{ cueId: chosen[0], phrases: [chosen[1]] }] : []),
        ...(question.evidence ?? []).map(e => ({ cueId: e.transcriptId, phrases: accepted })),
      ];
      let found = false;
      for (const { cueId, phrases } of candidates) {
        const cue = cues.get(cueId);
        if (!cue) continue;
        const existing = locations.get(cueId) ?? [];
        for (const phrase of phrases) {
          if (!phrase.trim()) continue;
          const match = phraseMatch(cue.text, phrase);
          if (!match) continue;
          const start = match.index;
          const end = start + match[0].length;
          if (existing.some(item => start < item.end && end > item.start)) continue;
          existing.push({ number: question.number, start, end });
          locations.set(cueId, existing);
          key[question.number] = match[0];
          found = true;
          break;
        }
        if (found) break;
      }
    }

    parts.push({
      id: section.id, partNumber: index + 1, title: section.title, audioUrl: section.audioUrl, audioDuration: section.audioDuration,
      fallbackAudioUrls: section.fallbackAudioUrls, questions: section.questions.filter(q => key[q.number]).map(q => q.number),
      cues: transcript.map(({ text, ...cue }) => {
        const segments: ClozeSegment[] = [];
        let cursor = 0;
        for (const item of [...locations.get(cue.id) ?? []].sort((a, b) => a.start - b.start)) {
          if (item.start > cursor) segments.push({ text: text.slice(cursor, item.start) });
          segments.push({ blank: item.number });
          cursor = item.end;
        }
        if (cursor < text.length) segments.push({ text: text.slice(cursor) });
        return { ...cue, segments };
      }),
    });
  }
  return { parts, key };
}
