import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearConfirmedWritingDraft } from "@/lib/writing-service";

vi.mock("server-only", () => ({}));

// Mock Supabase server module selectively so we can exercise both local mode and
// simulated multi-worker Postgres RPC lock behavior in isolation (no cloud calls).
const supabaseState = vi.hoisted(() => ({
  configured: false,
  rpcHandler: null as null | ((fn: string, params: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>),
}));

vi.mock("@/lib/supabase/server", () => ({
  isSupabaseConfigured: () => supabaseState.configured,
  isServiceRoleConfigured: () => supabaseState.configured,
  createSupabaseAdminClient: () =>
    supabaseState.configured
      ? {
          rpc: (fn: string, params: Record<string, unknown>) =>
            supabaseState.rpcHandler
              ? supabaseState.rpcHandler(fn, params)
              : Promise.resolve({ data: null, error: null }),
        }
      : null,
  createSupabaseServerClient: async () => null,
}));

import {
  clearAiSubmitIdempotencyCacheForTests,
  runIdempotentAiSubmit,
} from "@/lib/ai-submit-idempotency";
import {
  getDailyExamState,
  getDailyLeaderboardForDate,
  getPublicLeaderboard,
  updateOwnProfile,
} from "@/lib/db";
import { submitVocabLoopReview } from "@/lib/vocabloop-db";
import { readStore, updateStore } from "@/lib/store";
import { GET as getDraftRoute } from "@/app/api/tests/draft/route";
import { PUT as putVocabProgressRoute } from "@/app/api/vocabulary/progress/route";

vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => ({
    id: "user-wave1-a",
    email: "wave1a@example.invalid",
    full_name: "Wave1 Learner",
    role: "learner",
    isPremium: false,
  }),
  getAuthState: async () => ({
    user: {
      id: "user-wave1-a",
      email: "wave1a@example.invalid",
      full_name: "Wave1 Learner",
      role: "learner",
      isPremium: false,
    },
    status: "authenticated",
  }),
}));

describe("Agent 14 · Wave 1 P0 & Data Preservation Behavioral Tests", () => {
  beforeEach(() => {
    supabaseState.configured = false;
    supabaseState.rpcHandler = null;
    clearAiSubmitIdempotencyCacheForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("POST-001 + POST-007: preserves active 18-day global streak, increments yesterday, resets expired streak, and replays reviewEventId idempotently", async () => {
    const todayVn = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    const yesterdayVn = new Date(Date.parse(`${todayVn}T00:00:00Z`) - 86_400_000)
      .toISOString()
      .slice(0, 10);
    const expiredVn = new Date(Date.parse(`${todayVn}T00:00:00Z`) - 5 * 86_400_000)
      .toISOString()
      .slice(0, 10);

    const uid = "w1-streak-user";
    const cardId = "w1-card-001";
    const setId = "w1-set-001";
    const snapshot = structuredClone(readStore());

    try {
      updateStore((s) => {
        s.profiles.push({
          id: uid,
          email: "streak@example.invalid",
          full_name: "Streak Learner",
          role: "learner",
          target_band: 7,
          current_band: 6,
          streak_count: 18,
          last_active_date: todayVn,
          is_locked: false,
          email_verified: true,
          referral_code: "W1STRK01",
          locale: "vi",
          premium_expires_at: null,
          created_at: new Date().toISOString(),
        });
        s.flashcards.push({
          id: cardId,
          set_id: setId,
          user_id: uid,
          term: "resilient",
          phonetic: "/rɪˈzɪl.jənt/",
          part_of_speech: "adj",
          definition_vi: "bền bỉ",
          definition_en: "able to recover quickly",
          example_sentence: "Resilient learners keep going.",
          mastery_level: 1,
          ease_factor: 2.5,
          interval_days: 0,
          repetitions: 0,
          next_review_at: new Date(Date.now() - 60_000).toISOString(),
          created_at: new Date().toISOString(),
        });
      });

      // 1. Active today with 18-day global streak -> stays 18 (NOT wiped to 1)
      const res1 = await submitVocabLoopReview(uid, {
        cardId,
        rating: 3,
        exerciseLevel: 2,
        responseMs: 1200,
        usedHint: false,
        reviewEventId: "evt-w1-same-day-1",
      });
      expect(res1?.idempotent).toBe(false);
      expect(readStore().profiles.find((p) => p.id === uid)?.streak_count).toBe(18);

      // 2. Replay same reviewEventId -> idempotent=true, xpAwarded=0
      const replay = await submitVocabLoopReview(uid, {
        cardId,
        rating: 3,
        exerciseLevel: 2,
        responseMs: 1200,
        usedHint: false,
        reviewEventId: "evt-w1-same-day-1",
      });
      expect(replay?.idempotent).toBe(true);
      expect(replay?.xpAwarded).toBe(0);

      // 3. Yesterday active with streak 18 -> increments to 19
      updateStore((s) => {
        const p = s.profiles.find((x) => x.id === uid)!;
        p.streak_count = 18;
        p.last_active_date = yesterdayVn;
      });
      await submitVocabLoopReview(uid, {
        cardId,
        rating: 3,
        exerciseLevel: 2,
        responseMs: 900,
        usedHint: false,
        reviewEventId: "evt-w1-next-day-2",
      });
      expect(readStore().profiles.find((p) => p.id === uid)?.streak_count).toBe(19);

      // 4. Expired 5 days ago -> resets to vocab streak (1), does NOT keep stale 18
      updateStore((s) => {
        const p = s.profiles.find((x) => x.id === uid)!;
        p.streak_count = 18;
        p.last_active_date = expiredVn;
        s.user_vocab_stats = (s.user_vocab_stats ?? []).filter((st) => st.user_id !== uid);
      });
      await submitVocabLoopReview(uid, {
        cardId,
        rating: 3,
        exerciseLevel: 2,
        responseMs: 900,
        usedHint: false,
        reviewEventId: "evt-w1-expired-3",
      });
      expect(readStore().profiles.find((p) => p.id === uid)?.streak_count).toBe(1);
    } finally {
      updateStore((s) => {
        Object.assign(s, snapshot);
      });
    }

    // Verify migration 0040 fixes SQL BIGINT type (POST-007) and 3-branch streak (POST-001)
    const sql = fs.readFileSync(
      path.join(process.cwd(), "supabase/migrations/0040_wave1_p0_integrity_and_rls.sql"),
      "utf8"
    );
    expect(sql).toContain("v_existing_log BIGINT;");
    expect(sql).not.toContain("v_existing_log UUID;");
    expect(sql).toContain("WHEN last_active_date = v_today THEN GREATEST");
    expect(sql).toContain("WHEN last_active_date = v_yesterday THEN GREATEST");
  });

  it("POST-004: atomic Postgres claim_ai_submit_lock prevents two Serverless workers from double-charging quota and releases on failure", async () => {
    supabaseState.configured = true;
    const locks = new Map<string, { status: "in_flight" | "completed"; body: Record<string, unknown> | null }>();
    let releaseCalls = 0;

    supabaseState.rpcHandler = async (fn, params) => {
      const k = `${params.p_scope}:${params.p_user_id}:${params.p_submission_id}`;
      if (fn === "claim_ai_submit_lock") {
        const existing = locks.get(k);
        if (!existing) {
          locks.set(k, { status: "in_flight", body: null });
          return { data: [{ state: "acquired", response_body: null }], error: null };
        }
        return {
          data: [{ state: existing.status, response_body: existing.body }],
          error: null,
        };
      }
      if (fn === "complete_ai_submit_lock") {
        locks.set(k, {
          status: "completed",
          body: params.p_response_body as Record<string, unknown>,
        });
        return { data: null, error: null };
      }
      if (fn === "release_ai_submit_lock") {
        releaseCalls += 1;
        const cur = locks.get(k);
        if (cur?.status === "in_flight") locks.delete(k);
        return { data: null, error: null };
      }
      return { data: null, error: null };
    };

    // Simulate Worker 1 acquiring lock and completing while Worker 2 arrives on a separate instance
    let workRuns = 0;
    const worker1 = await runIdempotentAiSubmit("writing", "u-w1", "sub-atomic-001", async () => {
      workRuns += 1;
      return { status: 200, body: { ok: true, band: 7.5 } };
    });
    expect(worker1.deduped).toBe(false);
    expect(workRuns).toBe(1);

    // Clear RAM cache to simulate a brand-new Vercel Lambda cold worker
    clearAiSubmitIdempotencyCacheForTests();
    const worker2 = await runIdempotentAiSubmit("writing", "u-w1", "sub-atomic-001", async () => {
      workRuns += 1;
      return { status: 200, body: { ok: true, band: 9.0 } };
    });
    expect(worker2.deduped).toBe(true);
    expect(worker2.outcome.body).toMatchObject({ ok: true, band: 7.5, idempotent: true, quotaDeducted: false });
    expect(workRuns).toBe(1);

    // Simulate failed attempt releasing in_flight lock so subsequent retry succeeds
    const failed = await runIdempotentAiSubmit("speaking", "u-w1", "sub-retry-002", async () => ({
      status: 503,
      body: { error: "Upstream timeout" },
    }));
    expect(failed.outcome.status).toBe(503);
    expect(releaseCalls).toBe(1);

    const retry = await runIdempotentAiSubmit("speaking", "u-w1", "sub-retry-002", async () => ({
      status: 200,
      body: { ok: true, band: 6.5 },
    }));
    expect(retry.deduped).toBe(false);
    expect(retry.outcome.body).toMatchObject({ ok: true, band: 6.5 });
  });

  it("POST-005 + POST-049: hides opted-out, locked, and <45s attempts across all Daily Exam leaderboard surfaces and invalidates cache on profile update", async () => {
    const vnDate = "2026-12-28";
    const snapshot = structuredClone(readStore());
    try {
      updateStore((s) => {
        s.profiles.push(
          {
            id: "u-visible",
            email: "vis@example.invalid",
            full_name: "Visible Learner",
            role: "learner",
            target_band: 7,
            current_band: 6.5,
            streak_count: 10,
            last_active_date: vnDate,
            is_locked: false,
            hide_from_leaderboard: false,
            email_verified: true,
            referral_code: "VIS00001",
            locale: "vi",
            premium_expires_at: null,
            created_at: new Date().toISOString(),
          },
          {
            id: "u-hidden",
            email: "hid@example.invalid",
            full_name: "Secret OptOut",
            role: "learner",
            target_band: 7,
            current_band: 7.5,
            streak_count: 20,
            last_active_date: vnDate,
            is_locked: false,
            hide_from_leaderboard: true,
            email_verified: true,
            referral_code: "HID00002",
            locale: "vi",
            premium_expires_at: null,
            created_at: new Date().toISOString(),
          }
        );
        s.daily_exam_attempts.push(
          {
            id: "da-vis",
            exam_date: vnDate,
            test_slug: "cam-20-t1",
            user_id: "u-visible",
            display_name: "Visible Learner",
            started_at: new Date().toISOString(),
            submitted_at: new Date().toISOString(),
            answers: {},
            raw_score: 11,
            max_score: 13,
            band_score: 7.5,
            duration_seconds: 300,
            is_completed: true,
          },
          {
            id: "da-hid",
            exam_date: vnDate,
            test_slug: "cam-20-t1",
            user_id: "u-hidden",
            display_name: "Secret OptOut",
            started_at: new Date().toISOString(),
            submitted_at: new Date().toISOString(),
            answers: {},
            raw_score: 13,
            max_score: 13,
            band_score: 9.0,
            duration_seconds: 240,
            is_completed: true,
          },
          {
            id: "da-cheat",
            exam_date: vnDate,
            test_slug: "cam-20-t1",
            user_id: "u-visible",
            display_name: "Fast Cheat",
            started_at: new Date().toISOString(),
            submitted_at: new Date().toISOString(),
            answers: {},
            raw_score: 13,
            max_score: 13,
            band_score: 9.0,
            duration_seconds: 20,
            is_completed: true,
          }
        );
      });

      const pub = await getPublicLeaderboard(vnDate, null);
      expect(pub.dailyRows.map((r) => r.display_name)).toEqual(["Visible Learner"]);

      const homeDaily = await getDailyLeaderboardForDate(vnDate);
      expect(homeDaily.map((r) => r.display_name)).toEqual(["Visible Learner"]);

      const dailyState = await getDailyExamState(vnDate, null);
      expect(dailyState.leaderboard.map((r) => r.display_name)).toEqual(["Visible Learner"]);

      // Toggle u-visible to hidden via updateOwnProfile -> immediately disappears
      await updateOwnProfile("u-visible", {
        full_name: "Visible Learner",
        target_band: 7,
        hide_from_leaderboard: true,
      });
      const afterToggle = await getDailyLeaderboardForDate(vnDate);
      expect(afterToggle).toHaveLength(0);
    } finally {
      updateStore((s) => {
        Object.assign(s, snapshot);
      });
    }
  });

  it("POST-003: rejects cross-account PUT /api/vocabulary/progress when X-Expected-Owner-Id mismatches active session", async () => {
    const req = new Request("http://localhost:3000/api/vocabulary/progress", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        "X-Expected-Owner-Id": "other-account-b",
      },
      body: JSON.stringify({
        saved: [7],
        sets: [],
        known: [],
        quiz: [],
        days: [],
        recent: 1,
      }),
    });
    const res = await putVocabProgressRoute(req);
    expect(res.status).toBe(409);
  });

  it("POST-008: recovers latest cross-device draft for full, part:0, and group:g1 scopes", async () => {
    const snapshot = structuredClone(readStore());
    const attemptA = "0123456789abcdef0123456789abcdef";
    const attemptB = "fedcba9876543210fedcba9876543210";
    try {
      updateStore((s) => {
        s.test_session_drafts = [
          {
            userId: "user-wave1-a",
            testSlug: "cam-20-t1",
            modeKey: `full:${attemptA}`,
            answers: { "1": "full-ans" },
            flagged: {},
            annotations: [],
            notesText: "",
            timerSeconds: 100,
            activeSectionIdx: 0,
            updatedAt: "2026-12-28T10:00:00.000Z",
            revision: 2,
          },
          {
            userId: "user-wave1-a",
            testSlug: "cam-20-t1",
            modeKey: `part:0:${attemptA}`,
            answers: { "1": "part-old" },
            flagged: {},
            annotations: [],
            notesText: "",
            timerSeconds: 50,
            activeSectionIdx: 0,
            updatedAt: "2026-12-28T09:00:00.000Z",
            revision: 1,
          },
          {
            userId: "user-wave1-a",
            testSlug: "cam-20-t1",
            modeKey: `part:0:${attemptB}`,
            answers: { "1": "part-latest" },
            flagged: {},
            annotations: [],
            notesText: "",
            timerSeconds: 70,
            activeSectionIdx: 0,
            updatedAt: "2026-12-28T11:00:00.000Z",
            revision: 3,
          },
          {
            userId: "user-wave1-a",
            testSlug: "cam-20-t1",
            modeKey: `group:g1:${attemptB}`,
            answers: { "2": "group-latest" },
            flagged: {},
            annotations: [],
            notesText: "",
            timerSeconds: 30,
            activeSectionIdx: 0,
            updatedAt: "2026-12-28T12:00:00.000Z",
            revision: 2,
          },
        ];
      });

      const fullRes = await (await getDraftRoute(new Request("http://localhost:3000/api/tests/draft?testSlug=cam-20-t1&modeKey=full"))).json();
      expect(fullRes.draft?.answers).toEqual({ "1": "full-ans" });

      const partRes = await (await getDraftRoute(new Request("http://localhost:3000/api/tests/draft?testSlug=cam-20-t1&modeKey=part:0"))).json();
      expect(partRes.draft?.answers).toEqual({ "1": "part-latest" });
      expect(partRes.draft?.revision).toBe(3);

      const groupRes = await (await getDraftRoute(new Request("http://localhost:3000/api/tests/draft?testSlug=cam-20-t1&modeKey=group:g1"))).json();
      expect(groupRes.draft?.answers).toEqual({ "2": "group-latest" });

      // Explicit non-existent attempt suffix must NOT fall back to another attempt
      const missingRes = await (
        await getDraftRoute(
          new Request("http://localhost:3000/api/tests/draft?testSlug=cam-20-t1&modeKey=part:0:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
        )
      ).json();
      expect(missingRes.draft).toBeNull();
    } finally {
      updateStore((s) => {
        Object.assign(s, snapshot);
      });
    }
  });

  it("POST-036: submitting single Writing Task preserves the other Task draft in localStorage", () => {
    const store = new Map<string, string>();
    const fakeWindow = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    };
    vi.stubGlobal("window", fakeWindow);
    try {
      const key = "u1:onielts:writing:t1";
      store.set(key, JSON.stringify({ answers: { "1": "Task 1 essay", "2": "Task 2 draft kept" }, elapsedSeconds: 120 }));
      clearConfirmedWritingDraft({ persisted: true, submissionId: "sub-1" }, key, 1);
      const afterPart1 = JSON.parse(store.get(key) || "{}");
      expect(afterPart1.answers["1"]).toBe("");
      expect(afterPart1.answers["2"]).toBe("Task 2 draft kept");

      // Submitting Task 2 now leaves both empty -> removes key cleanly
      clearConfirmedWritingDraft({ persisted: true, submissionId: "sub-2" }, key, 2);
      expect(store.has(key)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("POST-002 + POST-037 + POST-006 + POST-011: guards Speaking pending audio, Writing edit-resubmit ID reset, and vocabulary_progress RESTRICTIVE RLS", () => {
    const speakingSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/speaking/SpeakingTestWorkspace.tsx"),
      "utf8"
    );
    expect(speakingSrc).toContain("if (allTestGraded && !hasAnyPendingAudio)");
    expect(speakingSrc).toContain("listPendingSpeakingQuestionsForTest");

    const writingSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/writing/WritingTestWorkspace.tsx"),
      "utf8"
    );
    // POST-006 regression guard: editing essay text resets submissionIdRef so edited essay gets fresh grading
    expect(writingSrc).toContain("submissionIdRef.current = null;");

    const sql = fs.readFileSync(
      path.join(process.cwd(), "supabase/migrations/0040_wave1_p0_integrity_and_rls.sql"),
      "utf8"
    );
    expect(sql).toContain("ON public.vocabulary_progress");
    expect(sql).toContain("AS RESTRICTIVE");
    expect(sql).toContain("public.current_account_is_active()");
  });
});
