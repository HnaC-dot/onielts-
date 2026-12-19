import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { getSpeakingTestCatalog } from "./speaking-catalog";
import { getWritingTestCatalog } from "./writing-catalog";
import { createClient } from "@supabase/supabase-js";
import { withServerTtlCache } from "./server-ttl-cache";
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

async function loadCatalogCardsFromSupabase(
  url: string,
  key: string,
  skill: "writing" | "speaking"
): Promise<CatalogCard[]> {
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db
    .from("ielts_catalog_cards")
    .select("slug,skill,module,title_en,title_vi,duration_minutes,created_at,source,task_count,preview_prompt,parts")
    .eq("skill", skill)
    .order("title_en")
    .order("slug");
  if (error || !data) throw new Error("Catalog cards unavailable");
  return sortTestsByCollection(data.map((test) => ({ test, source: getTestSource(test) }))).map(({ test }) => ({
    slug: test.slug,
    title: test.title_en || test.title_vi,
    source: test.source ?? "",
    module: test.module,
    durationMinutes: test.duration_minutes,
    previewPrompt: test.preview_prompt ?? undefined,
    taskCount: test.task_count,
    parts: (test.parts ?? []) as CatalogCard["parts"],
  }));
}

export const getCatalogCards = cache(async (skill: "writing" | "speaking"): Promise<CatalogCard[]> => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return readFullCatalog(skill);
  try {
    // Migration 0021 exposes only public card fields. Never share a client's session or cache the fallback.
    return await withServerTtlCache(
      "catalog:tests:cards:" + skill,
      async () => {
        if (process.env.NODE_ENV !== "test" && typeof unstable_cache === "function") {
          try {
            const cached = unstable_cache(
              () => loadCatalogCardsFromSupabase(url, key, skill),
              ["catalog-cards-v1", skill, url],
              { revalidate: 3600, tags: ["catalog-tests"] }
            );
            return await cached();
          } catch {
            // Fall through outside Next request context (e.g. scripts)
          }
        }
        return loadCatalogCardsFromSupabase(url, key, skill);
      },
      300_000
    );
  } catch {
    return readFullCatalog(skill);
  }
});
