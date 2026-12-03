import { canonicalizeNumberWords } from "../test-grader";
import { cambridge21Test4Dictation, correctCambridge21Test4DictationTiming } from "./dictation-targets";
import type { IeltsTest, ListeningCue, TestQuestion } from "../types";

export type ClozeSegment = { text: string } | { blank: number };
export type ClozeCue = Omit<ListeningCue, "text"> & { segments: ClozeSegment[] };
export interface ClozePart {
  id: string;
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

/** Return a complete 40-blank exercise or no exercise if the source cannot support it. */
export function buildListeningDictation(test: IeltsTest) {
  if (test.skill !== "listening" || test.sections.length !== 4 || test.questionCount !== 40) return null;
  const authored = test.slug === "cambridge-ielts-21-academic-listening-test-4" ? cambridge21Test4Dictation : undefined;
  const key: Record<number, string> = {};
  const parts: ClozePart[] = [];

  for (const section of test.sections) {
    if (!section.audioUrl || !section.transcript?.length || section.questions.length !== 10) return null;
    const cues = new Map(section.transcript.map(cue => [cue.id, cue]));
    const locations = new Map<string, BlankLocation[]>();

    for (const question of section.questions) {
      const chosen = authored?.[question.number];
      const evidenceIds = chosen ? [chosen[0]] : (question.evidence ?? []).map(e => e.transcriptId);
      const accepted = answerCandidates(question, section).filter(value => value.trim());
      if (!accepted.length) return null;
      const phrases = chosen ? [chosen[1]] : accepted;
      let found = false;
      for (const cueId of evidenceIds) {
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
      if (!found) return null;
    }

    const audioUrl = section.audioUrl;
    parts.push({
      id: section.id, title: section.title, audioUrl, audioDuration: section.audioDuration,
      fallbackAudioUrls: section.fallbackAudioUrls, questions: section.questions.map(q => q.number),
      cues: section.transcript.map(({ text, ...cue }) => {
        const segments: ClozeSegment[] = [];
        let cursor = 0;
        for (const item of [...locations.get(cue.id) ?? []].sort((a, b) => a.start - b.start)) {
          if (item.start > cursor) segments.push({ text: text.slice(cursor, item.start) });
          segments.push({ blank: item.number });
          cursor = item.end;
        }
        if (cursor < text.length) segments.push({ text: text.slice(cursor) });
        const timing = authored ? correctCambridge21Test4DictationTiming(audioUrl, cue) : undefined;
        return { ...cue, ...timing, segments };
      }),
    });
  }
  if (Array.from({ length: 40 }, (_, i) => i + 1).some(number => !key[number])) return null;
  return { parts, key };
}
