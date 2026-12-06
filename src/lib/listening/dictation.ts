import { canonicalizeNumberWords } from "../test-grader";
import { listeningDictationTarget } from "./dictation-targets";
import { isListeningInstructionCue, listeningSectionContentStart } from "./playback";
import type { IeltsTest, ListeningCue, ListeningDictationTarget, TestQuestion } from "../types";

export type ClozeSegment = { text: string } | { blank: number };
export type ClozeCue = Omit<ListeningCue, "text"> & { segments: ClozeSegment[] };
export type DictationPlayback = NonNullable<ListeningDictationTarget["playback"]>;
export interface ClozePart {
  id: string;
  partNumber: number;
  title: string;
  audioUrl: string;
  audioDuration?: number;
  audioContentStart?: number;
  fallbackAudioUrls?: string[];
  cues: ClozeCue[];
  questions: number[];
  blankPlayback?: Record<number, DictationPlayback>;
}

interface BlankLocation {
  number: number;
  start: number;
  end: number;
}

const UNIT_TOKEN = /^(?:cm|mm|km|kg|mg|ml|am|pm|st|nd|rd|th|yr|yrs|hr|hrs|min|mins|gb|mb|kb|hz|oz|lb|lbs)$/i;

export function normalizeDictationPhrase(value: string): string {
  const preNormalized = value.normalize("NFKC").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\b([ap])\.m\.?/gi, "$1m")
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, "")
    .replace(/[’‘]/g, "'").replace(/['’]/g, "")
    .replace(/[\p{P}\p{S}]+/gu, " ").replace(/\s+/g, " ").trim();
  const normalized = canonicalizeNumberWords(preNormalized);
  const tokens = normalized.split(" ").filter(Boolean);
  // Collapse phone numbers / multi-group digit sequences (>= 7 digits, e.g. "07788 136711").
  if (tokens.length >= 2 && tokens.every(t => /^\d+$/.test(t))) {
    const compact = tokens.join("");
    if (compact.length >= 7) return compact;
  }
  // Collapse spelled-out alphanumeric codes/postcodes (e.g. "G-T-8, 2-L-C", "GT8 2LC", "9 9 4 5 7 8 E D")
  if (tokens.length >= 2 && tokens.every(t => /^[a-z0-9]{1,4}$/.test(t))) {
    const compact = tokens.join("");
    const hasDigitAndLetter = /\d/.test(compact) && /[a-z]/.test(compact);
    const nonUnitAlpha = tokens.filter(t => /[a-z]/.test(t) && !UNIT_TOKEN.test(t));
    if (hasDigitAndLetter && compact.length >= 4 && compact.length <= 12 && (tokens.length >= 3 || nonUnitAlpha.length >= 2 || tokens.some(t => /[a-z]\d|\d[a-z]/.test(t)))) {
      return compact;
    }
  }
  return normalized;
}

export function phraseMatch(text: string, phrase: string): { index: number; length: number } | undefined {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const exact = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "iu").exec(text);
  if (exact) return { index: exact.index, length: exact[0].length };
  if (/%/.test(phrase)) return undefined;
  const wanted = normalizeDictationPhrase(phrase);
  if (!wanted) return undefined;
  // Keep the original offsets so the transcript keeps its spelling and punctuation.
  const tokens = [...text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)];
  const maxTokens = wanted.split(" ").length + 4;
  for (let i = 0; i < tokens.length; i++) {
    const start = tokens[i].index;
    for (let j = i; j < Math.min(tokens.length, i + maxTokens); j++) {
      const end = tokens[j].index + tokens[j][0].length;
      if (normalizeDictationPhrase(text.slice(start, end)) === wanted) {
        return { index: start, length: end - start };
      }
    }
  }
  // Match spelled-out postcodes or reference codes (e.g. "G-T-8, 2-L-C" for "GT8 2LC").
  const compactWanted = wanted.replace(/\s+/g, "");
  if (/^(?=.*\d)(?=.*[a-z])[a-z0-9]{4,12}$/i.test(compactWanted)) {
    for (let i = 0; i < tokens.length; i++) {
      const start = tokens[i].index;
      let joined = "";
      for (let j = i; j < Math.min(tokens.length, i + compactWanted.length + 2); j++) {
        if (tokens[j][0].length > 4) break;
        joined += tokens[j][0].toLowerCase();
        if (joined === compactWanted) {
          const end = tokens[j].index + tokens[j][0].length;
          return { index: start, length: end - start };
        }
        if (joined.length >= compactWanted.length) break;
      }
    }
  }
  return undefined;
}

function quotedClues(question: TestQuestion, section: IeltsTest["sections"][number]): string[] {
  const group = section.groups?.find(g => g.questionIds.includes(question.id));
  if (group?.type === "mcq_multi" || !(question.options?.length || group?.answerBank?.length)) return [];
  const quote = question.explanation_vi?.match(/^Đáp án đúng: [^\n]+? Trích dẫn: "([^"\n]+)"$/)?.[1].trim();
  if (!quote || /(?:\.\.\.|…|\?)/.test(quote)) return [];
  const count = (text: string) => (text.match(/[\p{L}\p{N}]+/gu) ?? []).length;
  const size = count(quote);
  if (size < 4 || size > 32) return [];
  if (size <= 12) return [quote];
  const clauses = quote.split(/(?<!\d)[.!;](?=\s)|,(?=\s|$)/).map(clause => clause.trim())
    .filter(clause => count(clause) >= 4 && count(clause) <= 12);
  return [...new Set(clauses)];
}

function answerCandidates(q: TestQuestion, testPart: IeltsTest["sections"][number]) {
  const group = testPart.groups?.find(g => g.questionIds.includes(q.id));
  // Multi-select stores a shared answer list per row. Use the original slot order.
  const keys = group?.type === "mcq_multi" && group.questionIds.length > 1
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
    const blankPlayback: Record<number, DictationPlayback> = {};

    function reserve(number: number, cue: ListeningCue, phrase: string): boolean {
      const match = phraseMatch(cue.text, phrase);
      if (!match) return false;
      const start = match.index;
      const end = start + match.length;
      const existing = locations.get(cue.id) ?? [];
      if (existing.some(item => start < item.end && end > item.start)) return false;
      existing.push({ number, start, end });
      locations.set(cue.id, existing);
      key[number] = cue.text.slice(start, end);
      return true;
    }

    // Reserve imported question-level dictation targets and legacy manual targets first.
    for (const question of section.questions) {
      const imported = question.dictation?.find(item => (item.questionNumber ?? question.number) === question.number);
      if (imported) {
        const cue = cues.get(imported.transcriptId);
        if (cue && reserve(question.number, cue, imported.phrase)) {
          if (imported.playback) blankPlayback[question.number] = imported.playback;
          continue;
        }
      }
      const chosen = listeningDictationTarget(test.slug, question.number);
      if (!chosen) continue;
      const cue = cues.get(chosen[0]);
      if (cue) reserve(question.number, cue, chosen[1]);
    }
    for (const question of section.questions) {
      if (key[question.number]) continue;
      const accepted = answerCandidates(question, section).filter(value => value.trim());
      for (const evidence of question.evidence ?? []) {
        const cue = cues.get(evidence.transcriptId);
        if (cue && accepted.some(phrase => reserve(question.number, cue, phrase))) break;
      }
    }
    for (const question of section.questions) {
      if (key[question.number]) continue;
      const ids = [...new Set((question.evidence ?? []).map(evidence => evidence.transcriptId))];
      const matches = quotedClues(question, section).flatMap(phrase => ids.flatMap(id => {
        const cue = cues.get(id);
        return cue && !isListeningInstructionCue(cue.text) && phraseMatch(cue.text, phrase) ? [{ cue, phrase }] : [];
      }));
      if (matches.length === 1) reserve(question.number, matches[0].cue, matches[0].phrase);
    }

    parts.push({
      id: section.id, partNumber: index + 1, title: section.title, audioUrl: section.audioUrl, audioDuration: section.audioDuration,
      audioContentStart: listeningSectionContentStart(section),
      ...(Object.keys(blankPlayback).length ? { blankPlayback } : {}),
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
