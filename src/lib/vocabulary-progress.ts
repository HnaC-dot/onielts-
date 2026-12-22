import { z } from "zod";
import { catalog } from "@/app/vocabulary/catalog";

export interface VocabularyQuizRecord {
  title: string;
  score: number;
  n: number;
}

export interface VocabularyProgressSnapshot {
  saved: number[];
  sets: string[];
  known: number[];
  quiz: VocabularyQuizRecord[];
  days: string[];
  recent: number;
}

export const EMPTY_VOCABULARY_PROGRESS: VocabularyProgressSnapshot = {
  saved: [],
  sets: [],
  known: [],
  quiz: [],
  days: [],
  recent: 0,
};

export const vocabularyProgressSchema = z.object({
  saved: z.array(z.number().int().positive()).max(1000).default([]),
  sets: z.array(z.string().trim().min(1).max(40)).max(100).default([]),
  known: z.array(z.number().int().positive()).max(1000).default([]),
  quiz: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160),
        score: z.number().int().min(0).max(100),
        n: z.number().int().min(1).max(100),
      })
    )
    .max(20)
    .default([]),
  days: z
    .array(z.string().regex(/^\d{4}-\d{1,2}-\d{1,2}$/))
    .max(400)
    .default([]),
  recent: z.number().int().min(0).max(catalog.length).default(0),
});

export function sanitizeVocabularyProgress(
  raw: unknown
): VocabularyProgressSnapshot {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return EMPTY_VOCABULARY_PROGRESS;
  }
  const obj = raw as Record<string, unknown>;
  const numArr = (v: unknown) =>
    Array.isArray(v)
      ? [
          ...new Set(
            v.filter(
              (item): item is number =>
                typeof item === "number" && Number.isInteger(item) && item > 0
            )
          ),
        ].slice(0, 1000)
      : [];
  const strArr = (v: unknown, maxLen: number) =>
    Array.isArray(v)
      ? [
          ...new Set(
            v.filter(
              (item): item is string =>
                typeof item === "string" && item.trim().length > 0
            )
          ),
        ].slice(0, maxLen)
      : [];
  const dayArr = (v: unknown) =>
    Array.isArray(v)
      ? [
          ...new Set(
            v.filter(
              (item): item is string =>
                typeof item === "string" && /^\d{4}-\d{1,2}-\d{1,2}$/.test(item)
            )
          ),
        ].slice(-400)
      : [];
  const quizArr = Array.isArray(obj.quiz)
    ? obj.quiz
        .filter(
          (item): item is VocabularyQuizRecord =>
            Boolean(item) &&
            typeof item === "object" &&
            typeof (item as VocabularyQuizRecord).title === "string" &&
            typeof (item as VocabularyQuizRecord).score === "number" &&
            typeof (item as VocabularyQuizRecord).n === "number"
        )
        .slice(0, 10)
    : [];
  const recent =
    typeof obj.recent === "number" &&
    Number.isInteger(obj.recent) &&
    obj.recent >= 0 &&
    obj.recent <= catalog.length
      ? obj.recent
      : 0;

  return {
    saved: numArr(obj.saved),
    sets: strArr(obj.sets, 100),
    known: numArr(obj.known),
    quiz: quizArr,
    days: dayArr(obj.days),
    recent,
  };
}

/**
 * Non-destructive union used on initial hydration when combining cloud progress
 * with any local browser progress recorded before sign-in or while offline.
 */
export function mergeVocabularyProgress(
  cloud: VocabularyProgressSnapshot | null | undefined,
  local: VocabularyProgressSnapshot | null | undefined
): VocabularyProgressSnapshot {
  const c = sanitizeVocabularyProgress(cloud);
  const l = sanitizeVocabularyProgress(local);

  const quizSeen = new Set<string>();
  const quiz: VocabularyQuizRecord[] = [];
  for (const item of [...l.quiz, ...c.quiz]) {
    const key = `${item.title}|${item.score}|${item.n}`;
    if (quizSeen.has(key)) continue;
    quizSeen.add(key);
    quiz.push(item);
    if (quiz.length >= 10) break;
  }

  return {
    saved: [...new Set([...c.saved, ...l.saved])].slice(0, 1000),
    sets: [...new Set([...c.sets, ...l.sets])].slice(0, 100),
    known: [...new Set([...c.known, ...l.known])].slice(0, 1000),
    quiz,
    days: [...new Set([...c.days, ...l.days])].slice(-400),
    recent: l.recent || c.recent || 0,
  };
}
