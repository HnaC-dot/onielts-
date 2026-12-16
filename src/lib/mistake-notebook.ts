import type { QuestionType } from "./types";

export const MISTAKE_MASTERY_THRESHOLD = 2;

export interface MistakeNotebookItem {
  key: string; // `${testId}:${questionId}`
  testId: string;
  testSlug: string;
  testTitleVi: string;
  testTitleEn: string;
  skill: "reading" | "listening";
  sectionTitle: string;
  sectionInstruction?: string;
  passageSnippet?: string;
  audioUrl?: string;
  questionId: string;
  questionNumber: number;
  questionType: QuestionType | string;
  prompt: string;
  options: string[];
  lastUserAnswer: string;
  wrongCount: number;
  consecutiveCorrect: number;
  isMastered: boolean;
  masteredAt: string | null;
  lastWrongAt: string;
  acceptedAnswers: string[];
  explanationVi: string;
  explanationEn: string;
  sectionRef?: string;
}

export interface MistakeNotebookPayload {
  items: MistakeNotebookItem[];
  activeCount: number;
  masteredCount: number;
  totalCount: number;
  typeBreakdown: Array<{
    type: string;
    activeCount: number;
    masteredCount: number;
  }>;
}

export interface NextMistakeMasteryResult {
  consecutiveCorrect: number;
  wrongCount: number;
  isMastered: boolean;
  masteredAt: string | null;
}

/**
 * Pure mastery state transition for Mistake Notebook drill:
 * - Answering correctly increments `consecutiveCorrect`; reaching 2 marks the item mastered.
 * - Answering incorrectly resets `consecutiveCorrect` to 0 and increments `wrongCount`.
 */
export function computeNextMistakeMastery(
  current: { consecutiveCorrect: number; wrongCount: number },
  isCorrect: boolean,
  nowIso: string
): NextMistakeMasteryResult {
  const safeConsecutive = Math.max(0, Math.floor(current.consecutiveCorrect));
  const safeWrong = Math.max(1, Math.floor(current.wrongCount));

  if (isCorrect) {
    const nextConsecutive = safeConsecutive + 1;
    const isMastered = nextConsecutive >= MISTAKE_MASTERY_THRESHOLD;
    return {
      consecutiveCorrect: nextConsecutive,
      wrongCount: safeWrong,
      isMastered,
      masteredAt: isMastered ? nowIso : null,
    };
  }

  return {
    consecutiveCorrect: 0,
    wrongCount: safeWrong + 1,
    isMastered: false,
    masteredAt: null,
  };
}

/**
 * Extracts a compact readable context snippet from a Reading passage, preferring the
 * paragraph referenced by `sectionRef` (e.g. "Paragraph B" / "Đoạn C") when available.
 */
export function extractPassageContextSnippet(
  passage: string | undefined,
  sectionRef?: string,
  maxChars = 700
): string | undefined {
  const clean = (passage ?? "").trim();
  if (!clean) return undefined;

  const paragraphs = clean
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length === 0) return undefined;

  if (sectionRef) {
    const letterMatch = sectionRef.match(/\b(?:paragraph|section|đoạn)\s+([A-Z])\b/i);
    if (letterMatch?.[1]) {
      const letter = letterMatch[1].toUpperCase();
      const targetPara = paragraphs.find((p) =>
        new RegExp(`^(?:\\*{0,2})?(?:Paragraph\\s+)?${letter}[.:)\\s—–-]`, "i").test(p)
      );
      if (targetPara) {
        return targetPara.length > maxChars
          ? `${targetPara.slice(0, maxChars).trim()}…`
          : targetPara;
      }
    }
  }

  const combined = paragraphs.slice(0, 2).join("\n\n");
  return combined.length > maxChars
    ? `${combined.slice(0, maxChars).trim()}…`
    : combined;
}

/**
 * Resolves interactive choice options for objective drill questions.
 */
export function resolveDrillOptions(
  questionType: string,
  rawOptions?: string[]
): string[] {
  if (Array.isArray(rawOptions) && rawOptions.length > 0) {
    return rawOptions.map((o) => String(o).trim()).filter(Boolean);
  }
  const normalized = questionType.trim().toLowerCase();
  if (normalized === "tfng") return ["TRUE", "FALSE", "NOT GIVEN"];
  if (normalized === "ynng") return ["YES", "NO", "NOT GIVEN"];
  return [];
}
