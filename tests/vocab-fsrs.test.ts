import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { FlashcardItem, UserVocabStats } from "@/lib/types";
import {
  applyVocabStreakUpdate,
  buildMcqChoices,
  classifyCardEnergy,
  computeCardEnergy,
  evaluateShortSentence,
  mapBehaviorToFsrsRating,
  mapLegacySm2QualityToFsrsRating,
  scheduleVocabLoopCard,
} from "@/lib/vocab-fsrs";
import { shouldShowStudyWithMeWidget } from "@/lib/study-with-me";

function makeCard(overrides: Partial<FlashcardItem> = {}): FlashcardItem {
  return {
    id: "card-1",
    set_id: "set-1",
    user_id: "user-1",
    term: "mitigate",
    phonetic: "/ˈmɪtɪɡeɪt/",
    part_of_speech: "verb",
    definition_vi: "giảm nhẹ, làm dịu bớt tác hại",
    definition_en: "to make something less severe or harmful",
    example_sentence: "Green roofs can mitigate extreme urban heat.",
    ease_factor: 2.5,
    interval_days: 0,
    repetitions: 0,
    next_review_at: "2026-12-19T00:00:00.000Z",
    created_at: "2026-12-18T00:00:00.000Z",
    fsrs_state: 0,
    fsrs_stability: 0,
    fsrs_difficulty: 0,
    fsrs_elapsed_days: 0,
    fsrs_scheduled_days: 0,
    fsrs_lapses: 0,
    last_review_at: null,
    mastery_level: 1,
    distractors: [],
    audio_url: "",
    keyword_cue: "",
    keyword_story: "",
    user_mnemonic: "",
    source_ref: "",
    is_leech: false,
    ...overrides,
  };
}

describe("VocabLoop FSRS Engine (src/lib/vocab-fsrs.ts)", () => {
  it("computes on-the-fly memory energy (25% for new cards, FSRS decay curve for reviewed cards)", () => {
    const now = new Date("2026-12-19T12:00:00.000Z");

    const brandNew = makeCard({ repetitions: 0, fsrs_stability: 0 });
    expect(computeCardEnergy(brandNew, now)).toBe(25);
    expect(classifyCardEnergy(25)).toBe("critical");

    // Just reviewed (elapsedDays = 0) -> 100% Fresh
    const fresh = makeCard({
      repetitions: 2,
      fsrs_stability: 5,
      last_review_at: "2026-12-19T12:00:00.000Z",
    });
    expect(computeCardEnergy(fresh, now)).toBe(100);
    expect(classifyCardEnergy(100)).toBe("fresh");

    // Formula check: round(100 * (1 + elapsedDays / (9 * stability))^-1)
    // elapsedDays = 9, stability = 1 -> 100 / (1 + 1) = 50% (fading)
    const fading = makeCard({
      repetitions: 1,
      fsrs_stability: 1,
      last_review_at: "2026-12-10T12:00:00.000Z",
    });
    expect(computeCardEnergy(fading, now)).toBe(50);
    expect(classifyCardEnergy(50)).toBe("fading");

    // elapsedDays = 18, stability = 1 -> 100 / (1 + 2) = 33% (critical)
    const critical = makeCard({
      repetitions: 1,
      fsrs_stability: 1,
      last_review_at: "2026-12-01T12:00:00.000Z",
    });
    expect(computeCardEnergy(critical, now)).toBe(33);
    expect(classifyCardEnergy(33)).toBe("critical");
  });

  it("maps exercise behavior to FSRS ratings automatically without manual 4-button clicks", () => {
    expect(
      mapBehaviorToFsrsRating({ isCorrect: false, responseMs: 1200, exerciseLevel: 1 })
    ).toBe(1);
    expect(
      mapBehaviorToFsrsRating({
        isCorrect: true,
        responseMs: 2500,
        usedHint: true,
        exerciseLevel: 2,
      })
    ).toBe(2);
    expect(
      mapBehaviorToFsrsRating({ isCorrect: true, responseMs: 2000, exerciseLevel: 1 })
    ).toBe(4);
    expect(
      mapBehaviorToFsrsRating({ isCorrect: true, responseMs: 5000, exerciseLevel: 1 })
    ).toBe(3);
    expect(
      mapBehaviorToFsrsRating({ isCorrect: true, responseMs: 3800, exerciseLevel: 3 })
    ).toBe(4);
    expect(mapLegacySm2QualityToFsrsRating(1)).toBe(1);
    expect(mapLegacySm2QualityToFsrsRating(3)).toBe(2);
    expect(mapLegacySm2QualityToFsrsRating(4)).toBe(3);
    expect(mapLegacySm2QualityToFsrsRating(5)).toBe(4);
  });

  it("schedules via ts-fsrs, promotes mastery_level 1->2->3->4, flags leeches, and awards Speed Recall bonus", () => {
    const t0 = new Date("2026-12-19T08:00:00.000Z");
    const card = makeCard({ mastery_level: 1 });

    // Pass Level 1 with Good -> advances to Level 2
    const step1 = scheduleVocabLoopCard(card, {
      rating: 3,
      exerciseLevel: 1,
      responseMs: 4000,
      now: t0,
    });
    expect(step1.mastery_level).toBe(2);
    expect(step1.fsrs_stability).toBeGreaterThan(0);
    expect(step1.repetitions).toBe(1);
    expect(step1.xp_delta).toBe(12);

    // Pass Level 2 with Easy -> advances to Level 3
    const cardL2 = makeCard({ ...card, ...step1 });
    const step2 = scheduleVocabLoopCard(cardL2, {
      rating: 4,
      exerciseLevel: 2,
      responseMs: 3200,
      now: new Date("2026-12-20T08:00:00.000Z"),
    });
    expect(step2.mastery_level).toBe(3);

    // Speed Recall Level 3 within 4.5s -> +10 bonus XP (15 + 10 = 25) and advances to Level 4
    const cardL3 = makeCard({ ...cardL2, ...step2 });
    const step3 = scheduleVocabLoopCard(cardL3, {
      rating: 4,
      exerciseLevel: 3,
      responseMs: 3100,
      speedRecallBonus: true,
      now: new Date("2026-12-23T08:00:00.000Z"),
    });
    expect(step3.xp_delta).toBe(25);
    expect(step3.mastery_level).toBe(4);

    // Pass Level 4 (Short Sentence Production) -> stays capped at Level 4
    const cardL4 = makeCard({ ...cardL3, ...step3 });
    const step4 = scheduleVocabLoopCard(cardL4, {
      rating: 3,
      exerciseLevel: 4,
      responseMs: 18000,
      now: new Date("2026-12-26T08:00:00.000Z"),
    });
    expect(step4.mastery_level).toBe(4);

    // Missing a previously lapsed card (2 lapses -> 3rd lapse) flips is_leech = true & drops mastery
    const struggling = makeCard({
      ...cardL4,
      fsrs_state: 2,
      fsrs_lapses: 2,
      mastery_level: 4,
    });
    const lapsed = scheduleVocabLoopCard(struggling, {
      rating: 1,
      exerciseLevel: 4,
      responseMs: 8000,
      now: new Date("2026-12-28T08:00:00.000Z"),
    });
    expect(lapsed.fsrs_lapses).toBeGreaterThanOrEqual(3);
    expect(lapsed.is_leech).toBe(true);
    expect(lapsed.mastery_level).toBe(3);
    expect(lapsed.repetitions).toBe(0);
  });

  it("always builds 4 distinct MCQ choices even with a single-card deck", () => {
    const solo = makeCard();
    const choices = buildMcqChoices(solo, [solo], "vi", "salt-1");
    expect(choices).toHaveLength(4);
    expect(choices.filter((c) => c.isCorrect)).toHaveLength(1);
    const uniqueLabels = new Set(choices.map((c) => c.label));
    expect(uniqueLabels.size).toBe(4);
  });

  it("validates Level 4 short sentences locally (>= 5 words + target word/inflection)", () => {
    expect(evaluateShortSentence("mitigate", "Short sentence mitigate")).toMatchObject({
      valid: false,
      reason: "too_short",
    });
    expect(
      evaluateShortSentence("mitigate", "Public transport reduces congestion across major cities.")
    ).toMatchObject({
      valid: false,
      reason: "missing_term",
    });
    expect(
      evaluateShortSentence(
        "mitigate",
        "Expanding subway networks helps cities mitigating severe traffic congestion."
      )
    ).toMatchObject({
      valid: true,
      containsTerm: true,
    });
  });

  it("consumes 1 Streak Shield automatically when missing exactly 1 Vietnam calendar day", () => {
    const baseStats: UserVocabStats = {
      user_id: "u1",
      current_streak: 6,
      longest_streak: 6,
      streak_shields: 2,
      total_xp: 200,
      daily_goal: 12,
      last_study_date: "2026-12-17",
      updated_at: "2026-12-17T10:00:00.000Z",
    };

    // Missed Dec 18, returned Dec 19 -> consumes 1 shield and keeps streak going to 7!
    const rescued = applyVocabStreakUpdate(baseStats, "2026-12-19", 15);
    expect(rescued.shieldUsed).toBe(true);
    expect(rescued.nextStats.current_streak).toBe(7);
    expect(rescued.nextStats.longest_streak).toBe(7);
    expect(rescued.nextStats.streak_shields).toBe(1);
    expect(rescued.nextStats.total_xp).toBe(215);

    // Missed 3 days -> resets streak to 1 without wasting shields
    const reset = applyVocabStreakUpdate(baseStats, "2026-12-21", 12);
    expect(reset.shieldUsed).toBe(false);
    expect(reset.nextStats.current_streak).toBe(1);
    expect(reset.nextStats.streak_shields).toBe(2);
  });

  it("strictly hides Study With Me widget inside every timed exam room and admin/auth route", () => {
    const hiddenRoutes = [
      "/tests/cam-20-reading-1",
      "/writing/cam-20-writing-1",
      "/speaking/cam-20-speaking-1",
      "/daily-exam",
      "/mock-test",
      "/demo/writing",
      "/admin",
      "/admin/tests",
      "/auth",
    ];
    for (const r of hiddenRoutes) {
      expect(shouldShowStudyWithMeWidget(r), `${r} must hide widget`).toBe(false);
    }

    const visibleRoutes = [
      "/",
      "/progress",
      "/flashcards",
      "/tests",
      "/tests/reading",
      "/tests/listening",
      "/writing",
      "/speaking",
      "/he-ielts",
      "/wrapped",
    ];
    for (const r of visibleRoutes) {
      expect(shouldShowStudyWithMeWidget(r), `${r} should allow widget`).toBe(true);
    }
  });

  it("declares additive migration 0029 with RLS, explicit grants, leech column, and atomic RPC", () => {
    const sql = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "supabase/migrations/0029_vocabloop_and_viral_features.sql"
      ),
      "utf-8"
    );
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS fsrs_state SMALLINT");
    expect(sql).toContain("is_leech BOOLEAN GENERATED ALWAYS AS (fsrs_lapses >= 3) STORED");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.flashcard_review_logs");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.user_vocab_stats");
    expect(sql).toContain("REVOKE ALL ON public.flashcard_review_logs FROM PUBLIC, anon");
    expect(sql).toContain("REVOKE ALL ON public.user_vocab_stats FROM PUBLIC, anon");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.submit_vocabloop_review");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("Asia/Ho_Chi_Minh");
    expect(sql).toContain("auth.uid()");
  });
});
