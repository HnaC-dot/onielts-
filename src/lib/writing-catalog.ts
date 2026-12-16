import "server-only";
import { cache } from "react";
import { getIeltsTestBySlug, getPublishedWritingExams } from "./db";
import { sortTestsByCollection } from "./test-ordering";
import { getTestSource } from "./test-sources";
import type { IeltsTest } from "./types";
import type { WritingTest } from "./writing.types";

export function toPublishedWritingTest(test: IeltsTest | null): WritingTest | null {
  if (!test?.is_published || test.skill !== "writing" || !test.writingExam) return null;
  return {
    slug: test.slug,
    title: test.title_en || test.title_vi,
    module: test.module,
    durationMinutes: test.duration_minutes,
    status: "published",
    source: test.writingExam.source,
    tasks: test.writingExam.tasks,
    createdAt: test.created_at,
  };
}

export async function getWritingTestCatalog(): Promise<WritingTest[]> {
  const records = await getPublishedWritingExams();
  return sortTestsByCollection(records.map((test) => ({ test, source: getTestSource(test) })))
    .flatMap(({ test }) => toPublishedWritingTest(test) ?? []);
}

export const getWritingTestBySlug = cache(async (slug: string): Promise<WritingTest | null> => {
  return toPublishedWritingTest(await getIeltsTestBySlug(slug, false));
});
