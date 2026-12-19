import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const mockCookieState = vi.hoisted(() => ({
  demoUserId: "demo-free-001" as string | undefined,
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "onielts_demo_user" && mockCookieState.demoUserId
        ? { name, value: mockCookieState.demoUserId }
        : undefined,
  }),
  headers: async () => new Headers(),
}));

import { NextRequest } from "next/server";
import { readStore, updateStore } from "@/lib/store";
import {
  cancelPendingOrder,
  createCheckoutOrderAtomic,
  getDailyExamState,
  getDailySubmissionSession,
  getPublicLeaderboard,
  startDailyExamAttempt,
} from "@/lib/db";
import { PUT as putDictationProgress, GET as getDictationProgress } from "@/app/api/dictation/progress/route";
import { buildPenStorageKey } from "@/lib/pen-strokes";
import { getWarmupStorageKey } from "@/components/habit/daily-warmup-card";
import { listeningSectionContentStart } from "@/lib/listening/playback";
import { validateTestForPublish } from "@/lib/test-cms-shared";
import { validateTestCatalog } from "@/lib/test-schema";
import { FULL_SEED_TESTS } from "@/lib/seed-tests";
import {
  assessPronunciationWithAzure,
  assessPronunciationWithAzureDetailed,
  AzureSpeechProviderError,
  azureScoreToIeltsBand,
  parsePcmWav,
  splitWavIntoSilenceChunks,
  wrapPcmAsWav,
} from "@/lib/azure-speech";
import { buildAiErrorResponse } from "@/lib/ai-route-helpers";
import { getQuotaWindowStartIso } from "@/lib/usage-limits";
import { nextReset } from "@/lib/study-offer";
import { processVerifiedPayosWebhook } from "@/lib/payments/process-webhook";
import { signPayosData } from "@/lib/payments/payos";
import { isVocabCardDueForXp, scheduleVocabLoopCard } from "@/lib/vocab-fsrs";
import { submitVocabLoopReview } from "@/lib/vocabloop-db";
import { updateSession } from "@/lib/supabase/proxy";
import { logErrorAsync } from "@/lib/logger";
import { isNoiseRejection, normalizeUnknownError } from "@/lib/client-error-reporter";
import { GET as exportDsar } from "@/app/api/profile/export/route";
import { DELETE as deleteOwnProfile } from "@/app/api/profile/route";
import { checkPublicDynamicRouteExists } from "@/lib/test-public-availability";
import {
  buildGa4PurchaseTransactionId,
  sendServerSideGa4Purchase,
} from "@/lib/ga4-measurement-protocol";

describe("Agent 10 · Wave 2 P1 Regression & Behavioral Verification", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ALLOW_DEMO_AUTH", "1");
    mockCookieState.demoUserId = "demo-free-001";
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("MASTER-018 & MASTER-019: migration 0034 locks email/premium_reminder_sent_at/is_locked & revokes direct writes on 4 submission tables", () => {
    const sql = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/0034_wave2_rls_and_dictation_lock.sql"),
      "utf-8"
    );
    expect(sql).toContain("AND NOT is_locked");
    expect(sql).toContain("AND email IS NOT DISTINCT FROM");
    expect(sql).toContain("AND premium_reminder_sent_at IS NOT DISTINCT FROM");
    expect(sql).toContain("REVOKE INSERT, UPDATE ON TABLE public.test_attempts FROM authenticated");
    expect(sql).toContain("REVOKE INSERT, UPDATE ON TABLE public.test_attempt_answers FROM authenticated");
    expect(sql).toContain("REVOKE INSERT, UPDATE ON TABLE public.writing_submissions FROM authenticated");
    expect(sql).toContain("REVOKE INSERT, UPDATE ON TABLE public.speaking_submissions FROM authenticated");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1");
  });

  it("MASTER-020 & MASTER-021: storage keys include ownerId and SiteHeader hard-reloads on logout", () => {
    expect(buildPenStorageKey("test-1", 0, "user-a")).not.toBe(
      buildPenStorageKey("test-1", 0, "user-b")
    );
    expect(getWarmupStorageKey("2026-12-19", "user-a")).not.toBe(
      getWarmupStorageKey("2026-12-19", "user-b")
    );
    const badgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/completed-test-badge.tsx"),
      "utf-8"
    );
    expect(badgeSrc).toContain("cachedOwnerId");
    const headerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/site-header.tsx"),
      "utf-8"
    );
    expect(headerSrc).toContain("invalidateCompletedTestsCache()");
    expect(headerSrc).toContain('window.location.assign("/")');
  });

  it("MASTER-022: concurrent 2-tab PUT /api/dictation/progress merges completedIndices & notes non-destructively with revision bump", async () => {
    const videoId = "dQw4w9WgXcQ";
    const makePut = (body: Record<string, unknown>) =>
      new Request("http://localhost:3000/api/dictation/progress", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          host: "localhost:3000",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify(body),
      });

    // Tab 1 completes cue 0 & adds note "0"
    const res1 = await putDictationProgress(
      makePut({
        videoId,
        currentIndex: 1,
        completedIndices: [0],
        notes: { "0": "Tab 1 note" },
        baseRevision: 0,
      })
    );
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as { progress: { revision: number } };
    const rev1 = body1.progress.revision;

    // Tab 2 (stale baseRevision=0) completes cue 5 & adds note "5" -> must NOT wipe cue 0 or note "0"
    const res2 = await putDictationProgress(
      makePut({
        videoId,
        currentIndex: 5,
        completedIndices: [5],
        notes: { "5": "Tab 2 note" },
        baseRevision: 0,
      })
    );
    expect(res2.status).toBe(200);
    const body2 = (await res2.json()) as {
      progress: { completedIndices: number[]; notes: Record<string, string>; revision: number };
    };
    expect(body2.progress.completedIndices).toEqual(expect.arrayContaining([0, 5]));
    expect(body2.progress.notes["0"]).toBe("Tab 1 note");
    expect(body2.progress.notes["5"]).toBe("Tab 2 note");
    expect(body2.progress.revision).toBeGreaterThan(rev1);

    const getRes = await getDictationProgress(
      new Request(`http://localhost:3000/api/dictation/progress?videoId=${videoId}`)
    );
    expect(getRes.status).toBe(200);
  });

  it("MASTER-024, MASTER-025 & MASTER-026: guards Skip Intro overshoot, contradictory word-limit, duplicate answerBank & duplicate catalog content", () => {
    // MASTER-025: Cam 19 Test 1 P1 stale audioContentStart=117.72s vs dialogue start=97.48s
    const start = listeningSectionContentStart({
      audioContentStart: 117.72,
      audioDuration: 360,
      transcript: [
        { id: "c0", speaker: "Narrator", text: "Part 1. You will hear a conversation about a booking.", startTime: 2.0, endTime: 10.0 },
        { id: "c1", speaker: "Narrator", text: "First you have some time to look at questions 1 to 6.", startTime: 10.0, endTime: 40.0 },
        { id: "c2", speaker: "Clerk", text: "Good morning, can I help you with your booking?", startTime: 97.48, endTime: 101.0 },
      ],
    });
    expect(start).toBeLessThanOrEqual(97.48);
    expect(start).toBeGreaterThanOrEqual(96.5);

    // MASTER-024 & MASTER-072: validateTestForPublish flags contradictory word-limit & duplicate answerBank
    const sample = structuredClone(FULL_SEED_TESTS.find((t) => t.skill === "reading")!);
    sample.sections[0].groups = [
      {
        id: "g-bad",
        title: "Q1-5",
        type: "matching_info",
        questionRange: { start: 1, end: 2 },
        instruction: "Complete the table below. Write ONE WORD ONLY AND / OR A NUMBER for each answer.",
        questionIds: sample.sections[0].questions.slice(0, 2).map((q) => q.id),
        answerBank: [
          { id: "E", text: "education" },
          { id: "G", text: "Education " },
        ],
      },
    ];
    const report = validateTestForPublish(sample);
    expect(report.canPublish).toBe(false);
    expect(report.errors.some((e) => e.includes("ONE WORD ONLY"))).toBe(true);
    expect(report.errors.some((e) => e.includes("answerBank"))).toBe(true);

    // MASTER-026: validateTestCatalog flags duplicate test content across slugs
    const dupA = structuredClone(FULL_SEED_TESTS.find((t) => t.skill === "listening")!);
    const dupB = structuredClone(dupA);
    dupB.id = "dup-id-2";
    dupB.slug = "dup-slug-2";
    dupB.sections.forEach((s, idx) => {
      s.audioUrl = `https://example.invalid/unique-${idx}.mp3`;
    });
    const cat = validateTestCatalog([dupA, dupB]);
    expect(cat.valid).toBe(false);
    expect(cat.errors.some((e) => e.includes("Duplicate test content"))).toBe(true);
  });

  it("MASTER-028, MASTER-029 & MASTER-032: Azure chunking <=28s, fail-closed 503 on chunk outage, pure pronunciation composite & 0.0-9.0 range", async () => {
    // 60s 16kHz mono PCM WAV -> splits into >= 3 chunks each <= 28s
    const sr = 16000;
    const pcm = Buffer.alloc(60 * sr * 2);
    const wav = wrapPcmAsWav(pcm, sr);
    const parsed = parsePcmWav(wav)!;
    const chunks = splitWavIntoSilenceChunks(parsed);
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    for (const c of chunks) {
      const p = parsePcmWav(c)!;
      expect(p.pcmData.length / (sr * 2)).toBeLessThanOrEqual(28);
    }

    // Fail-closed when chunk 2 fails with HTTP 500 (never drop chunk & never misclassify as 422!)
    vi.stubEnv("AZURE_SPEECH_KEY", "fake-test-key");
    vi.stubEnv("AZURE_SPEECH_REGION", "southeastasia");
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        if (calls === 1) {
          return new Response(
            JSON.stringify({
              RecognitionStatus: "Success",
              NBest: [
                {
                  Display: "Hello world testing speech",
                  AccuracyScore: 98,
                  FluencyScore: 20, // Low fluency must NOT drag pronunciationBand down!
                  ProsodyScore: 96,
                  CompletenessScore: 100,
                  PronScore: 97,
                  Words: [
                    { Word: "Hello", AccuracyScore: 98 },
                    { Word: "world", AccuracyScore: 98 },
                  ],
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response("Internal Server Error", { status: 500 });
      })
    );

    const detailed = await assessPronunciationWithAzureDetailed(wav);
    expect(detailed.status).toBe("provider_error");

    await expect(assessPronunciationWithAzure(wav)).rejects.toBeInstanceOf(
      AzureSpeechProviderError
    );

    const errRes = buildAiErrorResponse(
      new AzureSpeechProviderError("provider_error", "Azure HTTP 500", 500),
      "fallback"
    );
    expect(errRes.status).toBe(503);

    // Pure acoustic pronunciation band (10s single chunk) ignores fluencyScore=20 -> Band 9.0
    const shortWav = wrapPcmAsWav(Buffer.alloc(2 * sr * 2), sr);
    calls = 0;
    const okRes = await assessPronunciationWithAzure(shortWav);
    expect(okRes?.pronunciationBand).toBe(9.0);
    expect(azureScoreToIeltsBand(97)).toBe(9.0);
    expect(azureScoreToIeltsBand(0)).toBe(0.0);
  });

  it("MASTER-036, MASTER-037 & MASTER-038: PayOS transient error returns 503, monthly quota resets at 00:00 UTC+7, and Daily Exam survives 23:55 -> 00:02 midnight crossover", async () => {
    // MASTER-037: 2026-12-31T17:05:00Z == 2027-01-01 00:05 +07:00
    const vnNewYear = new Date("2026-12-31T17:05:00.000Z");
    expect(getQuotaWindowStartIso("monthly", vnNewYear)).toBe("2026-12-31T17:00:00.000Z");
    expect(nextReset("monthly", vnNewYear)).toBe("2027-01-31T17:00:00.000Z");

    // MASTER-036: Late webhook on cancelled order when PayOS reconciliation hits network error -> 503 retryable
    vi.stubEnv("PAYOS_CLIENT_ID", "cid-test");
    vi.stubEnv("PAYOS_API_KEY", "key-test");
    vi.stubEnv("PAYOS_CHECKSUM_KEY", "chk-test-secret");
    const created = await createCheckoutOrderAtomic({
      userId: "demo-free-001",
      planSlug: "premium-1m",
      provider: "payos",
    });
    expect(created.ok && created.order).toBeTruthy();
    await cancelPendingOrder(created.order!.id, "expired");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ETIMEDOUT");
      })
    );
    const data = {
      orderCode: created.order!.order_code,
      amount: created.order!.amount_vnd,
      code: "00",
      desc: "success",
      reference: `LATE-${created.order!.order_code}`,
    };
    const sig = signPayosData(data, "chk-test-secret");
    const whRes = await processVerifiedPayosWebhook({ code: "00", data }, sig);
    expect(whRes.status).toBe(503);

    // MASTER-038: Daily Exam started at 23:55 VN on 2026-12-19, submitted at 00:02 VN on 2026-12-20
    const uid = `u-midnight-${crypto.randomUUID()}`;
    const startTime = new Date("2026-12-19T16:55:00.000Z"); // 23:55 +07:00
    const submitTime = new Date("2026-12-19T17:02:00.000Z"); // 00:02 +07:00 (2026-12-20)
    vi.useFakeTimers();
    vi.setSystemTime(startTime);
    const { dailyTest } = await getDailyExamState("2026-12-19", uid);
    const started = await startDailyExamAttempt({
      vnDate: "2026-12-19",
      dailyTest,
      userId: uid,
      displayName: "Midnight Learner",
      durationSeconds: 900,
    });
    expect(started.conflict).toBe(false);

    vi.setSystemTime(submitTime);
    const session = await getDailySubmissionSession("2026-12-20", uid, submitTime);
    expect(session.status).toBe(200);
    if (session.status === 200) {
      expect(session.examDate).toBe("2026-12-19");
      expect(session.elapsedSec).toBe(420);
    }
  });

  it("MASTER-039, MASTER-040 & MASTER-041: Leaderboard active-streak/isCurrentUser/tie-rank & VocabLoop anti-XP-farm + streak reset + idempotency", async () => {
    const vnToday = "2026-12-19";
    const u1 = `lb-u1-${crypto.randomUUID()}`;
    const u2 = `lb-u2-${crypto.randomUUID()}`;
    const uInactive = `lb-old-${crypto.randomUUID()}`;

    updateStore((store) => {
      store.profiles.push(
        {
          id: u1,
          email: `${u1}@example.invalid`,
          full_name: "Nguyễn Minh Anh",
          role: "learner",
          locale: "vi",
          email_verified: true,
          target_band: 7.0,
          current_band: 6.5,
          streak_count: 7,
          last_active_date: vnToday,
          premium_expires_at: null,
          referral_code: "LBU1A",
          created_at: new Date().toISOString(),
        },
        {
          id: u2,
          email: `${u2}@example.invalid`,
          full_name: "Nguyễn Minh Anh",
          role: "learner",
          locale: "vi",
          email_verified: true,
          target_band: 7.0,
          current_band: 6.5,
          streak_count: 7,
          last_active_date: vnToday,
          premium_expires_at: null,
          referral_code: "LBU2A",
          created_at: new Date().toISOString(),
        },
        {
          id: uInactive,
          email: `${uInactive}@example.invalid`,
          full_name: "Trần Nghỉ Lâu",
          role: "learner",
          locale: "vi",
          email_verified: true,
          target_band: 7.0,
          current_band: 7.0,
          streak_count: 50,
          last_active_date: "2026-10-01", // 79 days inactive -> must be excluded!
          premium_expires_at: null,
          referral_code: "LBOLD",
          created_at: new Date().toISOString(),
        }
      );
      store.daily_exam_attempts.push(
        {
          id: `da-1-${u1}`,
          exam_date: vnToday,
          test_slug: "s",
          user_id: u1,
          display_name: "Nguyễn Minh Anh",
          started_at: new Date().toISOString(),
          submitted_at: new Date().toISOString(),
          answers: {},
          raw_score: 10,
          max_score: 13,
          band_score: 7.0,
          duration_seconds: 300,
          is_completed: true,
        },
        {
          id: `da-2-${u2}`,
          exam_date: vnToday,
          test_slug: "s",
          user_id: u2,
          display_name: "Nguyễn Minh Anh",
          started_at: new Date().toISOString(),
          submitted_at: new Date().toISOString(),
          answers: {},
          raw_score: 10,
          max_score: 13,
          band_score: 7.0,
          duration_seconds: 300,
          is_completed: true,
        }
      );
    });

    const lb = await getPublicLeaderboard(vnToday, u1);
    expect(lb.leaders.some((l) => l.name === "Trần Nghỉ Lâu")).toBe(false);
    expect(lb.leaders.filter((l) => l.isCurrentUser)).toHaveLength(1);
    expect(lb.dailyRows.filter((r) => r.isCurrentUser)).toHaveLength(1);
    const tiedDaily = lb.dailyRows.filter((r) => r.raw_score === 10 && r.duration_seconds === 300);
    expect(tiedDaily.length).toBeGreaterThanOrEqual(2);
    expect(tiedDaily[0].rank).toBe(tiedDaily[1].rank);

    // MASTER-040 & MASTER-041: VocabLoop anti-XP-farming + expired local streak reset + reviewEventId dedup
    const vUser = `vocab-${crypto.randomUUID()}`;
    const cardId = `card-${crypto.randomUUID()}`;
    updateStore((store) => {
      store.profiles.push({
        id: vUser,
        email: `${vUser}@example.invalid`,
        full_name: "Vocab Learner",
        role: "learner",
        locale: "vi",
        email_verified: true,
        target_band: 7.0,
        current_band: 6.0,
        streak_count: 15,
        last_active_date: "2026-12-01", // 18 days stale
        premium_expires_at: null,
        referral_code: "VOC12",
        created_at: new Date().toISOString(),
      });
      store.flashcards.push({
        id: cardId,
        set_id: "set-1",
        user_id: vUser,
        term: "ubiquitous",
        phonetic: "",
        part_of_speech: "adj",
        definition_vi: "phổ biến",
        definition_en: "everywhere",
        example_sentence: "Smartphones are ubiquitous.",
        ease_factor: 2.5,
        interval_days: 0,
        repetitions: 0,
        next_review_at: new Date(Date.now() - 60_000).toISOString(),
        created_at: new Date().toISOString(),
        last_review_at: null,
      });
    });

    const evtId = `evt-${crypto.randomUUID()}`;
    const r1 = await submitVocabLoopReview(vUser, {
      cardId,
      rating: 4,
      exerciseLevel: 1,
      responseMs: 1200,
      usedHint: false,
      reviewEventId: evtId,
    });
    expect(r1?.xpAwarded).toBeGreaterThan(0);
    // Stale 18-day streak MUST reset to 1 (NOT stay 15!)
    expect(readStore().profiles.find((p) => p.id === vUser)?.streak_count).toBe(1);

    // Retry same reviewEventId -> idempotent 0 XP
    const r1Dup = await submitVocabLoopReview(vUser, {
      cardId,
      rating: 4,
      exerciseLevel: 1,
      responseMs: 1200,
      usedHint: false,
      reviewEventId: evtId,
    });
    expect(r1Dup?.idempotent).toBe(true);
    expect(r1Dup?.xpAwarded).toBe(0);

    // Immediate non-due review with new eventId -> 0 XP (no farming!)
    const r2 = await submitVocabLoopReview(vUser, {
      cardId,
      rating: 4,
      exerciseLevel: 1,
      responseMs: 1200,
      usedHint: false,
      reviewEventId: `evt-${crypto.randomUUID()}`,
    });
    expect(r2?.xpAwarded).toBe(0);
    expect(
      isVocabCardDueForXp(
        { last_review_at: new Date().toISOString(), next_review_at: new Date(Date.now() + 86_400_000).toISOString() },
        new Date()
      )
    ).toBe(false);
    expect(
      scheduleVocabLoopCard(readStore().flashcards.find((c) => c.id === cardId)!, {
        rating: 4,
        exerciseLevel: 1,
        enforceDueXp: true,
      }).xp_delta
    ).toBe(0);
  });

  it("MASTER-042, MASTER-045, MASTER-046, MASTER-047 & MASTER-048: lazy StudyWithMe, proxy skips non-admin API getUser, Sentry event-only error synthesis & CI hardening", async () => {
    // MASTER-042: StudyWithMe has no top-level static supabase client import
    const swmSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/study-with-me-widget.tsx"),
      "utf-8"
    );
    expect(swmSrc).not.toMatch(/^import .*from "@\/lib\/supabase\/client"/m);
    expect(swmSrc).toContain('import("@/lib/supabase/client")');

    // MASTER-045: updateSession skips duplicate getUser() on non-admin /api/*
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_test");
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    const apiReq = new NextRequest("https://onielts.vn/api/profile", {
      headers: { cookie: "sb-example-auth-token=fake" },
    });
    const apiRes = await updateSession(apiReq);
    expect(apiRes.status).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();

    // MASTER-046: logErrorAsync without Error instance synthesizes Error and posts Sentry envelope
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VITEST", "");
    vi.stubEnv("SENTRY_DSN", "https://publickey@o123.ingest.sentry.io/456");
    await logErrorAsync("daily_exam.schedule_unavailable", undefined, { code: "57014" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String((fetchSpy.mock.calls as unknown[][])[0]?.[0])).toContain(
      "ingest.sentry.io/api/456/envelope"
    );

    // MASTER-048 / 087: normalizeUnknownError handles null/string safely & filters extension noise
    expect(normalizeUnknownError(null).name).toBe("NonError");
    expect(normalizeUnknownError("boom").message).toBe("boom");
    expect(isNoiseRejection(new Error("ResizeObserver loop limit exceeded"))).toBe(true);
    expect(isNoiseRejection(new Error("TypeError: Cannot read properties of undefined"))).toBe(false);

    // MASTER-047: deploy workflow gated on CI workflow_run & pinned CLI; migrate enforces TLS
    const deployYml = fs.readFileSync(
      path.resolve(process.cwd(), ".github/workflows/deploy-vercel.yml"),
      "utf-8"
    );
    expect(deployYml).toContain("workflow_run:");
    expect(deployYml).not.toContain("vercel@latest");
    const migrateScript = fs.readFileSync(
      path.resolve(process.cwd(), "scripts/apply-supabase-migrations.mjs"),
      "utf-8"
    );
    expect(migrateScript).toContain("rejectUnauthorized: !allowInsecureSsl");
  });

  it("MASTER-052, MASTER-053, MASTER-055 & MASTER-060: DSAR export/delete, non-existent dynamic routes return false, and server GA4 MP honors consent + SHA-256 parity", async () => {
    // MASTER-053: Create temporary learner -> Export JSON -> Delete account
    const dsarUser = `dsar-${crypto.randomUUID()}`;
    updateStore((store) => {
      store.profiles.push({
        id: dsarUser,
        email: `${dsarUser}@example.invalid`,
        full_name: "DSAR User",
        role: "learner",
        locale: "vi",
        email_verified: true,
        target_band: 7.0,
        current_band: 6.0,
        streak_count: 2,
        premium_expires_at: null,
        referral_code: "DSAR01",
        created_at: new Date().toISOString(),
      });
      store.orders.push({
        id: `ord-${dsarUser}`,
        user_id: dsarUser,
        plan_id: store.pricing_plans[0].id,
        plan_slug: store.pricing_plans[0].slug,
        duration_months: 1,
        order_code: 98989811,
        provider: "payos",
        amount_vnd: 99000,
        discount_vnd: 0,
        promo_code: null,
        status: "paid",
        created_at: new Date().toISOString(),
      });
    });

    mockCookieState.demoUserId = dsarUser;
    const expRes = await exportDsar(new Request("http://localhost:3000/api/profile/export"));
    expect(expRes.status).toBe(200);
    const expBody = (await expRes.json()) as { userId: string; orders: unknown[] };
    expect(expBody.userId).toBe(dsarUser);
    expect(expBody.orders).toHaveLength(1);

    const delRes = await deleteOwnProfile(
      new Request("http://localhost:3000/api/profile", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          host: "localhost:3000",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ confirm: "DELETE" }),
      })
    );
    expect(delRes.status).toBe(200);
    expect(readStore().profiles.some((p) => p.id === dsarUser)).toBe(false);
    // Accounting order row retained anonymized
    const anonOrder = readStore().orders.find((o) => o.id === `ord-${dsarUser}`);
    expect(anonOrder?.user_id).toBe("deleted-user");

    // MASTER-055: Pre-stream dynamic route existence check
    expect(await checkPublicDynamicRouteExists("/blog/non-existent-slug-999")).toBe(false);
    expect(await checkPublicDynamicRouteExists("/writing/non-existent-slug-999")).toBe(false);
    expect(await checkPublicDynamicRouteExists("/speaking/non-existent-slug-999")).toBe(false);
    expect(await checkPublicDynamicRouteExists("/videos/non-existent-slug-999")).toBe(false);
    expect(await checkPublicDynamicRouteExists("/legal/non-existent-slug-999")).toBe(false);
    expect(await checkPublicDynamicRouteExists("/legal/privacy")).toBe(true);

    // MASTER-052 + MASTER-060: Server GA4 MP never fires without consent & uses purchase:<orderId> SHA-256
    const mpDenied = await sendServerSideGa4Purchase({
      orderId: "ord-123",
      orderCode: 123,
      amountVnd: 99000,
      durationMonths: 1,
      analyticsConsentGranted: false,
    });
    expect(mpDenied.sent).toBe(false);
    expect(mpDenied.reason).toBe("consent_not_granted");

    const expectedHash = crypto
      .createHash("sha256")
      .update("purchase:ord-123")
      .digest("hex")
      .slice(0, 32);
    expect(buildGa4PurchaseTransactionId("ord-123")).toBe(expectedHash);
  });

  it("MASTER-043: vercel.json pins single Vercel Hobby region to hnd1 (matching Tokyo ap-northeast-1 Supabase DB)", () => {
    const vercelConfig = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "vercel.json"), "utf-8")
    ) as { regions?: string[]; crons?: Array<{ path: string; schedule: string }> };
    expect(vercelConfig.regions).toEqual(["hnd1"]);
    expect(vercelConfig.crons?.length).toBeLessThanOrEqual(1);
  });
});
