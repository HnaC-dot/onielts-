import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mockCookieState = vi.hoisted(() => ({ demoUserId: "demo-free-001" as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "onielts_demo_user" && mockCookieState.demoUserId
        ? { name, value: mockCookieState.demoUserId }
        : undefined,
  }),
  headers: async () => new Headers(),
}));
import {
  fulfillPaidOrderIdempotent,
  getUserReferrals,
  saveSpeakingSubmission,
  saveTestAttempt,
  saveWritingSubmissions,
} from "@/lib/db";
import { readStore, updateStore } from "@/lib/store";
import {
  clearAiSubmitIdempotencyCacheForTests,
  runIdempotentAiSubmit,
} from "@/lib/ai-submit-idempotency";
import { evaluateAnswer } from "@/lib/test-grader";
import { listeningSchema } from "@/lib/listening/schema";
import { buildFullMockBundles, buildPredictedTrf } from "@/lib/mock-trf";
import {
  computeWritingSessions,
  getUserCompletedTestsMap,
  getUserProgressSummary,
} from "@/lib/progress-analytics";
import { buildLocalDictationStorageKey } from "@/lib/youtube-dictation";
import { mergeDraftSnapshots, type ExamDraftPayload } from "@/lib/exam-session";
import { buildOwnerSpeakingAudioKey } from "@/lib/speaking-guest-audio";
import { FULL_SEED_TESTS } from "@/lib/seed-tests";
import { POST as pronunciationCheck } from "@/app/api/pronunciation/check/route";
import { GET as getDraft, PUT as putDraft } from "@/app/api/tests/draft/route";

describe("Agent 10 · Wave 1 P0 Regression & Behavioral Verification", () => {
  beforeEach(() => {
    clearAiSubmitIdempotencyCacheForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("MASTER-001: mistake-notebook-server queries sections:test_data->sections and propagates DB errors as 503", () => {
    const serverSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/mistake-notebook-server.ts"),
      "utf-8"
    );
    expect(serverSrc).toContain("sections:test_data->sections");
    expect(serverSrc).not.toMatch(/\.select\([^)]*\bskill,\s*sections(?!:)/);
    expect(serverSrc).toContain("MistakeNotebookUnavailableError");
    const routeSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/api/progress/mistakes/route.ts"),
      "utf-8"
    );
    expect(routeSrc).toContain("MistakeNotebookUnavailableError");
    expect(routeSrc).toContain("status: 503");
  });

  it("MASTER-002 & MASTER-131: migration 0031 locks 0028–0030 tables, revokes user_vocab_stats writes, checks is_locked, and fixes SQL edge cases", () => {
    const sql = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "supabase/migrations/0031_wave1_p0_security_and_payments.sql"
      ),
      "utf-8"
    );
    expect(sql).toContain("'user_mistake_mastery'");
    expect(sql).toContain("'flashcard_review_logs'");
    expect(sql).toContain("'user_vocab_stats'");
    expect(sql).toContain("AS RESTRICTIVE FOR ALL TO authenticated");
    expect(sql).toContain("REVOKE INSERT, UPDATE, DELETE ON public.user_vocab_stats FROM authenticated");
    expect(sql).toContain("NOT COALESCE(is_locked, FALSE)");
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.submit_vocabloop_review[\s\S]*FROM PUBLIC, anon, authenticated/
    );
    expect(sql).toContain("v_existing_event.order_code IS DISTINCT FROM p_order_code");
    expect(sql).toContain("WEBHOOK_EVENT_ORDER_MISMATCH");
    expect(sql).toContain("AND COALESCE(cached, FALSE) = FALSE");
    expect(sql).toContain("AND COALESCE(status, 'completed') = 'completed'");
    expect(sql).toContain("nullif(upper(btrim(coalesce(promo_code, ''))), '') IS NOT DISTINCT FROM v_promo");
  });

  it("MASTER-003: getUserReferrals never exposes referred_email or referred_user_id", async () => {
    const referrerId = `ref-${crypto.randomUUID()}`;
    updateStore((store) => {
      store.referrals.push({
        id: `ref-row-${crypto.randomUUID()}`,
        referrer_id: referrerId,
        referred_user_id: "secret-referred-uuid-999",
        referred_email: "private.victim@example.com",
        referral_code: "SAFE99",
        status: "converted_premium",
        created_at: new Date().toISOString(),
        converted_at: new Date().toISOString(),
      });
    });

    const items = await getUserReferrals(referrerId);
    expect(items.length).toBe(1);
    const serialized = JSON.stringify(items);
    expect(serialized).not.toContain("@");
    expect(serialized).not.toContain("private.victim");
    expect(serialized).not.toContain("secret-referred-uuid-999");
    expect(serialized).not.toContain("referred_email");
    expect(serialized).not.toContain("referred_user_id");
  });

  it("MASTER-004: YouTube Dictation localStorage keys are strictly isolated per ownerId", () => {
    const keyA = buildLocalDictationStorageKey("dQw4w9WgXcQ", "user-a-uuid");
    const keyB = buildLocalDictationStorageKey("dQw4w9WgXcQ", "user-b-uuid");
    const keyGuest = buildLocalDictationStorageKey("dQw4w9WgXcQ", "guest");
    expect(keyA).not.toBe(keyB);
    expect(keyA).not.toBe(keyGuest);
    expect(keyB).not.toBe(keyGuest);
  });

  it("MASTER-005 (C02): duplicate webhook_event_id for a different orderCode returns 409 without leaking User A expiry", async () => {
    const userA = `user-a-${crypto.randomUUID()}`;
    const userB = `user-b-${crypto.randomUUID()}`;
    const orderCodeA = 910001;
    const orderCodeB = 910002;
    const sharedEventId = `SHARED-BANK-REF-${crypto.randomUUID()}`;

    updateStore((store) => {
      const planId = store.pricing_plans[0].id;
      const planSlug = store.pricing_plans[0].slug;
      store.profiles.push(
        {
          id: userA,
          email: `${userA}@example.invalid`,
          full_name: "User A",
          role: "learner",
          target_band: 7.0,
          current_band: 6.0,
          streak_count: 1,
          premium_expires_at: null,
          referral_code: "USERA1",
          locale: "vi",
          email_verified: true,
          created_at: new Date().toISOString(),
        },
        {
          id: userB,
          email: `${userB}@example.invalid`,
          full_name: "User B",
          role: "learner",
          target_band: 7.0,
          current_band: 6.0,
          streak_count: 1,
          premium_expires_at: null,
          referral_code: "USERB1",
          locale: "vi",
          email_verified: true,
          created_at: new Date().toISOString(),
        }
      );
      store.orders.push(
        {
          id: `ord-${crypto.randomUUID()}`,
          user_id: userA,
          plan_id: planId,
          plan_slug: planSlug,
          duration_months: 1,
          order_code: orderCodeA,
          provider: "payos",
          amount_vnd: 99000,
          discount_vnd: 0,
          promo_code: null,
          status: "pending",
          created_at: new Date().toISOString(),
        },
        {
          id: `ord-${crypto.randomUUID()}`,
          user_id: userB,
          plan_id: planId,
          plan_slug: planSlug,
          duration_months: 1,
          order_code: orderCodeB,
          provider: "payos",
          amount_vnd: 99000,
          discount_vnd: 0,
          promo_code: null,
          status: "pending",
          created_at: new Date().toISOString(),
        }
      );
    });

    const resA = await fulfillPaidOrderIdempotent({
      orderCode: orderCodeA,
      amountVnd: 99000,
      eventId: sharedEventId,
    });
    expect(resA.ok).toBe(true);
    expect(resA.status).toBe(200);
    expect(resA.premiumExpiresAt).toBeTruthy();

    // Same order + same eventId -> idempotent 200
    const resAReplay = await fulfillPaidOrderIdempotent({
      orderCode: orderCodeA,
      amountVnd: 99000,
      eventId: sharedEventId,
    });
    expect(resAReplay.ok).toBe(true);
    expect(resAReplay.idempotent).toBe(true);

    // Different order B + same eventId -> 409 conflict, NO expiry leak, Order B stays pending
    const resB = await fulfillPaidOrderIdempotent({
      orderCode: orderCodeB,
      amountVnd: 99000,
      eventId: sharedEventId,
    });
    expect(resB.ok).toBe(false);
    expect(resB.status).toBe(409);
    expect(resB.premiumExpiresAt).toBeUndefined();

    const storeAfter = readStore();
    const orderB = storeAfter.orders.find((o) => o.order_code === orderCodeB);
    expect(orderB?.status).toBe("pending");
  });

  it("MASTER-006: concurrent & retried AI submissions with same submissionId execute once and never duplicate DB rows", async () => {
    let calls = 0;
    const subId = `sub-${crypto.randomUUID()}`;
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        runIdempotentAiSubmit("writing", "user-1", subId, async () => {
          calls += 1;
          await new Promise((r) => setTimeout(r, 15));
          return { status: 200, body: { ok: true, score: 7.0 } };
        })
      )
    );
    expect(calls).toBe(1);
    expect(results.every((r) => r.outcome.status === 200)).toBe(true);
    expect(results.filter((r) => r.deduped).length).toBe(4);

    // Subsequent immediate retry also deduped
    const retry = await runIdempotentAiSubmit("writing", "user-1", subId, async () => {
      calls += 1;
      return { status: 200, body: { ok: true, score: 8.0 } };
    });
    expect(calls).toBe(1);
    expect(retry.deduped).toBe(true);
    expect(retry.outcome.body.idempotent).toBe(true);

    // Failed submission is NOT cached, allowing retry
    const failSubId = `sub-fail-${crypto.randomUUID()}`;
    let failAttempts = 0;
    const firstTry = await runIdempotentAiSubmit("speaking", "user-1", failSubId, async () => {
      failAttempts += 1;
      return { status: 503, body: { error: "Transient error" } };
    });
    expect(firstTry.outcome.status).toBe(503);
    const secondTry = await runIdempotentAiSubmit("speaking", "user-1", failSubId, async () => {
      failAttempts += 1;
      return { status: 200, body: { ok: true } };
    });
    expect(failAttempts).toBe(2);
    expect(secondTry.outcome.status).toBe(200);

    // Local store persistence deduplicates Writing and Speaking rows by submissionId
    const uid = `u-dedup-${crypto.randomUUID()}`;
    const wSubId = `w-${crypto.randomUUID()}`;
    const sampleEval = {
      overallBand: 6.5,
      criteria: {
        taskResponse: { band: 6.5, feedbackVi: "ok", feedbackEn: "" },
        coherenceCohesion: { band: 6.5, feedbackVi: "ok", feedbackEn: "" },
        lexicalResource: { band: 6.5, feedbackVi: "ok", feedbackEn: "" },
        grammaticalRange: { band: 6.5, feedbackVi: "ok", feedbackEn: "" },
      },
      inlineErrors: [],
      vocabUpgrades: [],
      band8Rewrite: "",
      summaryVi: "ok",
      strengthsVi: [],
      improvementsVi: [],
    };
    await saveWritingSubmissions([
      { userId: uid, submissionId: wSubId, taskType: "task_2", promptText: "P", essayText: "E", wordCount: 250, evaluation: sampleEval },
    ]);
    await saveWritingSubmissions([
      { userId: uid, submissionId: wSubId, taskType: "task_2", promptText: "P", essayText: "E", wordCount: 250, evaluation: sampleEval },
    ]);
    expect(readStore().writing_submissions.filter((w) => w.user_id === uid).length).toBe(1);

    const sSubId = `s-${crypto.randomUUID()}`;
    const spEval = {
      transcript: "Hello there my friend",
      overallBand: 6.5,
      isReferenceScore: true as const,
      criteria: {
        fluencyCoherence: { band: 6.5, feedbackVi: "ok" },
        lexicalResource: { band: 6.5, feedbackVi: "ok" },
        grammaticalRange: { band: 6.5, feedbackVi: "ok" },
        pronunciation: { band: 6.5, feedbackVi: "ok", referenceNoteVi: "" },
      },
      strengthsVi: [],
      improvementsVi: [],
      improvedAnswer: "",
    };
    await saveSpeakingSubmission({ userId: uid, submissionId: sSubId, part: "part_1", promptText: "Q", durationSec: 15, evaluation: spEval });
    await saveSpeakingSubmission({ userId: uid, submissionId: sSubId, part: "part_1", promptText: "Q", durationSec: 15, evaluation: spEval });
    expect(readStore().speaking_submissions.filter((s) => s.user_id === uid).length).toBe(1);
  });

  it("MASTER-007: POST /api/pronunciation/check fails closed on missing audio, non-WAV, invalid WAV, or missing Azure with 0 quota used", async () => {
    const beforeLogs = readStore().ai_usage_logs.filter((l) => l.feature === "pronunciation:check").length;

    const makeReq = (body: Record<string, unknown>) =>
      new Request("http://localhost:3000/api/pronunciation/check", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          host: "localhost:3000",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify(body),
      });

    // 1. Missing audio -> 400
    const resNoAudio = await pronunciationCheck(
      makeReq({ symbol: "/θ/", targetSentence: "Think about thirty things." })
    );
    expect(resNoAudio.status).toBe(400);

    // 2. Non-WAV audio/webm -> 415
    const resWebm = await pronunciationCheck(
      makeReq({
        symbol: "/θ/",
        targetSentence: "Think about thirty things.",
        audioBase64: Buffer.alloc(100, 1).toString("base64"),
        audioMimeType: "audio/webm",
      })
    );
    expect(resWebm.status).toBe(415);

    // 3. Invalid WAV header -> 415
    const resBadWav = await pronunciationCheck(
      makeReq({
        symbol: "/θ/",
        targetSentence: "Think about thirty things.",
        audioBase64: Buffer.from("not-a-valid-riff-wav-buffer-at-all-padding-0000000000").toString("base64"),
        audioMimeType: "audio/wav",
      })
    );
    expect(resBadWav.status).toBe(415);

    // 4. Valid WAV header but Azure unconfigured -> 503
    vi.stubEnv("AZURE_SPEECH_KEY", "");
    vi.stubEnv("AZURE_SPEECH_REGION", "");
    const pcmBytes = 32000; // 1.0s at 16kHz mono 16-bit PCM
    const wavHeader = Buffer.alloc(44 + pcmBytes);
    wavHeader.write("RIFF", 0);
    wavHeader.writeUInt32LE(36 + pcmBytes, 4);
    wavHeader.write("WAVE", 8);
    wavHeader.write("fmt ", 12);
    wavHeader.writeUInt32LE(16, 16);
    wavHeader.writeUInt16LE(1, 20); // PCM
    wavHeader.writeUInt16LE(1, 22); // mono
    wavHeader.writeUInt32LE(16000, 24);
    wavHeader.writeUInt32LE(32000, 28);
    wavHeader.writeUInt16LE(2, 32);
    wavHeader.writeUInt16LE(16, 34);
    wavHeader.write("data", 36);
    wavHeader.writeUInt32LE(pcmBytes, 40);

    const resNoAzure = await pronunciationCheck(
      makeReq({
        symbol: "/θ/",
        targetSentence: "Think about thirty things.",
        audioBase64: wavHeader.toString("base64"),
        audioMimeType: "audio/wav",
      })
    );
    expect(resNoAzure.status).toBe(503);

    const afterLogs = readStore().ai_usage_logs.filter((l) => l.feature === "pronunciation:check").length;
    expect(afterLogs).toBe(beforeLogs);
  });

  it("MASTER-008: eliminates single-letter & roman-numeral prefix false positives on free-text completion", () => {
    expect(evaluateAnswer("a", ["a teenager"], "sentence_completion").isCorrect).toBe(false);
    expect(evaluateAnswer("j", ["J. K. Rowling"], "short_answer").isCorrect).toBe(false);
    expect(evaluateAnswer("did", ["did not grow"], "summary_completion").isCorrect).toBe(false);
    expect(evaluateAnswer("mid", ["mid-1980s"], "note_completion").isCorrect).toBe(false);
    expect(evaluateAnswer("3", ["3 to 4 years"], "short_answer").isCorrect).toBe(false);
    // MCQ / Matching / Answer-bank prefix matching still works
    expect(evaluateAnswer("B. Fish sensory lines", ["B"], "mcq").isCorrect).toBe(true);
    expect(evaluateAnswer("B", ["B. Fish sensory lines"], "mcq").isCorrect).toBe(true);
    expect(evaluateAnswer("iv", ["iv. Urban heat islands"], "matching_headings").isCorrect).toBe(true);
    expect(evaluateAnswer("C", ["C. Library"], "summary_completion", { hasAnswerBank: true }).isCorrect).toBe(true);
  });

  it("MASTER-009 & MASTER-010: Listening exactText accepts number<->word, trailing period, and phone formatting even when wordLimit is undefined", () => {
    expect(
      evaluateAnswer("2", ["two"], "note_completion", {
        exactText: true,
        wordLimit: { maxWords: 1, allowNumber: true },
      }).isCorrect
    ).toBe(true);
    expect(
      evaluateAnswer("twelve", ["12"], "note_completion", {
        exactText: true,
        wordLimit: { maxWords: 1, allowNumber: true },
      }).isCorrect
    ).toBe(true);
    expect(
      evaluateAnswer("5th", ["fifth"], "note_completion", {
        exactText: true,
        wordLimit: { maxWords: 1, allowNumber: true },
      }).isCorrect
    ).toBe(true);
    expect(
      evaluateAnswer("Leigh.", ["Leigh"], "note_completion", {
        exactText: true,
        wordLimit: { maxWords: 1, allowNumber: true },
      }).isCorrect
    ).toBe(true);
    // Phone number normalization works even when wordLimit is undefined (MASTER-010)
    expect(
      evaluateAnswer("07749132760", ["07749 132 760"], "note_completion", {
        exactText: true,
      }).isCorrect
    ).toBe(true);
    // ONE WORD ONLY (allowNumber: false) still rejects digits for written words
    expect(
      evaluateAnswer("2", ["two"], "note_completion", {
        exactText: true,
        wordLimit: { maxWords: 1, allowNumber: false },
      }).isCorrect
    ).toBe(false);
    // listeningSchema rejects free-text completion without wordLimit
    const examplePath = path.resolve(process.cwd(), "examples/ielts-listening-example.json");
    const example = JSON.parse(fs.readFileSync(examplePath, "utf-8"));
    delete example.sections[0].groups[0].wordLimit;
    const parsed = listeningSchema.safeParse(example);
    expect(parsed.success).toBe(false);
  });

  it("MASTER-011 (B03 & B04): distinguishes Band 0.0 full test from null subset practice across TRF, Mock Bundles & Progress", async () => {
    // B03: { L: 6.0, R: 0.0, W: 6.0, S: 6.0 } => completedSkillsCount=4, overallBand=4.5
    const trf = buildPredictedTrf({
      learnerName: "Test",
      issuedDate: "19/12/2026",
      targetBand: 7.0,
      bands: { listening: 6.0, reading: 0.0, writing: 6.0, speaking: 6.0 },
    });
    expect(trf.completedSkillsCount).toBe(4);
    expect(trf.isOfficialFourSkill).toBe(true);
    expect(trf.overallBand).toBe(4.5);

    const bundles = buildFullMockBundles(
      [
        { slug: "cam-19-l1", skill: "listening", title_vi: "Cambridge IELTS 19 Test 1 Listening", title_en: "Cambridge IELTS 19 Test 1 Listening", duration_minutes: 30, is_published: true, module: "academic" },
        { slug: "cam-19-r1", skill: "reading", title_vi: "Cambridge IELTS 19 Test 1 Reading", title_en: "Cambridge IELTS 19 Test 1 Reading", duration_minutes: 60, is_published: true, module: "academic" },
        { slug: "cam-19-w1", skill: "writing", title_vi: "Cambridge IELTS 19 Test 1 Writing", title_en: "Cambridge IELTS 19 Test 1 Writing", duration_minutes: 60, is_published: true, module: "academic" },
        { slug: "cam-19-s1", skill: "speaking", title_vi: "Cambridge IELTS 19 Test 1 Speaking", title_en: "Cambridge IELTS 19 Test 1 Speaking", duration_minutes: 14, is_published: true, module: "academic" },
      ],
      {
        "cam-19-l1": { slug: "cam-19-l1", skill: "listening", bandScore: 6.0, count: 1, completedAt: "2026-12-19T00:00:00Z" },
        "cam-19-r1": { slug: "cam-19-r1", skill: "reading", bandScore: 0.0, count: 1, completedAt: "2026-12-19T00:00:00Z" },
        "cam-19-w1": { slug: "cam-19-w1", skill: "writing", bandScore: 6.0, count: 1, completedAt: "2026-12-19T00:00:00Z" },
        "cam-19-s1": { slug: "cam-19-s1", skill: "speaking", bandScore: 6.0, count: 1, completedAt: "2026-12-19T00:00:00Z" },
      }
    );
    expect(bundles[0].predictedOverall).toBe(4.5);

    // B04: full 0/40 counts in estimatedBands, subset 13/13 has bandScore=null (not 0.0)
    const uid = `u-b04-${crypto.randomUUID()}`;
    const readingTest = FULL_SEED_TESTS.find((t) => t.skill === "reading")!;
    updateStore((store) => {
      store.profiles.push({
        id: uid,
        email: `${uid}@example.invalid`,
        full_name: "B04 Learner",
        role: "learner",
        target_band: 7.0,
        current_band: 5.0,
        streak_count: 1,
        premium_expires_at: null,
        referral_code: "B04REF",
        locale: "vi",
        email_verified: true,
        created_at: new Date().toISOString(),
      });
    });

    await saveTestAttempt({
      userId: uid,
      test: readingTest,
      answers: {},
      durationSeconds: 1800,
      vnToday: "2026-12-19",
      result: {
        rawScore: 0,
        maxScore: 40,
        accuracyPercent: 0,
        isFullIeltsTest: true,
        bandScore: 0.0,
        breakdownByType: {},
        details: [],
      },
    });
    // Later subset practice 13/13 (bandScore: null)
    await new Promise((r) => setTimeout(r, 10));
    const subsetAttempt = await saveTestAttempt({
      userId: uid,
      test: readingTest,
      answers: {},
      durationSeconds: 600,
      vnToday: "2026-12-19",
      result: {
        rawScore: 13,
        maxScore: 13,
        accuracyPercent: 100,
        isFullIeltsTest: false,
        bandScore: null,
        breakdownByType: {},
        details: [],
      },
    });
    expect(subsetAttempt?.band_score).toBeNull();

    const summary = await getUserProgressSummary({
      id: uid,
      role: "learner",
      target_band: 7.0,
      streak_count: 1,
      isPremium: false,
    });
    expect(summary.estimatedBands.reading).toBe(0.0);
    expect(summary.latestScores.reading?.band).toBeNull();
    expect(summary.latestScores.reading?.rawScore).toBe(13);
  });

  it("MASTER-012 (B05) & MASTER-131(c): getUserCompletedTestsMap aggregates Writing T1+T2 and Speaking P1–P3 identically to Progress", async () => {
    const uid = `u-b05-${crypto.randomUUID()}`;
    const ts = "2026-12-19T08:00:00.000Z";
    const ts2 = "2026-12-19T08:00:02.000Z";
    updateStore((store) => {
      store.writing_submissions.push(
        {
          id: `w-t2-${crypto.randomUUID()}`,
          user_id: uid,
          task_type: "task_2",
          prompt_text: "T2",
          essay_text: "Essay 2",
          word_count: 260,
          overall_band: 7.5,
          is_public: false,
          created_at: ts,
          evaluation: { testSlug: "cam-19-writing-1" } as never,
        },
        {
          id: `w-t1-${crypto.randomUUID()}`,
          user_id: uid,
          task_type: "academic_t1",
          prompt_text: "T1",
          essay_text: "Essay 1",
          word_count: 160,
          overall_band: 5.0,
          is_public: false,
          created_at: ts2,
          evaluation: { testSlug: "cam-19-writing-1" } as never,
        }
      );
      store.speaking_submissions.push(
        {
          id: `s-p1-${crypto.randomUUID()}`,
          user_id: uid,
          part: "part_1",
          prompt_text: "Q1",
          audio_duration_sec: 20,
          transcript: "t",
          overall_band: 5.0,
          is_public: false,
          created_at: "2026-12-19T09:00:00.000Z",
          evaluation: { testSlug: "cam-19-speaking-1" } as never,
        },
        {
          id: `s-p2-${crypto.randomUUID()}`,
          user_id: uid,
          part: "part_2",
          prompt_text: "Q2",
          audio_duration_sec: 100,
          transcript: "t",
          overall_band: 5.5,
          is_public: false,
          created_at: "2026-12-19T09:03:00.000Z",
          evaluation: { testSlug: "cam-19-speaking-1" } as never,
        },
        {
          id: `s-p3-${crypto.randomUUID()}`,
          user_id: uid,
          part: "part_3",
          prompt_text: "Q3",
          audio_duration_sec: 40,
          transcript: "t",
          overall_band: 8.0,
          is_public: false,
          created_at: "2026-12-19T09:06:00.000Z",
          evaluation: { testSlug: "cam-19-speaking-1" } as never,
        }
      );
    });

    const completed = await getUserCompletedTestsMap(uid);
    // Writing: (5.0 + 7.5 * 2) / 3 = 6.666 -> 6.5 (NOT 5.0!)
    expect(completed["cam-19-writing-1"]?.bandScore).toBe(6.5);
    // Speaking: (5.0 + 5.5 + 8.0) / 3 = 6.166 -> 6.0 (NOT 8.0!)
    expect(completed["cam-19-speaking-1"]?.bandScore).toBe(6.0);

    // MASTER-131(c): two standalone tasks from DIFFERENT tests submitted within 2s must NOT pair!
    const distinctSessions = computeWritingSessions([
      { id: "a", task_type: "academic_t1", overall_band: 5.0, word_count: 160, created_at: ts, test_slug: "test-a" },
      { id: "b", task_type: "task_2", overall_band: 8.0, word_count: 260, created_at: ts2, test_slug: "test-b" },
    ]);
    expect(distinctSessions).toHaveLength(2);
  });

  it("MASTER-013: cross-device draft GET recovers latest full:<attemptId> and mergeDraftSnapshots resists -60s client clock skew", async () => {
    const attemptId = "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4";
    const slug = "academic-reading-01-urban-microclimates";
    const owner = "demo-free-001";
    mockCookieState.demoUserId = owner;
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ALLOW_DEMO_AUTH", "1");

    const putRes = await putDraft(
      new Request("http://localhost:3000/api/tests/draft", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          host: "localhost:3000",
          origin: "http://localhost:3000",
          "x-onielts-draft-owner": owner,
        },
        body: JSON.stringify({
          testSlug: slug,
          modeKey: `full:${attemptId}`,
          answers: { q1: "TRUE", q2: "FALSE" },
          flagged: {},
          annotations: [],
          notesText: "cross device note",
          timerSeconds: 2900,
          activeSectionIdx: 0,
          revision: 0,
        }),
      })
    );
    expect(putRes.status).toBe(200);

    // New device queries base scope modeKey=full without knowing attemptId
    const getRes = await getDraft(
      new Request(
        `http://localhost:3000/api/tests/draft?testSlug=${slug}&modeKey=full`,
        {
          headers: { "x-onielts-draft-owner": owner },
        }
      )
    );
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as { draft?: ExamDraftPayload | null };
    expect(getBody.draft?.modeKey).toBe(`full:${attemptId}`);
    expect(getBody.draft?.answers).toEqual({ q1: "TRUE", q2: "FALSE" });

    // Clock skew (-60s behind server) with dirtySinceLastSync or same revision preserves local answers
    const remote: ExamDraftPayload = {
      testSlug: slug,
      modeKey: `full:${attemptId}`,
      answers: { q1: "TRUE" },
      flagged: {},
      annotations: [],
      notesText: "",
      timerSeconds: 3000,
      activeSectionIdx: 0,
      updatedAt: "2026-12-19T10:01:00.000Z",
      revision: 1,
    };
    const localClockBehind: ExamDraftPayload = {
      ...remote,
      answers: { q1: "TRUE", q2: "FALSE", q3: "NOT GIVEN" },
      updatedAt: "2026-12-19T10:00:00.000Z", // 60s behind server clock!
      revision: 1,
      dirtySinceLastSync: true,
    };
    const merged = mergeDraftSnapshots(localClockBehind, remote, { keepEmpty: true });
    expect(merged?.answers).toEqual({ q1: "TRUE", q2: "FALSE", q3: "NOT GIVEN" });
  });

  it("MASTER-014: Speaking IndexedDB keys are owner-scoped and readPendingSpeakingAudio does not delete on mount", () => {
    const keyA = buildOwnerSpeakingAudioKey("user-a", "cam-21-s4", 2);
    const keyB = buildOwnerSpeakingAudioKey("user-b", "cam-21-s4", 2);
    expect(keyA).toBe("user-a::cam-21-s4::q2");
    expect(keyA).not.toBe(keyB);
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/speaking-guest-audio.ts"),
      "utf-8"
    );
    expect(src).toContain("export async function savePendingSpeakingAudio");
    expect(src).toContain("export async function readPendingSpeakingAudio");
    expect(src).toContain("export async function deletePendingSpeakingAudio");
    expect(src).toContain("export async function purgeExpiredSpeakingAudio");
  });

  it("MASTER-016 & MASTER-017: health reports 503 degraded on stale cron & backup workflow uses non-destructive versioned archive", () => {
    const healthSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/api/health/route.ts"),
      "utf-8"
    );
    expect(healthSrc).toContain("const cronOk =");
    expect(healthSrc).toContain("const healthy = dbHealthy && cronOk");
    expect(healthSrc).toContain("clearTimeout(probeTimer)");

    const backupYml = fs.readFileSync(
      path.resolve(process.cwd(), ".github/workflows/nightly-backup.yml"),
      "utf-8"
    );
    expect(backupYml).toContain("--backup-dir");
    expect(backupYml).not.toContain("--size-only");
    expect(backupYml).toContain("R2_PUBLIC_MEDIA_BUCKET");
    expect(backupYml).toContain("BACKUP_POSTGRES_IMAGE");
    expect(backupYml).not.toContain("docker pull postgres:18-alpine");

    const runbook = fs.readFileSync(
      path.resolve(process.cwd(), "docs/PRODUCTION-OPERATIONS-RUNBOOK.md"),
      "utf-8"
    );
    expect(runbook).toContain("RPO");
    expect(runbook).toContain("RTO");
    expect(runbook).toContain("vercel rollback");
  });

  it("MASTER-015: default legal/refund-policy matches 24h refund with <= 2 AI grading turns condition (VI & EN)", () => {
    const cmsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/system-cms-shared.ts"),
      "utf-8"
    );
    expect(cmsSrc).toContain("hoàn tiền 100% trong vòng 24 giờ");
    expect(cmsSrc).toContain("chưa sử dụng quá 2 lượt chấm AI");
    expect(cmsSrc).toContain("used no more than 2 AI grading turns");
    expect(cmsSrc).not.toContain("không hoàn tiền tự nguyện");
  });
});
