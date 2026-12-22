import "server-only";
import { isValidUuid } from "./db";
import { readStore, updateStore } from "./store";
import {
  createSupabaseServerClient,
  isSupabaseConfigured,
} from "./supabase/server";
import {
  sanitizeVocabularyProgress,
  type VocabularyProgressSnapshot,
} from "./vocabulary-progress";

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
    return { progress, synced: false };
  }

  return { progress, synced: true };
}
