import "server-only";
import { createSupabaseServerClient, isSupabaseConfigured } from "./supabase/server";
import { readStore } from "./store";
import {
  computeMonthlyWrappedSummary,
  getVietnamMonthKey,
  type MonthlyWrappedData,
} from "./wrapped-shared";

const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

function getVietnamMonthRangeIso(monthKey: string): { startIso: string; endIso: string } {
  const [yStr, mStr] = monthKey.split("-");
  const year = Number.parseInt(yStr, 10);
  const month = Number.parseInt(mStr, 10);
  const startIso = `${year}-${String(month).padStart(2, "0")}-01T00:00:00+07:00`;
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const endIso = `${nextYear}-${String(nextMonth).padStart(2, "0")}-01T00:00:00+07:00`;
  return {
    startIso: new Date(startIso).toISOString(),
    endIso: new Date(endIso).toISOString(),
  };
}

export async function getMonthlyWrappedForUser(
  userId: string | null,
  requestedMonthKey?: string | null
): Promise<MonthlyWrappedData> {
  const monthKey =
    requestedMonthKey && MONTH_KEY_REGEX.test(requestedMonthKey)
      ? requestedMonthKey
      : getVietnamMonthKey();
  const { startIso, endIso } = getVietnamMonthRangeIso(monthKey);

  if (!userId) {
    return computeMonthlyWrappedSummary({
      monthKey,
      testAttempts: [],
      writingSubmissions: [],
      speakingSubmissions: [],
      vocabReviews: [],
      flashcards: [],
      vocabStats: { current_streak: 0, longest_streak: 0, total_xp: 0 },
    });
  }

  if (!isSupabaseConfigured()) {
    const store = readStore();
    const inRange = (iso: string) => iso >= startIso && iso < endIso;

    const testAttempts = store.test_attempts
      .filter((a) => a.user_id === userId && inRange(a.completed_at))
      .map((a) => ({
        skill: a.skill,
        band_score: a.band_score,
        completed_at: a.completed_at,
      }));

    const writingSubmissions = store.writing_submissions
      .filter((w) => w.user_id === userId && inRange(w.created_at))
      .map((w) => ({
        overall_band: w.overall_band,
        created_at: w.created_at,
      }));

    const speakingSubmissions = store.speaking_submissions
      .filter((s) => s.user_id === userId && inRange(s.created_at))
      .map((s) => ({
        overall_band: s.overall_band,
        created_at: s.created_at,
      }));

    const vocabReviews = (store.flashcard_review_logs ?? [])
      .filter((l) => l.user_id === userId && inRange(l.reviewed_at))
      .map((l) => ({
        card_id: l.card_id,
        rating: l.rating,
        reviewed_at: l.reviewed_at,
      }));

    const flashcards = store.flashcards
      .filter((c) => c.user_id === userId)
      .map((c) => ({
        id: c.id,
        term: c.term,
        definition_vi: c.definition_vi,
        fsrs_lapses: c.fsrs_lapses ?? 0,
        is_leech: c.is_leech ?? false,
      }));

    const statsRow = store.user_vocab_stats?.find((s) => s.user_id === userId);
    return computeMonthlyWrappedSummary({
      monthKey,
      testAttempts,
      writingSubmissions,
      speakingSubmissions,
      vocabReviews,
      flashcards,
      vocabStats: {
        current_streak: statsRow?.current_streak ?? 0,
        longest_streak: statsRow?.longest_streak ?? 0,
        total_xp: statsRow?.total_xp ?? 0,
      },
    });
  }

  const sb = await createSupabaseServerClient();
  if (!sb) {
    return computeMonthlyWrappedSummary({
      monthKey,
      testAttempts: [],
      writingSubmissions: [],
      speakingSubmissions: [],
      vocabReviews: [],
      flashcards: [],
      vocabStats: { current_streak: 0, longest_streak: 0, total_xp: 0 },
    });
  }

  // Narrow column projections to stay lean on Supabase Free Tier egress
  const [attemptsRes, writingRes, speakingRes, logsRes, cardsRes, statsRes] =
    await Promise.all([
      sb
        .from("test_attempts")
        .select("skill, band_score, completed_at")
        .eq("user_id", userId)
        .gte("completed_at", startIso)
        .lt("completed_at", endIso)
        .limit(500),
      sb
        .from("writing_submissions")
        .select("overall_band, created_at")
        .eq("user_id", userId)
        .gte("created_at", startIso)
        .lt("created_at", endIso)
        .limit(200),
      sb
        .from("speaking_submissions")
        .select("overall_band, created_at")
        .eq("user_id", userId)
        .gte("created_at", startIso)
        .lt("created_at", endIso)
        .limit(200),
      sb
        .from("flashcard_review_logs")
        .select("card_id, rating, reviewed_at")
        .eq("user_id", userId)
        .gte("reviewed_at", startIso)
        .lt("reviewed_at", endIso)
        .limit(1000),
      sb
        .from("flashcards")
        .select("id, term, definition_vi, fsrs_lapses, is_leech")
        .eq("user_id", userId)
        .limit(500),
      sb
        .from("user_vocab_stats")
        .select("current_streak, longest_streak, total_xp")
        .eq("user_id", userId)
        .maybeSingle(),
    ]);

  return computeMonthlyWrappedSummary({
    monthKey,
    testAttempts: (attemptsRes.data ?? []).map((r) => ({
      skill: String(r.skill ?? ""),
      band_score: r.band_score === null || r.band_score === undefined ? null : Number(r.band_score),
      completed_at: String(r.completed_at ?? ""),
    })),
    writingSubmissions: (writingRes.data ?? []).map((r) => ({
      overall_band: Number(r.overall_band ?? 0),
      created_at: String(r.created_at ?? ""),
    })),
    speakingSubmissions: (speakingRes.data ?? []).map((r) => ({
      overall_band: Number(r.overall_band ?? 0),
      created_at: String(r.created_at ?? ""),
    })),
    vocabReviews: (logsRes.error ? [] : logsRes.data ?? []).map((r) => ({
      card_id: String(r.card_id ?? ""),
      rating: Number(r.rating ?? 3),
      reviewed_at: String(r.reviewed_at ?? ""),
    })),
    flashcards: (cardsRes.error ? [] : cardsRes.data ?? []).map((r) => ({
      id: String(r.id),
      term: String(r.term),
      definition_vi: String(r.definition_vi ?? ""),
      fsrs_lapses: Number(r.fsrs_lapses ?? 0),
      is_leech: Boolean(r.is_leech),
    })),
    vocabStats: {
      current_streak: Number(statsRes.data?.current_streak ?? 0),
      longest_streak: Number(statsRes.data?.longest_streak ?? 0),
      total_xp: Number(statsRes.data?.total_xp ?? 0),
    },
  });
}
