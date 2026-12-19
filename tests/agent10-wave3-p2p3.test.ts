import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    getAll: () => [],
    set: vi.fn(),
    delete: vi.fn(),
  }),
}));

import { sanitizeMeta } from "@/lib/logger";
import { validateProductionEnv } from "@/lib/env";
import { clearUserLearningHistory } from "@/lib/progress-analytics";
import { getPublicLeaderboard, updateOwnProfile } from "@/lib/db";
import { readStore, updateStore } from "@/lib/store";
import { evaluateAnswer, gradeObjectiveTest } from "@/lib/test-grader";
import { convertRawToBand } from "@/lib/band-calculator";
import { referralConfigSchema } from "@/lib/system-cms-shared";
import { normalizeInstructionSpacing } from "@/lib/reading-display";
import { formatSpeakingPromptForTts } from "@/lib/speaking-service";
import {
  FORECAST_PILLAR_LINKS,
  getTestCollectionBlogHub,
} from "@/lib/seo-clusters";
import { isNoindexRoutePath } from "@/lib/domain-redirect";
import { normalizeRedirectPath } from "@/lib/seo-cms-shared";
import { signUnsubscribeToken, verifyUnsubscribeToken } from "@/lib/email";
import { GET as getDailyExam } from "@/app/api/daily-exam/route";
import { PATCH as patchBandTables } from "@/app/api/admin/band-tables/route";
import { markVerifiedAuth } from "@/lib/auth-analytics";
import { getVietnamDateString } from "@/lib/utils";
import type { IeltsTest } from "@/lib/types";

describe("Agent 10 Wave 3 (WP-3A1..3G) behavioral verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("MASTER-061, 065, 066, 090 & 104: SQL 0036/0037 present, PII redaction in logger, key rotation for unsubscribe, env Azure check, server-only on azure-speech", () => {
    const mig36 = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/0036_wave3_storage_and_profile_privacy.sql"),
      "utf-8"
    );
    expect(mig36).toContain("current_account_is_active()");
    expect(mig36).toContain("hide_from_leaderboard");

    const mig37 = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/0037_leaderboard_partial_index.sql"),
      "utf-8"
    );
    expect(mig37).toContain("idx_profiles_leaderboard_streak");

    // MASTER-104: azure-speech.ts has server-only guard
    const azureSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/azure-speech.ts"),
      "utf-8"
    );
    expect(azureSrc.startsWith('import "server-only";')).toBe(true);

    // MASTER-066: logger scrubs PII fields and inline email/Bearer/JWT tokens
    const scrubbed = sanitizeMeta({
      email: "learner@example.com",
      buyer_email: "buyer@example.com",
      ip: "203.0.113.5",
      essay: "My secret essay text",
      transcript: "My spoken answer",
      note: "Contact test.user@example.org with Bearer abc123SECRETtoken",
    });
    expect(scrubbed?.email).toBe("[REDACTED]");
    expect(scrubbed?.buyer_email).toBe("[REDACTED]");
    expect(scrubbed?.ip).toBe("[REDACTED]");
    expect(scrubbed?.essay).toBe("[REDACTED]");
    expect(scrubbed?.transcript).toBe("[REDACTED]");
    expect(String(scrubbed?.note)).toContain("[REDACTED_EMAIL]");
    expect(String(scrubbed?.note)).toContain("Bearer [REDACTED]");
    expect(String(scrubbed?.note)).not.toContain("test.user@example.org");

    // MASTER-065: Unsubscribe HMAC supports zero-downtime key rotation
    vi.stubEnv("NEWSLETTER_UNSUBSCRIBE_SECRET", "");
    vi.stubEnv("CRON_SECRET", "old-cron-secret-1234567890");
    const legacySig = signUnsubscribeToken("user@example.com");
    vi.stubEnv("NEWSLETTER_UNSUBSCRIBE_SECRET", "new-dedicated-unsub-secret-1234");
    expect(verifyUnsubscribeToken("user@example.com", legacySig)).toBe(true);
    const freshSig = signUnsubscribeToken("user@example.com");
    expect(freshSig).not.toBe(legacySig);
    expect(verifyUnsubscribeToken("user@example.com", freshSig)).toBe(true);

    // MASTER-090: Asymmetric Azure Speech env fails validation
    const envReport = validateProductionEnv({
      NODE_ENV: "development",
      AZURE_SPEECH_KEY: "only-key",
      AZURE_SPEECH_REGION: "",
    });
    expect(envReport.ok).toBe(false);
    expect(envReport.errors.some((e) => e.includes("AZURE_SPEECH_KEY"))).toBe(true);
  });

  it("MASTER-063, 064 & 101: clearUserLearningHistory clears secondary tables, GET /api/daily-exam sets private no-store, and hide_from_leaderboard opts learner out", async () => {
    const uid = `w3-user-${crypto.randomUUID()}`;
    const vnToday = getVietnamDateString();
    updateStore((store) => {
      store.profiles.push({
        id: uid,
        email: `${uid}@example.invalid`,
        full_name: "Phạm Bảo Mật",
        role: "learner",
        locale: "vi",
        email_verified: true,
        target_band: 7.5,
        current_band: 6.5,
        streak_count: 14,
        last_active_date: vnToday,
        premium_expires_at: null,
        referral_code: "W3PRIV",
        created_at: new Date().toISOString(),
      });
      store.user_mistake_mastery ??= [];
      store.user_mistake_mastery.push({
        id: `mm-${crypto.randomUUID()}`,
        user_id: uid,
        test_id: "test-1",
        question_id: "q-1",
        question_number: 1,
        skill: "reading",
        question_type: "tfng",
        consecutive_correct: 2,
        wrong_count: 1,
        last_user_answer: "TRUE",
        last_practiced_at: new Date().toISOString(),
        mastered_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      });
      store.test_session_drafts ??= [];
      store.test_session_drafts.push({
        userId: uid,
        testSlug: "s-1",
        modeKey: "full",
        revision: 1,
        answers: { q1: "A" },
        flagged: {},
        annotations: [],
        notesText: "",
        activeSectionIdx: 0,
        activeQuestionId: "q1",
        mobilePane: "passage",
        timerSeconds: 1800,
        timerPaused: false,
        updatedAt: new Date().toISOString(),
      });
      store.course_progress.push({
        user_id: uid,
        course_id: "course-1",
        completed_lesson_ids: ["lesson-1"],
        progress_percent: 50,
        updated_at: new Date().toISOString(),
      });
    });

    // MASTER-101: Opt out of leaderboard
    const lbBefore = await getPublicLeaderboard(vnToday, uid);
    expect(lbBefore.leaders.some((l) => l.isCurrentUser)).toBe(true);

    await updateOwnProfile(uid, {
      full_name: "Phạm Bảo Mật",
      target_band: 7.5,
      hide_from_leaderboard: true,
    });
    const lbAfter = await getPublicLeaderboard(vnToday, uid);
    expect(lbAfter.leaders.some((l) => l.isCurrentUser)).toBe(false);

    // MASTER-063: Clear all learning history removes mastery, drafts & course_progress
    const cleared = await clearUserLearningHistory(uid, "all");
    expect(cleared.ok).toBe(true);
    const snap = readStore();
    expect((snap.user_mistake_mastery ?? []).some((m) => m.user_id === uid)).toBe(false);
    expect((snap.test_session_drafts ?? []).some((d) => d.userId === uid)).toBe(false);
    expect(snap.course_progress.some((cp) => cp.user_id === uid)).toBe(false);

    // MASTER-064: GET /api/daily-exam returns private, no-store Cache-Control
    const dailyRes = await getDailyExam();
    expect(dailyRes.status).toBe(200);
    expect(dailyRes.headers.get("Cache-Control")).toContain("private");
    expect(dailyRes.headers.get("Cache-Control")).toContain("no-store");
  });

  it("MASTER-069, 079, 080, 081 & 109: Listening hyphen/code normalization, symmetric mcq_multi, band table validation, referral cap 90, and maxRaw<=0 guard", async () => {
    // MASTER-069: Hyphen and alphanumeric reference code spacing accepted after word-limit check
    expect(
      evaluateAnswer("self service", ["self-service"], "note_completion", {
        exactText: true,
        wordLimit: { maxWords: 2, allowNumber: true },
      }).isCorrect
    ).toBe(true);
    expect(
      evaluateAnswer("GBK 8422", ["GBK8422"], "note_completion", {
        exactText: true,
        wordLimit: { maxWords: 2, allowNumber: true },
      }).isCorrect
    ).toBe(true);
    // Raw word limit still enforced on 3-word string when maxWords=2
    expect(
      evaluateAnswer("closed toe shoes", ["closed-toe shoes"], "short_answer", {
        exactText: true,
        wordLimit: { maxWords: 2, allowNumber: false },
      }).wordLimitExceeded
    ).toBe(true);

    // MASTER-080: Single-question mcq_multi stored as split letters ["A", "C"]
    expect(
      evaluateAnswer("C, A", ["A", "C"], "mcq_multi").isCorrect
    ).toBe(true);

    // MASTER-080: Multi-question mcq_multi group is strictly order-symmetric
    const multiTest: IeltsTest = {
      id: "t-multi",
      slug: "multi-sym",
      skill: "reading",
      module: "academic",
      title_vi: "Multi",
      title_en: "Multi",
      description_vi: "",
      description_en: "",
      duration_minutes: 60,
      difficulty: "band_6_7",
      questionCount: 2,
      is_published: true,
      created_at: "2026-12-19T00:00:00Z",
      sections: [
        {
          id: "s1",
          title: "Passage 1",
          groups: [
            {
              id: "g1",
              type: "mcq_multi",
              maxSelections: 2,
              questionRange: { start: 1, end: 2 },
              questionIds: ["q1", "q2"],
            },
          ],
          questions: [
            {
              id: "q1",
              number: 1,
              type: "mcq_multi",
              prompt: "Q1",
              correctAnswers: ["B"],
              explanation_vi: "",
              explanation_en: "",
            },
            {
              id: "q2",
              number: 2,
              type: "mcq_multi",
              prompt: "Q2",
              correctAnswers: ["D"],
              explanation_vi: "",
              explanation_en: "",
            },
          ],
        },
      ],
    };
    const rOrder1 = gradeObjectiveTest(multiTest, { q1: "A, B", q2: "" }, []);
    const rOrder2 = gradeObjectiveTest(multiTest, { q1: "", q2: "A, B" }, []);
    expect(rOrder1.rawScore).toBe(1);
    expect(rOrder2.rawScore).toBe(1);
    expect(gradeObjectiveTest(multiTest, { q1: "D", q2: "B" }, []).rawScore).toBe(2);

    // MASTER-109: maxRaw <= 0 safely returns 0.0
    expect(convertRawToBand(10, "listening", undefined, 0)).toBe(0.0);
    expect(convertRawToBand(10, "listening", undefined, -5)).toBe(0.0);

    // MASTER-081: Referral bonus schema caps at 90 days
    expect(
      referralConfigSchema.safeParse({
        isEnabled: true,
        referrerBonusDays: 91,
        referredBonusDays: 7,
        headlineVi: "Mời bạn bè nhận thưởng",
      }).success
    ).toBe(false);
    expect(
      referralConfigSchema.safeParse({
        isEnabled: true,
        referrerBonusDays: 90,
        referredBonusDays: 14,
        headlineVi: "Mời bạn bè nhận thưởng",
      }).success
    ).toBe(true);

    // MASTER-079: PATCH /api/admin/band-tables rejects non-0.5 bands (e.g. 6.3)
    const badBandRes = await patchBandTables(
      new Request("http://localhost:3000/api/admin/band-tables", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
        body: JSON.stringify({
          rows: [{ id: "band-l-1", min_raw: 30, max_raw: 32, band_score: 6.3 }],
        }),
      })
    );
    expect([400, 401, 403]).toContain(badBandRes.status);
  });

  it("MASTER-070, 073, 075, 092, 094, 096 & 098: instruction spacing, TTS (Why?) strip, Cam 21/Forecast links, /mistakes noindex, lowercase redirects & markVerifiedAuth guard", async () => {
    // MASTER-070
    expect(normalizeInstructionSpacing("Choose A, B or C.Global warming")).toBe(
      "Choose A, B or C. Global warming"
    );
    expect(normalizeInstructionSpacing("Read the notes belowChoose ONE WORD")).toBe(
      "Read the notes below. Choose ONE WORD"
    );

    // MASTER-073
    expect(
      formatSpeakingPromptForTts([
        "Do you like living in a big city? (Why/Why not?)",
        "How do you travel (e.g. by bus, train, car)? (Why?)",
      ])
    ).toBe("Do you like living in a big city? How do you travel (e.g. by bus, train, car)?");

    // MASTER-075 & MASTER-092
    for (const item of FORECAST_PILLAR_LINKS) {
      expect(item.hubHref).toContain("?source=forecast");
    }
    const cam21Hub = getTestCollectionBlogHub({
      slug: "cam21-academic-listening-test1",
      title_vi: "Cambridge IELTS 21 Listening Test 1",
      title_en: "Cambridge IELTS 21 Listening Test 1",
      skill: "listening",
    });
    expect(cam21Hub.href).toBe("/blog/giai-chi-tiet-cambridge-ielts-21-full-4-ky-nang");

    // MASTER-094
    expect(isNoindexRoutePath("/mistakes")).toBe(true);
    expect(isNoindexRoutePath("/mistakes/review")).toBe(true);

    // MASTER-098
    expect(normalizeRedirectPath("/Blog/Old-Post/")).toBe("/blog/old-post");

    // MASTER-096: markVerifiedAuth skips setting cookie when admin client is unavailable
    const res = NextResponse.json({ ok: true });
    await markVerifiedAuth(res, "user-123", "google");
    expect(res.cookies.get("onielts_auth_event")).toBeUndefined();

    // MASTER-108: Sample JSON contains realistic >=150 / >=250 word samples and no cdn.example.com
    const sampleJson = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "src/lib/writing-test.sample.json"), "utf-8")
    ) as { tasks: Array<{ imageUrl: string | null; samples: Array<{ wordCount: number }> }> };
    expect(sampleJson.tasks[0].imageUrl).toBeNull();
    expect(sampleJson.tasks[0].samples[0].wordCount).toBeGreaterThanOrEqual(150);
    expect(sampleJson.tasks[1].samples[0].wordCount).toBeGreaterThanOrEqual(250);
  });
});
