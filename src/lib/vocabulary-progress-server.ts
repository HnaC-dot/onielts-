import "server-only";
import { z } from "zod";
import { catalog } from "@/app/vocabulary/catalog";
import { isValidUuid } from "./db";
import { logError } from "./logger";
import { readStore, updateStore } from "./store";
import {
  createSupabaseServerClient,
  isSupabaseConfigured,
} from "./supabase/server";
import {
  sanitizeVocabularyProgress,
  type VocabularyProgressSnapshot,
} from "./vocabulary-progress";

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

interface StoredVocabProgressRow {
  user_id: string;
  progress: VocabularyProgressSnapshot;
  updated_at: string;
}

function isMissingVocabProgressTableError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = (error.message ?? "").toLowerCase();
  if (
    msg.includes("vocabulary_progress") &&
    (msg.includes("does not exist") || msg.includes("could not find the table"))
  ) {
    return true;
  }
  if (
    error.code === "42501" &&
    msg.includes("permission denied") &&
    !msg.includes("row-level security")
  ) {
    return true;
  }
  return false;
}

export async function getVocabularyProgressForUser(
  userId: string | null
): Promise<VocabularyProgressSnapshot | null> {
  if (!userId) return null;

  if (!isSupabaseConfigured()) {
    const store = readStore() as unknown as {
      vocabulary_progress?: StoredVocabProgressRow[];
    };
    const row = (store.vocabulary_progress ?? []).find(
      (r) => r.user_id === userId
    );
    return row ? sanitizeVocabularyProgress(row.progress) : null;
  }

  if (!isValidUuid(userId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  const { data, error } = await sb
    .from("vocabulary_progress")
    .select("progress")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    if (isMissingVocabProgressTableError(error)) return null;
    logError("vocabulary.progress_read_failed", error, {
      userId,
      code: error.code ?? null,
    });
    return null;
  }
  if (!data?.progress) return null;
  return sanitizeVocabularyProgress(data.progress);
}

export async function saveVocabularyProgressForUser(
  userId: string | null,
  rawProgress: VocabularyProgressSnapshot
): Promise<{
  progress: VocabularyProgressSnapshot;
  synced: boolean;
  tableMissing?: boolean;
}> {
  const progress = sanitizeVocabularyProgress(rawProgress);

  if (!userId) {
    return { progress, synced: false };
  }

  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      const ext = store as unknown as {
        vocabulary_progress?: StoredVocabProgressRow[];
      };
      const list = [...(ext.vocabulary_progress ?? [])];
      const nowIso = new Date().toISOString();
      const idx = list.findIndex((r) => r.user_id === userId);
      const nextRow: StoredVocabProgressRow = {
        user_id: userId,
        progress,
        updated_at: nowIso,
      };
      if (idx >= 0) list[idx] = nextRow;
      else list.push(nextRow);
      ext.vocabulary_progress = list;
    });
    return { progress, synced: true };
  }

  if (!isValidUuid(userId)) {
    return { progress, synced: false };
  }
  const sb = await createSupabaseServerClient();
  if (!sb) {
    return { progress, synced: false };
  }

  const { error } = await sb
    .from("vocabulary_progress")
    .upsert(
      {
        user_id: userId,
        progress,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

  if (error) {
    if (isMissingVocabProgressTableError(error)) {
      return { progress, synced: false, tableMissing: true };
    }
    logError("vocabulary.progress_save_failed", error, {
      userId,
      code: error.code ?? null,
    });
    return { progress, synced: false };
  }

  return { progress, synced: true };
}
