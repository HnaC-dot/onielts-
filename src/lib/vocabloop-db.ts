import "server-only";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
  isSupabaseConfigured,
} from "./supabase/server";
import { readStore, updateStore } from "./store";
import { bumpUserStreak } from "./db";
import { getVietnamDateString } from "./utils";
import {
  applyVocabStreakUpdate,
  scheduleVocabLoopCard,
  type VocabExerciseLevel,
  type VocabFsrsRating,
} from "./vocab-fsrs";
import type { FlashcardItem, UserVocabStats } from "./types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(v: string | null | undefined): v is string {
  return Boolean(v && UUID_REGEX.test(v));
}

export function defaultUserVocabStats(userId: string): UserVocabStats {
  return {
    user_id: userId,
    current_streak: 0,
    longest_streak: 0,
    streak_shields: 2,
    total_xp: 0,
    daily_goal: 12,
    last_study_date: null,
    updated_at: new Date().toISOString(),
  };
}

function mapFlashcardRow(c: Record<string, unknown>): FlashcardItem {
  const repetitions = Number(c.repetitions ?? 0);
  const rawState = Number(c.fsrs_state ?? (repetitions > 0 ? 2 : 0));
  const fsrsState = (rawState >= 0 && rawState <= 3 ? rawState : 0) as 0 | 1 | 2 | 3;
  const rawMastery = Number(
    c.mastery_level ?? (repetitions >= 4 ? 4 : repetitions >= 3 ? 3 : repetitions >= 1 ? 2 : 1)
  );
  const masteryLevel = (rawMastery >= 1 && rawMastery <= 4 ? rawMastery : 1) as 1 | 2 | 3 | 4;
  const lapses = Number(c.fsrs_lapses ?? 0);
  const distractors = Array.isArray(c.distractors)
    ? c.distractors.filter((d): d is string => typeof d === "string" && d.trim().length > 0)
    : [];

  return {
    id: String(c.id),
    set_id: String(c.set_id),
    user_id: String(c.user_id),
    term: String(c.term),
    phonetic: String(c.phonetic ?? ""),
    part_of_speech: String(c.part_of_speech ?? ""),
    definition_vi: String(c.definition_vi),
    definition_en: String(c.definition_en ?? ""),
    example_sentence: String(c.example_sentence ?? ""),
    ease_factor: Number(c.ease_factor ?? 2.5),
    interval_days: Number(c.interval_days ?? 0),
    repetitions,
    next_review_at: String(c.next_review_at),
    created_at: String(c.created_at),
    fsrs_state: fsrsState,
    fsrs_stability: Number(c.fsrs_stability ?? 0),
    fsrs_difficulty: Number(c.fsrs_difficulty ?? 0),
    fsrs_elapsed_days: Number(c.fsrs_elapsed_days ?? 0),
    fsrs_scheduled_days: Number(c.fsrs_scheduled_days ?? c.interval_days ?? 0),
    fsrs_lapses: lapses,
    last_review_at: c.last_review_at ? String(c.last_review_at) : null,
    mastery_level: masteryLevel,
    distractors,
    audio_url: String(c.audio_url ?? ""),
    keyword_cue: String(c.keyword_cue ?? ""),
    keyword_story: String(c.keyword_story ?? ""),
    user_mnemonic: String(c.user_mnemonic ?? ""),
    source_ref: String(c.source_ref ?? ""),
    is_leech: typeof c.is_leech === "boolean" ? c.is_leech : lapses >= 3,
  };
}

export async function getUserVocabStats(userId: string | null): Promise<UserVocabStats> {
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    const store = readStore();
    const existing = store.user_vocab_stats?.find((s) => s.user_id === uid);
    return existing ? { ...existing } : defaultUserVocabStats(uid);
  }

  if (!isUuid(userId)) {
    return defaultUserVocabStats("guest");
  }
  const sb = await createSupabaseServerClient();
  if (!sb) return defaultUserVocabStats(userId);

  const { data, error } = await sb
    .from("user_vocab_stats")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) {
    return defaultUserVocabStats(userId);
  }

  return {
    user_id: String(data.user_id),
    current_streak: Number(data.current_streak ?? 0),
    longest_streak: Number(data.longest_streak ?? 0),
    streak_shields: Number(data.streak_shields ?? 2),
    total_xp: Number(data.total_xp ?? 0),
    daily_goal: Number(data.daily_goal ?? 12),
    last_study_date: data.last_study_date ? String(data.last_study_date) : null,
    updated_at: String(data.updated_at ?? new Date().toISOString()),
  };
}

export async function submitVocabLoopReview(
  userId: string | null,
  input: {
    cardId: string;
    rating: VocabFsrsRating;
    exerciseLevel: VocabExerciseLevel;
    responseMs: number;
    usedHint: boolean;
    speedRecallBonus?: boolean;
    reviewEventId?: string;
  }
): Promise<{
  card: FlashcardItem;
  stats: UserVocabStats;
  shieldUsed: boolean;
  xpAwarded: number;
  idempotent?: boolean;
} | null> {
  const now = new Date();
  const vnToday = getVietnamDateString(now);
  const cleanEventId = input.reviewEventId?.trim() || undefined;

  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return updateStore((store) => {
      const card = store.flashcards.find(
        (c) => c.id === input.cardId && c.user_id === uid
      );
      if (!card) return null;

      if (!Array.isArray(store.flashcard_review_logs)) {
        store.flashcard_review_logs = [];
      }
      if (!Array.isArray(store.user_vocab_stats)) {
        store.user_vocab_stats = [];
      }
      const existingStatsIdx = store.user_vocab_stats.findIndex((s) => s.user_id === uid);
      const existingStats =
        existingStatsIdx >= 0 ? store.user_vocab_stats[existingStatsIdx] : defaultUserVocabStats(uid);

      // MASTER-041: Idempotent replay check in local store
      if (
        cleanEventId &&
        store.flashcard_review_logs.some(
          (l) => l.user_id === uid && (l as { review_event_id?: string }).review_event_id === cleanEventId
        )
      ) {
        return {
          card: { ...card },
          stats: { ...existingStats },
          shieldUsed: false,
          xpAwarded: 0,
          idempotent: true,
        };
      }

      const scheduled = scheduleVocabLoopCard(card, {
        rating: input.rating,
        exerciseLevel: input.exerciseLevel,
        responseMs: input.responseMs,
        speedRecallBonus: input.speedRecallBonus,
        now,
        enforceDueXp: true,
      });

      Object.assign(card, {
        fsrs_state: scheduled.fsrs_state,
        fsrs_stability: scheduled.fsrs_stability,
        fsrs_difficulty: scheduled.fsrs_difficulty,
        fsrs_elapsed_days: scheduled.fsrs_elapsed_days,
        fsrs_scheduled_days: scheduled.fsrs_scheduled_days,
        fsrs_lapses: scheduled.fsrs_lapses,
        last_review_at: scheduled.last_review_at,
        next_review_at: scheduled.next_review_at,
        mastery_level: scheduled.mastery_level,
        is_leech: scheduled.is_leech,
        ease_factor: scheduled.ease_factor,
        interval_days: scheduled.interval_days,
        repetitions: scheduled.repetitions,
      });

      store.flashcard_review_logs.unshift({
        id: `frl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        user_id: uid,
        card_id: card.id,
        rating: input.rating,
        exercise_level: input.exerciseLevel,
        response_ms: Math.max(0, Math.round(input.responseMs)),
        used_hint: input.usedHint,
        reviewed_at: now.toISOString(),
        ...(cleanEventId ? { review_event_id: cleanEventId } : {}),
      } as (typeof store.flashcard_review_logs)[number]);

      const { nextStats, shieldUsed } = applyVocabStreakUpdate(
        existingStats,
        vnToday,
        scheduled.xp_delta
      );

      if (existingStatsIdx >= 0) {
        store.user_vocab_stats[existingStatsIdx] = nextStats;
      } else {
        store.user_vocab_stats.push(nextStats);
      }

      // POST-001: Preserve valid global streak without keeping expired streaks
      const profile = store.profiles.find((p) => p.id === uid);
      if (profile) {
        const yesterdayVn = new Date(Date.parse(`${vnToday}T00:00:00Z`) - 86_400_000)
          .toISOString()
          .slice(0, 10);
        const prevActive = profile.last_active_date?.slice(0, 10) ?? null;
        const prevStreak = Number(profile.streak_count ?? 0);
        if (prevActive === vnToday) {
          profile.streak_count = Math.max(prevStreak, nextStats.current_streak, 1);
        } else if (prevActive === yesterdayVn) {
          profile.streak_count = Math.max(prevStreak + 1, nextStats.current_streak);
        } else {
          profile.streak_count = Math.max(nextStats.current_streak, 1);
        }
        profile.last_active_date = vnToday;
      }

      return {
        card: { ...card },
        stats: nextStats,
        shieldUsed,
        xpAwarded: scheduled.xp_delta,
        idempotent: false,
      };
    });
  }

  if (!isUuid(userId) || !isUuid(input.cardId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  const { data: currentRow } = await sb
    .from("flashcards")
    .select("*")
    .eq("id", input.cardId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!currentRow) return null;

  const currentCard = mapFlashcardRow(currentRow as Record<string, unknown>);
  const scheduled = scheduleVocabLoopCard(currentCard, {
    rating: input.rating,
    exerciseLevel: input.exerciseLevel,
    responseMs: input.responseMs,
    speedRecallBonus: input.speedRecallBonus,
    now,
    enforceDueXp: true,
  });

  const rpcClient = createSupabaseAdminClient() ?? sb;
  const rpcPayload: Record<string, unknown> = {
    p_user_id: userId,
    p_card_id: input.cardId,
    p_rating: input.rating,
    p_exercise_level: input.exerciseLevel,
    p_response_ms: Math.max(0, Math.round(input.responseMs)),
    p_used_hint: input.usedHint,
    p_fsrs_state: scheduled.fsrs_state,
    p_fsrs_stability: scheduled.fsrs_stability,
    p_fsrs_difficulty: scheduled.fsrs_difficulty,
    p_fsrs_elapsed_days: scheduled.fsrs_elapsed_days,
    p_fsrs_scheduled_days: scheduled.fsrs_scheduled_days,
    p_fsrs_lapses: scheduled.fsrs_lapses,
    p_next_review_at: scheduled.next_review_at,
    p_mastery_level: scheduled.mastery_level,
    p_xp_delta: scheduled.xp_delta,
    p_ease_factor: scheduled.ease_factor,
  };
  if (cleanEventId) {
    rpcPayload.p_review_event_id = cleanEventId;
  }
  const { data: rpcRows, error: rpcError } = await rpcClient.rpc(
    "submit_vocabloop_review",
    rpcPayload
  );

  if (!rpcError && rpcRows) {
    const row = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
    const isIdempotent = Boolean(row?.idempotent);
    const mergedCard: FlashcardItem = isIdempotent
      ? currentCard
      : {
          ...currentCard,
          fsrs_state: scheduled.fsrs_state,
          fsrs_stability: scheduled.fsrs_stability,
          fsrs_difficulty: scheduled.fsrs_difficulty,
          fsrs_elapsed_days: scheduled.fsrs_elapsed_days,
          fsrs_scheduled_days: scheduled.fsrs_scheduled_days,
          fsrs_lapses: scheduled.fsrs_lapses,
          last_review_at: scheduled.last_review_at,
          next_review_at: scheduled.next_review_at,
          mastery_level: scheduled.mastery_level,
          is_leech: scheduled.is_leech,
          ease_factor: scheduled.ease_factor,
          interval_days: scheduled.interval_days,
          repetitions: scheduled.repetitions,
        };

    const stats: UserVocabStats = {
      user_id: userId,
      current_streak: Number(row?.current_streak ?? 1),
      longest_streak: Number(row?.longest_streak ?? 1),
      streak_shields: Number(row?.streak_shields ?? 2),
      total_xp: Number(row?.total_xp ?? scheduled.xp_delta),
      daily_goal: Number(row?.daily_goal ?? 12),
      last_study_date: row?.last_study_date ? String(row.last_study_date) : vnToday,
      updated_at: now.toISOString(),
    };

    const xpAwarded =
      typeof row?.xp_awarded === "number" ? Number(row.xp_awarded) : isIdempotent ? 0 : scheduled.xp_delta;

    return {
      card: mergedCard,
      stats,
      shieldUsed: Boolean(row?.shield_used),
      xpAwarded,
      idempotent: isIdempotent,
    };
  }

  // MASTER-041: Restrict legacy fallback strictly to missing RPC function (42883).
  // Real RPC errors (timeout, permission denied, constraint) MUST fail honestly instead of faking 200 OK.
  if (rpcError && rpcError.code !== "42883") {
    const { logError } = await import("./logger");
    logError("vocabloop.review_rpc_failed", new Error(rpcError.message), {
      code: rpcError.code ?? null,
    });
    throw new Error(`VocabLoop review RPC failed (${rpcError.code ?? "unknown"})`);
  }

  // Graceful fallback ONLY when migration 0029/0035 RPC has not been applied yet (code 42883)
  const { data: updatedRow, error: updError } = await sb
    .from("flashcards")
    .update({
      ease_factor: scheduled.ease_factor,
      interval_days: scheduled.interval_days,
      repetitions: scheduled.repetitions,
      next_review_at: scheduled.next_review_at,
    })
    .eq("id", input.cardId)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();

  if (updError) {
    throw new Error(`Flashcard update failed: ${updError.message}`);
  }
  if (!updatedRow) return null;
  await bumpUserStreak(userId, vnToday).catch(() => {});

  const { data: existingStatsRow } = await sb
    .from("user_vocab_stats")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  const baseStats: UserVocabStats = existingStatsRow
    ? {
        user_id: userId,
        current_streak: Number(existingStatsRow.current_streak ?? 0),
        longest_streak: Number(existingStatsRow.longest_streak ?? 0),
        streak_shields: Number(existingStatsRow.streak_shields ?? 2),
        total_xp: Number(existingStatsRow.total_xp ?? 0),
        daily_goal: Number(existingStatsRow.daily_goal ?? 12),
        last_study_date: existingStatsRow.last_study_date ? String(existingStatsRow.last_study_date) : null,
        updated_at: String(existingStatsRow.updated_at ?? now.toISOString()),
      }
    : defaultUserVocabStats(userId);

  const fallbackStats = applyVocabStreakUpdate(
    baseStats,
    vnToday,
    scheduled.xp_delta
  );

  return {
    card: {
      ...mapFlashcardRow(updatedRow as Record<string, unknown>),
      fsrs_state: scheduled.fsrs_state,
      fsrs_stability: scheduled.fsrs_stability,
      fsrs_difficulty: scheduled.fsrs_difficulty,
      fsrs_elapsed_days: scheduled.fsrs_elapsed_days,
      fsrs_scheduled_days: scheduled.fsrs_scheduled_days,
      fsrs_lapses: scheduled.fsrs_lapses,
      last_review_at: scheduled.last_review_at,
      mastery_level: scheduled.mastery_level,
      is_leech: scheduled.is_leech,
    },
    stats: fallbackStats.nextStats,
    shieldUsed: fallbackStats.shieldUsed,
    xpAwarded: scheduled.xp_delta,
  };
}

export async function getFlashcardByIdForUser(
  userId: string | null,
  cardId: string
): Promise<FlashcardItem | null> {
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    const store = readStore();
    const card = store.flashcards.find(
      (c) => c.id === cardId && (c.user_id === uid || c.user_id === "public")
    );
    return card ? { ...card } : null;
  }

  if (!isUuid(cardId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  const { data } = await sb
    .from("flashcards")
    .select("*")
    .eq("id", cardId)
    .maybeSingle();

  if (!data) return null;
  if (isUuid(userId) && String(data.user_id) !== userId) {
    // Allow reading public sample card too, caller checks ownership before writing
    const { data: setRow } = await sb
      .from("flashcard_sets")
      .select("is_public")
      .eq("id", data.set_id)
      .maybeSingle();
    if (!setRow?.is_public) return null;
  }

  return mapFlashcardRow(data as Record<string, unknown>);
}

export async function updateFlashcardKeywordAndMnemonic(
  userId: string | null,
  cardId: string,
  patch: {
    keyword_cue?: string;
    keyword_story?: string;
    user_mnemonic?: string;
  }
): Promise<FlashcardItem | null> {
  if (!isSupabaseConfigured()) {
    const uid = userId ?? "demo-free-001";
    return updateStore((store) => {
      const card = store.flashcards.find(
        (c) => c.id === cardId && c.user_id === uid
      );
      if (!card) return null;
      if (patch.keyword_cue !== undefined) card.keyword_cue = patch.keyword_cue;
      if (patch.keyword_story !== undefined) card.keyword_story = patch.keyword_story;
      if (patch.user_mnemonic !== undefined) card.user_mnemonic = patch.user_mnemonic;
      return { ...card };
    });
  }

  if (!isUuid(userId) || !isUuid(cardId)) return null;
  const sb = await createSupabaseServerClient();
  if (!sb) return null;

  const updatePayload: Record<string, string> = {};
  if (patch.keyword_cue !== undefined) updatePayload.keyword_cue = patch.keyword_cue;
  if (patch.keyword_story !== undefined) updatePayload.keyword_story = patch.keyword_story;
  if (patch.user_mnemonic !== undefined) updatePayload.user_mnemonic = patch.user_mnemonic;

  if (Object.keys(updatePayload).length === 0) return null;

  const { data, error } = await sb
    .from("flashcards")
    .update(updatePayload)
    .eq("id", cardId)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();

  if (error || !data) return null;
  return mapFlashcardRow(data as Record<string, unknown>);
}
