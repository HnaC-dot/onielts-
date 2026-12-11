import "server-only";
import { cache } from "react";
import { getSpeakingTestCatalog } from "./speaking-catalog";
import { getWritingTestCatalog } from "./writing-catalog";
import { createSupabaseServerClient } from "./supabase/server";
import { sortTestsByCollection } from "./test-ordering";
import { getTestSource } from "./test-sources";

interface CatalogCard {
  slug: string;
  title: string;
  source: string;
  module: "academic" | "general";
  durationMinutes: number;
  previewPrompt?: string;
  taskCount: number;
  parts: { partNumber: number; topic?: string; questionCount: number }[];
}

async function readFullCatalog(skill: "writing" | "speaking"): Promise<CatalogCard[]> {
  if (skill === "writing") {
    const tests = await getWritingTestCatalog();
    return tests.map((test) => ({
      ...test,
      previewPrompt: test.tasks[0]?.promptParagraphs[0]?.slice(0, 500),
      taskCount: test.tasks.length,
      parts: [],
    }));
  }
  const tests = await getSpeakingTestCatalog();
  return tests.map((test) => ({
    ...test,
    module: "academic",
    durationMinutes: 14,
    taskCount: 0,
    parts: test.parts.map(({ partNumber, topic, questions }) => ({ partNumber, topic, questionCount: questions.length })),
  }));
}

export const getCatalogCards = cache(async (skill: "writing" | "speaking"): Promise<CatalogCard[]> => {
  const db = await createSupabaseServerClient();
  if (!db) return readFullCatalog(skill);

  const { data, error } = await db.from("ielts_catalog_cards")
    .select("slug,skill,module,title_en,title_vi,duration_minutes,created_at,source,task_count,preview_prompt,parts")
    .eq("skill", skill)
    .order("title_en")
    .order("slug");
  if (error) return readFullCatalog(skill);

  return sortTestsByCollection((data ?? []).map((test) => ({ test, source: getTestSource(test) })))
    .map(({ test }) => ({
      slug: test.slug,
      title: test.title_en || test.title_vi,
      source: test.source ?? "",
      module: test.module,
      durationMinutes: test.duration_minutes,
      previewPrompt: test.preview_prompt ?? undefined,
      taskCount: test.task_count,
      parts: (test.parts ?? []) as CatalogCard["parts"],
    }));
});
