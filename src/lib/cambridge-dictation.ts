/**
 * Pure, client- & server-safe utilities for Cambridge IELTS 10–21
 * full sentence-by-sentence dictation (free for all learners).
 *
 * Single source of truth: derives directly from published Listening tests
 * in `ielts_tests` (Cambridge books 10 through 21) without duplicating rows.
 */

import { normalizeDictationPhrase } from "./listening/dictation";
import { isListeningInstructionCue } from "./listening/playback";
import { parseCambridgeOrderKey } from "./test-ordering";
import type { IeltsTest, ListeningCue, TestSection } from "./types";
import {
  applyNextHintWord,
  evaluateDictationInput,
  normalizeDictationWord,
  type DictationCue,
  type DictationEvalResult,
  type DictationWordToken,
} from "./youtube-dictation";

export const CAMBRIDGE_DICTATION_MIN_BOOK = 10;
export const CAMBRIDGE_DICTATION_MAX_BOOK = 21;
export const CAMBRIDGE_LONG_CUE_WORD_THRESHOLD = 30;

export const CAMBRIDGE_TEST_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{2,159}$/;

export interface CambridgeDictationMeta {
  book: number;
  testNumber: number;
  slug: string;
  bookLabel: string;
  testLabel: string;
}

export interface CambridgeDictationCue extends DictationCue {
  /** Original cue ID from `TestSection.transcript`. */
  id: string;
  /** Clean display badge for the speaker (stripped from dictation target). */
  speaker?: string;
  /** Word count of the dictation target text. */
  wordCount: number;
  /** True when cue exceeds 30 words (common in Part 4 monologues). */
  isLong: boolean;
}

export interface CambridgeDictationPart {
  partNumber: number;
  sectionId: string;
  title: string;
  audioUrl: string;
  fallbackAudioUrls: string[];
  audioDuration?: number;
  audioContentStart?: number;
  cues: CambridgeDictationCue[];
  knownAudioIssueVi?: string;
  knownAudioIssueEn?: string;
}

export interface CambridgeDictationProgressData {
  testSlug: string;
  partNumber: number;
  currentIndex: number;
  completedIndices: number[];
  notes: Record<string, string>;
  updatedAt: string;
  revision?: number;
}

export interface CambridgeProgressSummaryItem {
  testSlug: string;
  partNumber: number;
  completedCount: number;
  currentIndex: number;
  updatedAt: string;
}

const KNOWN_AUDIO_ISSUES: Record<string, { vi: string; en: string }> = {
  "cambridge-ielts-19-academic-listening-test-1::p1": {
    vi: "Lưu ý: File audio gốc Part 1 của đề này đang có đoạn im lặng ở phần mở đầu (~01:04–01:58); nội dung hội thoại chính phía sau vẫn nghe bình thường.",
    en: "Note: The source audio for Part 1 has a silent gap near the opening (~01:04–01:58); the dialogue cues afterward play normally.",
  },
};

const GENERIC_SPEAKERS = new Set(["SPEAKER", "UNKNOWN", "NARRATOR", "AUDIO"]);

const SPEAKER_PREFIX_RE =
  /^\s*\*{0,2}([A-Z][A-Z0-9 .\-/]{0,24})(?::\*{0,2}|\*{0,2}:)\s+(.+)$/;

const TITLE_CASE_SPEAKER_RE =
  /^\s*\*{0,2}((?:(?:Dr|Mr|Mrs|Ms|Prof)\.\s+)?[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s*:\*{0,2}\s+(.+)$/;

function formatSpeakerLabel(raw: string): string {
  const cleaned = raw.replace(/\*/g, "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  if (GENERIC_SPEAKERS.has(cleaned.toUpperCase())) return "";
  // Preserve short acronyms/labels or Title Case ALL-CAPS labels like "DIRECTOR" -> "Director"
  if (cleaned === cleaned.toUpperCase() && cleaned.length > 2) {
    return cleaned
      .toLowerCase()
      .replace(/(^|[\s.-])([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
  }
  return cleaned;
}

/**
 * Strips leading speaker prefixes (e.g. "DIRECTOR: Good morning...") from transcript cues
 * so learners only dictate the spoken words while seeing the speaker name as a badge.
 */
export function stripSpeakerPrefix(
  rawText: string,
  rawSpeaker?: string | null
): { text: string; speaker?: string } {
  let text = rawText.replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
  let detectedSpeaker = "";

  const upperMatch = text.match(SPEAKER_PREFIX_RE);
  if (upperMatch && upperMatch[2].trim().length > 0) {
    detectedSpeaker = formatSpeakerLabel(upperMatch[1]);
    text = upperMatch[2].trim();
  } else {
    const titleMatch = text.match(TITLE_CASE_SPEAKER_RE);
    if (
      titleMatch &&
      titleMatch[2].trim().length > 0 &&
      !/^(?:Part|Section|Question|Example|Note|Tip)$/i.test(titleMatch[1].trim())
    ) {
      detectedSpeaker = formatSpeakerLabel(titleMatch[1]);
      text = titleMatch[2].trim();
    }
  }

  const fallbackSpeaker = rawSpeaker ? formatSpeakerLabel(rawSpeaker) : "";
  const speaker = detectedSpeaker || fallbackSpeaker || undefined;

  // Clean stray markdown emphasis wrappers that sometimes appear in transcripts
  text = text.replace(/^\*{1,2}(.+)\*{1,2}$/, "$1").replace(/\s+/g, " ").trim();

  return { text, speaker };
}

/**
 * Returns Cambridge 10–21 dictation metadata for a Listening test,
 * or `null` if the test is outside Cambridge IELTS 10–21 (e.g. Official Guide, Trainer, Vol 1–10).
 */
export function parseCambridgeDictationMeta(
  test: Pick<IeltsTest, "slug" | "skill" | "title_vi" | "title_en" | "is_published">
): CambridgeDictationMeta | null {
  if (test.skill !== "listening" || !test.is_published) return null;

  const lowerSlug = (test.slug || "").toLowerCase();
  const lowerTitle = `${test.title_en ?? ""} ${test.title_vi ?? ""}`.toLowerCase();
  if (
    lowerSlug.includes("official-cambridge-guide") ||
    lowerSlug.includes("official-guide") ||
    lowerTitle.includes("official cambridge guide") ||
    lowerTitle.includes("official guide")
  ) {
    return null;
  }

  const key = parseCambridgeOrderKey(test);
  if (!key) return null;
  if (
    key.book < CAMBRIDGE_DICTATION_MIN_BOOK ||
    key.book > CAMBRIDGE_DICTATION_MAX_BOOK
  ) {
    return null;
  }

  const testNumber = Number.isFinite(key.test) ? key.test : 1;
  return {
    book: key.book,
    testNumber,
    slug: test.slug,
    bookLabel: `Cambridge ${key.book}`,
    testLabel: `Test ${testNumber}`,
  };
}

export function isCambridgeDictationTest(
  test: Pick<IeltsTest, "slug" | "skill" | "title_vi" | "title_en" | "is_published">
): boolean {
  return parseCambridgeDictationMeta(test) !== null;
}

/**
 * Filters published Listening tests to Cambridge IELTS 10–21 and sorts them:
 * Book DESC (21 → 10), then Test ASC (1 → 4), then slug.
 */
export function filterAndSortCambridgeDictationTests<
  T extends Pick<IeltsTest, "slug" | "skill" | "title_vi" | "title_en" | "is_published">
>(tests: readonly T[]): Array<{ test: T; meta: CambridgeDictationMeta }> {
  const matched: Array<{ test: T; meta: CambridgeDictationMeta }> = [];
  for (const test of tests) {
    const meta = parseCambridgeDictationMeta(test);
    if (meta) matched.push({ test, meta });
  }
  matched.sort((a, b) => {
    if (a.meta.book !== b.meta.book) return b.meta.book - a.meta.book;
    if (a.meta.testNumber !== b.meta.testNumber) {
      return a.meta.testNumber - b.meta.testNumber;
    }
    return a.test.slug.localeCompare(b.test.slug, "en", { numeric: true });
  });
  return matched;
}

function buildCuesForSection(section: TestSection): CambridgeDictationCue[] {
  const rawCues: ListeningCue[] = Array.isArray(section.transcript)
    ? section.transcript
    : [];
  const cues: CambridgeDictationCue[] = [];

  for (const raw of rawCues) {
    if (!raw || typeof raw.text !== "string") continue;
    const start = Number(raw.startTime);
    const end = Number(raw.endTime);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      continue;
    }
    if (isListeningInstructionCue(raw.text)) continue;

    const { text, speaker } = stripSpeakerPrefix(raw.text, raw.speaker);
    if (!text) continue;
    if (isListeningInstructionCue(text)) continue;

    const words = text.split(/\s+/).filter((w) => Boolean(normalizeDictationWord(w)));
    if (words.length === 0) continue;

    cues.push({
      index: cues.length,
      id: raw.id || `cue-${cues.length}`,
      start: Math.round(start * 100) / 100,
      end: Math.round(end * 100) / 100,
      duration: Math.round(Math.max(0.2, end - start) * 100) / 100,
      text,
      speaker,
      wordCount: words.length,
      isLong: words.length > CAMBRIDGE_LONG_CUE_WORD_THRESHOLD,
    });
  }

  return cues;
}

/**
 * Extracts all playable Parts (1–4) with cleaned sentence cues from a Cambridge Listening test.
 */
export function buildCambridgeDictationParts(test: IeltsTest): CambridgeDictationPart[] {
  const sections = Array.isArray(test.sections) ? test.sections : [];
  const parts: CambridgeDictationPart[] = [];

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    const audioUrl = (section.audioUrl || "").trim();
    if (!audioUrl) continue;

    const cues = buildCuesForSection(section);
    if (cues.length === 0) continue;

    const rawPartNum = (section as { partNumber?: unknown }).partNumber;
    const partNumber =
      typeof rawPartNum === "number" &&
      rawPartNum >= 1 &&
      rawPartNum <= 4
        ? rawPartNum
        : i + 1;

    const fallbackAudioUrls = Array.isArray(section.fallbackAudioUrls)
      ? section.fallbackAudioUrls.filter((u): u is string => typeof u === "string" && u.trim().length > 0)
      : [];

    const issue = KNOWN_AUDIO_ISSUES[`${test.slug}::p${partNumber}`];

    parts.push({
      partNumber,
      sectionId: section.id || `part-${partNumber}`,
      title: (section.title || `Part ${partNumber}`).trim(),
      audioUrl,
      fallbackAudioUrls,
      audioDuration: section.audioDuration,
      audioContentStart: section.audioContentStart,
      cues,
      knownAudioIssueVi: issue?.vi,
      knownAudioIssueEn: issue?.en,
    });
  }

  return parts.sort((a, b) => a.partNumber - b.partNumber);
}

function areWordsEquivalent(expectedWord: string, typedWord: string): boolean {
  const expBasic = normalizeDictationWord(expectedWord);
  const typedBasic = normalizeDictationWord(typedWord);
  if (!expBasic) return true;
  if (expBasic === typedBasic) return true;
  const expNorm = normalizeDictationPhrase(expectedWord);
  const typedNorm = normalizeDictationPhrase(typedWord);
  return Boolean(expNorm) && expNorm === typedNorm;
}

/**
 * IELTS-forgiving full-sentence dictation evaluator:
 * 1. Accepts full-sentence equivalence via `normalizeDictationPhrase`
 *    (UK/US spelling like colour/color, contractions like don't/do not,
 *    numbers, dates, times, currencies, percentages).
 * 2. Otherwise falls back to word-by-word diff with UK/US & number word equivalence
 *    so learners see exact per-word feedback without false-negative penalties.
 */
export function evaluateCambridgeDictationInput(
  expectedSentence: string,
  userInput: string
): DictationEvalResult {
  const expectedWords = expectedSentence.trim().split(/\s+/).filter(Boolean);
  const countableExpected = expectedWords.filter((w) => Boolean(normalizeDictationWord(w)));
  const totalExpected = Math.max(1, countableExpected.length);

  const trimmedInput = userInput.trim();
  if (!trimmedInput) {
    return evaluateDictationInput(expectedSentence, userInput);
  }

  // Whole-sentence IELTS equivalence check (handles contractions, dates, currencies, UK/US, numbers)
  const expectedPhraseNorm = normalizeDictationPhrase(expectedSentence);
  const userPhraseNorm = normalizeDictationPhrase(trimmedInput);
  if (expectedPhraseNorm && expectedPhraseNorm === userPhraseNorm) {
    return {
      isExactMatch: true,
      accuracyPercent: 100,
      correctCount: totalExpected,
      totalExpected,
      tokens: countableExpected.map((word) => ({ word, status: "correct" })),
    };
  }

  const typedWords = trimmedInput.split(/\s+/).filter(Boolean);
  const tokens: DictationWordToken[] = [];
  let correctCount = 0;
  let j = 0;

  for (let i = 0; i < expectedWords.length; i++) {
    const exp = expectedWords[i];
    if (!normalizeDictationWord(exp)) continue;
    const typed = typedWords[j];

    if (typed && areWordsEquivalent(exp, typed)) {
      tokens.push({ word: exp, status: "correct" });
      correctCount += 1;
      j += 1;
    } else if (typed && typedWords[j + 1] && areWordsEquivalent(exp, typedWords[j + 1])) {
      tokens.push({ word: typed, status: "wrong" });
      tokens.push({ word: exp, status: "correct" });
      correctCount += 1;
      j += 2;
    } else if (typed && expectedWords[i + 1] && areWordsEquivalent(expectedWords[i + 1], typed)) {
      tokens.push({ word: exp, status: "missing" });
    } else if (typed) {
      tokens.push({ word: typed, status: "wrong", expected: exp });
      j += 1;
    } else {
      tokens.push({ word: exp, status: "missing" });
    }
  }

  while (j < typedWords.length) {
    tokens.push({ word: typedWords[j], status: "wrong" });
    j += 1;
  }

  const hasWrong = tokens.some((t) => t.status === "wrong" || t.status === "missing");
  const isExactMatch = !hasWrong && correctCount === totalExpected;
  const accuracyPercent = Math.round((correctCount / totalExpected) * 100);

  return {
    isExactMatch,
    accuracyPercent,
    correctCount,
    totalExpected,
    tokens,
  };
}

/**
 * IELTS-aware next-word hint helper: skips words already matched via UK/US spelling
 * or number equivalence, then reveals the next expected word.
 */
export function applyCambridgeHintWord(
  expectedSentence: string,
  userInput: string
): { nextInput: string; revealedWord: string | null } {
  const expectedWords = expectedSentence.trim().split(/\s+/).filter(Boolean);
  const typedWords = userInput.trim().split(/\s+/).filter(Boolean);

  let matchedCount = 0;
  while (
    matchedCount < expectedWords.length &&
    matchedCount < typedWords.length &&
    areWordsEquivalent(expectedWords[matchedCount], typedWords[matchedCount])
  ) {
    matchedCount += 1;
  }

  if (matchedCount >= expectedWords.length) {
    return applyNextHintWord(expectedSentence, userInput);
  }

  const nextWord = expectedWords[matchedCount];
  const prefix = expectedWords.slice(0, matchedCount);
  return {
    nextInput: [...prefix, nextWord].join(" "),
    revealedWord: nextWord,
  };
}

// =============================================================================
// LOCAL STORAGE PROGRESS HELPERS (Owner-scoped for guest / authenticated safety)
// =============================================================================

export function buildCambridgeLocalStorageKey(
  testSlug: string,
  partNumber: number,
  ownerId?: string | null
): string {
  const cleanOwner = ownerId?.trim();
  const baseKey = `on-ielts:cam-dictation:${testSlug}:p${partNumber}`;
  return cleanOwner ? `${baseKey}::owner:${cleanOwner}` : baseKey;
}

export function readLocalCambridgeProgress(
  testSlug: string,
  partNumber: number,
  ownerId?: string | null
): CambridgeDictationProgressData | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(
      buildCambridgeLocalStorageKey(testSlug, partNumber, ownerId)
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CambridgeDictationProgressData>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      testSlug,
      partNumber,
      currentIndex:
        typeof parsed.currentIndex === "number" && Number.isFinite(parsed.currentIndex)
          ? Math.max(0, Math.floor(parsed.currentIndex))
          : 0,
      completedIndices: Array.isArray(parsed.completedIndices)
        ? parsed.completedIndices.filter(
            (n): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0
          )
        : [],
      notes:
        parsed.notes && typeof parsed.notes === "object"
          ? (parsed.notes as Record<string, string>)
          : {},
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
      revision: typeof parsed.revision === "number" ? parsed.revision : undefined,
    };
  } catch {
    return null;
  }
}

export function writeLocalCambridgeProgress(
  progress: CambridgeDictationProgressData,
  ownerId?: string | null
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      buildCambridgeLocalStorageKey(progress.testSlug, progress.partNumber, ownerId),
      JSON.stringify(progress)
    );
  } catch {
    // ignore storage quota errors
  }
}

export function parseCambridgePartParam(raw?: string | string[] | null): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const num = Number(value);
  if (Number.isInteger(num) && num >= 1 && num <= 4) return num;
  return 1;
}
