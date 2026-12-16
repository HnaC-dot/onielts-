import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConversationsClient } from "@/components/conversations-client";
import { WritingExercisesClient } from "@/components/writing-exercises-client";
import { BandScorePanel } from "@/components/writing/BandScorePanel";
import { mergeWritingInlineIssues } from "@/lib/writing-inline-issues";
import {
  getUserAttemptReview,
  getUserProgressHistory,
  getUserProgressSummary,
  resolveWritingDurationSeconds,
} from "@/lib/progress-analytics";
import { updateStore } from "@/lib/store";
import type { SessionUser } from "@/lib/types";
import type { TaskGradingResult } from "@/lib/writing.types";

vi.mock("server-only", () => ({}));
vi.mock("next-intl", () => ({
  useLocale: () => "vi",
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Sprint 1 QA Fixes (BUG-01 .. BUG-07)", () => {
  it("BUG-01: ConversationsClient renders an empty state without crashing when topics is empty", () => {
    const html = renderToStaticMarkup(
      createElement(ConversationsClient, { topics: [] })
    );
    expect(html).toContain("Chủ đề hội thoại với Onie đang được cập nhật");
    expect(html).toContain('href="/speaking"');
    expect(html).toContain('href="/tests"');
  });

  it("BUG-02: migration 0027 grants youtube_dictation_progress privileges to authenticated & aligns Band 0.0", () => {
    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/0027_sprint1_dictation_grants_and_band_zero.sql"
    );
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, "utf-8");
    expect(sql).toContain("REVOKE ALL ON public.youtube_dictation_progress FROM PUBLIC, anon;");
    expect(sql).toContain(
      "GRANT SELECT, INSERT, UPDATE, DELETE ON public.youtube_dictation_progress TO authenticated;"
    );
    expect(sql).toContain("GRANT ALL ON public.youtube_dictation_progress TO service_role;");
    expect(sql).toContain("band_conversion_tables");
  });

  it("BUG-03: WritingExercisesClient renders a helpful empty state instead of blank null when exercises is empty", () => {
    const html = renderToStaticMarkup(
      createElement(WritingExercisesClient, { exercises: [] })
    );
    expect(html.length).toBeGreaterThan(50);
    expect(html).toContain("Bài tập nâng cấp câu đang được cập nhật");
    expect(html).toContain('href="/writing"');
  });

  it("BUG-05 & BUG-06: Progress summary, history, and attempt review share exact Writing duration & submission counts", async () => {
    const uid = "sprint1-qa-user";
    const now = new Date();
    const iso = (minAgo: number) => new Date(now.getTime() - minAgo * 60_000).toISOString();

    expect(resolveWritingDurationSeconds(12, 255)).toBe(12);
    expect(resolveWritingDurationSeconds("4", 255)).toBe(4);
    expect(resolveWritingDurationSeconds(null, 255)).toBe(1275);

    updateStore((store) => {
      store.writing_submissions = [
        {
          id: "wr-1",
          user_id: uid,
          task_type: "task_2",
          prompt_text: "Discuss urban transport",
          essay_text: "word ".repeat(255).trim(),
          word_count: 255,
          overall_band: 6.5,
          evaluation: {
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
            elapsedSeconds: 12,
          },
          is_public: false,
          created_at: iso(10),
        },
        {
          id: "wr-2",
          user_id: uid,
          task_type: "academic_t1",
          prompt_text: "Bar chart",
          essay_text: "word ".repeat(160).trim(),
          word_count: 160,
          overall_band: 6.0,
          evaluation: {
            overallBand: 6.0,
            criteria: {
              taskResponse: { band: 6.0, feedbackVi: "ok", feedbackEn: "" },
              coherenceCohesion: { band: 6.0, feedbackVi: "ok", feedbackEn: "" },
              lexicalResource: { band: 6.0, feedbackVi: "ok", feedbackEn: "" },
              grammaticalRange: { band: 6.0, feedbackVi: "ok", feedbackEn: "" },
            },
            inlineErrors: [],
            vocabUpgrades: [],
            band8Rewrite: "",
            summaryVi: "ok",
            elapsedSeconds: 8,
          },
          is_public: false,
          created_at: iso(10),
        },
      ];
      store.speaking_submissions = [
        {
          id: "sp-1",
          user_id: uid,
          part: "part_1",
          prompt_text: "Q1",
          audio_duration_sec: 20,
          transcript: "Answer 1",
          overall_band: 6.0,
          evaluation: {
            overallBand: 6.0,
            transcript: "Answer 1",
            isReferenceScore: true,
            criteria: {
              fluencyCoherence: { band: 6.0, feedbackVi: "ok" },
              lexicalResource: { band: 6.0, feedbackVi: "ok" },
              grammaticalRange: { band: 6.0, feedbackVi: "ok" },
              pronunciation: { band: 6.0, feedbackVi: "ok", referenceNoteVi: "" },
            },
            improvedAnswer: "",
            strengthsVi: [],
            improvementsVi: [],
          },
          is_public: false,
          created_at: iso(5),
        },
        {
          id: "sp-2",
          user_id: uid,
          part: "part_2",
          prompt_text: "Q2",
          audio_duration_sec: 45,
          transcript: "Answer 2",
          overall_band: 7.0,
          evaluation: {
            overallBand: 7.0,
            transcript: "Answer 2",
            isReferenceScore: true,
            criteria: {
              fluencyCoherence: { band: 7.0, feedbackVi: "ok" },
              lexicalResource: { band: 7.0, feedbackVi: "ok" },
              grammaticalRange: { band: 7.0, feedbackVi: "ok" },
              pronunciation: { band: 7.0, feedbackVi: "ok", referenceNoteVi: "" },
            },
            improvedAnswer: "",
            strengthsVi: [],
            improvementsVi: [],
          },
          is_public: false,
          created_at: iso(3),
        },
        {
          id: "sp-3",
          user_id: uid,
          part: "part_3",
          prompt_text: "Q3",
          audio_duration_sec: 35,
          transcript: "Answer 3",
          overall_band: 7.0,
          evaluation: {
            overallBand: 7.0,
            transcript: "Answer 3",
            isReferenceScore: true,
            criteria: {
              fluencyCoherence: { band: 7.0, feedbackVi: "ok" },
              lexicalResource: { band: 7.0, feedbackVi: "ok" },
              grammaticalRange: { band: 7.0, feedbackVi: "ok" },
              pronunciation: { band: 7.0, feedbackVi: "ok", referenceNoteVi: "" },
            },
            improvedAnswer: "",
            strengthsVi: [],
            improvementsVi: [],
          },
          is_public: false,
          created_at: iso(1),
        },
      ];
    });

    const user: SessionUser = {
      id: uid,
      email: "qa@onielts.vn",
      full_name: "QA Student",
      role: "learner",
      target_band: 7.0,
      current_band: 6.0,
      locale: "vi",
      premium_expires_at: null,
      referral_code: "QA0001",
      referred_by: null,
      email_verified: true,
      streak_count: 1,
      last_active_date: null,
      created_at: iso(60),
      isPremium: false,
      authMode: "demo",
    };

    const [summary, historyAll, historyWriting, historySpeaking, reviewWr1] =
      await Promise.all([
        getUserProgressSummary(user),
        getUserProgressHistory(uid, { skill: "all", page: 1, pageSize: 10 }),
        getUserProgressHistory(uid, { skill: "writing", page: 1, pageSize: 10 }),
        getUserProgressHistory(uid, { skill: "speaking", page: 1, pageSize: 10 }),
        getUserAttemptReview(uid, "writing", "wr-1"),
      ]);

    // BUG-05: Writing duration matches across History, Attempt Review, and Weekly Study Time
    const wr1History = historyWriting.items.find((i) => i.id === "wr-1");
    expect(wr1History?.durationSeconds).toBe(12);
    expect(reviewWr1?.durationSeconds).toBe(12);
    // Weekly study seconds uses real writing durations (12 + 8 = 20) + speaking (max(30,20)+45+35 = 110) = 130s (NOT 2000+ fake seconds!)
    expect(summary.weeklyStudySeconds).toBe(130);

    // BUG-06: Summary counts match History totals exactly even when Speaking/Writing are session-grouped for Band estimates
    expect(summary.counts.writingCount).toBe(historyWriting.total);
    expect(summary.counts.speakingCount).toBe(historySpeaking.total);
    expect(
      summary.counts.testsCompleted +
        summary.counts.dailyExamsCompleted +
        summary.counts.writingCount +
        summary.counts.speakingCount
    ).toBe(historyAll.total);
    // Band estimates still preserve session-balanced averages
    expect(summary.estimatedBands.speaking).toBe(6.5);
  });

  it("BUG-07: mergeWritingInlineIssues and BandScorePanel keep KPI error count 100% consistent with pink highlights", () => {
    const essay =
      "Students goes to school every day because education is very important for their future.";
    const merged = mergeWritingInlineIssues(essay, [
      {
        quote: "Students goes",
        suggestion: "Students go",
        reason: "Chủ ngữ số nhiều cần chia động từ nguyên mẫu.",
        category: "grammar",
      },
      {
        quote: "nonexistent hallucinated phrase",
        suggestion: "ignored",
        reason: "Should be skipped because not present in essay",
        category: "grammar",
      },
    ]);

    // 1 verified AI grammar issue ("Students goes") + 1 local surface issue ("very important") = 2
    expect(merged).toHaveLength(2);
    expect(merged.map((m) => m.text)).toEqual(["Students goes", "very important"]);

    const taskResult: TaskGradingResult = {
      partNumber: 2,
      overallBand: 6.5,
      summaryMetrics: {
        vocabularyComplexity: "B2 - Upper Intermediate",
        grammarMistakes: merged.length,
        vocabularyRepetition: "Moderate",
      },
      inlineIssues: merged.map((m) => ({
        quote: m.text,
        suggestion: m.suggestion,
        reason: m.reason,
        category: m.category,
      })),
      criteria: {
        taskResponse: { score: 6.5, comment: "Đủ ý chính." },
        coherenceCohesion: { score: 6.5, comment: "Mạch lạc." },
        lexicalResource: { score: 6.5, comment: "Từ vựng khá." },
        grammaticalRangeAccuracy: { score: 6.0, comment: "Còn vài lỗi chia động từ." },
      },
      samples: [],
    };

    const html = renderToStaticMarkup(
      createElement(BandScorePanel, {
        partNumber: 2,
        taskResult,
        overallTestBand: 6.5,
        submittedEssay: essay,
        activeRevisionMode: null,
        revisionData: null,
        loadingRevisionMode: null,
        onRequestRevision: () => {},
        onCloseRevision: () => {},
        onExportDocx: () => {},
      })
    );

    expect(html).toContain("2 lỗi phát hiện");
    expect(html).toContain("2 lỗi phát hiện (bấm vùng tô hồng)");
  });
});
