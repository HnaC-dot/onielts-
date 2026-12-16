import "server-only";
import { cache } from "react";
import { getIeltsTestBySlug, getPublishedSpeakingExams } from "./db";
import { sortTestsByCollection } from "./test-ordering";
import { getTestSource } from "./test-sources";
import type { SpeakingTest } from "./speaking.types";
import type { IeltsTest } from "./types";

export function toSpeakingTest(test: IeltsTest): SpeakingTest | null {
  if (test.skill !== "speaking" || !test.speakingExam) return null;
  return {
    slug: test.slug,
    title: test.title_en || test.title_vi,
    status: test.is_published ? "published" : "draft",
    source: test.speakingExam.source,
    parts: test.speakingExam.parts,
    createdAt: test.created_at,
  };
}

export async function getSpeakingTestCatalog(): Promise<SpeakingTest[]> {
  const records = await getPublishedSpeakingExams();
  return sortTestsByCollection(records.map((test) => ({ test, source: getTestSource(test) })))
    .flatMap(({ test }) => toSpeakingTest(test) ?? []);
}

export const getSpeakingTestBySlug = cache(async (slug: string): Promise<SpeakingTest | null> => {
  const row = await getIeltsTestBySlug(slug, false);
  return row?.is_published ? toSpeakingTest(row) : null;
});
