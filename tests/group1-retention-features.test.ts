import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildDailyStudyPlan } from "@/lib/study-plan";
import {
  computeNextMistakeMastery,
  extractPassageContextSnippet,
  MISTAKE_MASTERY_THRESHOLD,
  resolveDrillOptions,
  type MistakeNotebookPayload,
} from "@/lib/mistake-notebook";
import { buildSpeakingExaminerReport } from "@/lib/speaking-examiner";
import { analyzeReadingPacing, analyzeWritingPacing } from "@/lib/time-analytics";
import { StudyPlanCard } from "@/components/study-plan-card";
import { MistakeNotebookClient } from "@/components/mistake-notebook-client";
import {
  SpeakingExaminerBanner,
  SpeakingExaminerReportModal,
} from "@/components/speaking/SpeakingExaminerPanel";
import { TimePacingCard } from "@/components/exam/time-pacing-card";
import type { SpeakingPartGroup } from "@/lib/speaking.types";
import type { SpeakingDraftResult } from "@/lib/speaking-service";

describe("Group 1 Learner Retention Features (Study Plan, Mistake Drill, Speaking Examiner, Time Analytics)", () => {
  describe("Migration 0028 security & additive invariants", () => {
    it("declares additive columns, RLS, and explicit SQL grants on user_mistake_mastery", () => {
      const sql = fs.readFileSync(
        path.resolve(
          process.cwd(),
          "supabase/migrations/0028_group1_retention_features.sql"
        ),
        "utf-8"
      );

      expect(sql).toContain("ADD COLUMN IF NOT EXISTS target_exam_date DATE NULL");
      expect(sql).toContain("ADD COLUMN IF NOT EXISTS daily_study_minutes INT");
      expect(sql).toContain("ADD COLUMN IF NOT EXISTS study_plan_onboarded_at TIMESTAMPTZ NULL");
      expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.user_mistake_mastery");
      expect(sql).toContain("ALTER TABLE public.user_mistake_mastery ENABLE ROW LEVEL SECURITY");
      expect(sql).toContain("REVOKE ALL ON public.user_mistake_mastery FROM PUBLIC, anon");
      expect(sql).toContain(
        "GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_mistake_mastery TO authenticated"
      );
      expect(sql).toContain("GRANT ALL ON public.user_mistake_mastery TO service_role");
      expect(sql).toContain("ADD COLUMN IF NOT EXISTS section_durations JSONB");
    });
  });

  describe("1.1 Onboarding & Personalized Daily Study Plan", () => {
    it("builds phase-aware daily tasks prioritized by weakest skill, mistake queue, and daily time budget", () => {
      const plan = buildDailyStudyPlan({
        onboarded: true,
        currentBand: 5.5,
        targetBand: 7.0,
        targetExamDate: "2026-12-30",
        dailyStudyMinutes: 60,
        vnToday: "2026-12-16",
        estimatedBands: {
          reading: 6.5,
          listening: 6.0,
          writing: 5.5,
          speaking: 6.5,
        },
        dueFlashcardsCount: 12,
        unmasteredMistakesCount: 7,
        todayActivity: {
          skillsCompleted: new Set(["writing"]),
          dailyExamCompleted: false,
          flashcardsReviewed: false,
          dictationPracticed: false,
          mistakesDrilled: false,
        },
      });

      expect(plan.phase).toBe("sprint");
      expect(plan.daysUntilExam).toBe(14);
      expect(plan.weakestSkill).toBe("writing");
      expect(plan.todayTasks).toHaveLength(4); // 60 min unlocks complementary 4th task
      expect(plan.todayTasks[0].href).toBe("/writing");
      expect(plan.todayTasks[0].done).toBe(true);
      expect(plan.todayTasks[1].href).toBe("/mistakes");
      expect(plan.todayTasks[2].href).toBe("/flashcards");
      expect(plan.todayTasks[3].href).toBe("/tests/reading");
      expect(plan.completedTasksCount).toBe(1);
      expect(plan.weeklyRhythm).toHaveLength(7);
      expect(plan.weeklyRhythm.filter((d) => d.isToday)).toHaveLength(1);
    });

    it("renders StudyPlanCard cleanly in onboarding and active modes", () => {
      const onboardingPlan = buildDailyStudyPlan({
        onboarded: false,
        currentBand: null,
        targetBand: 6.5,
        targetExamDate: null,
        dailyStudyMinutes: 45,
        vnToday: "2026-12-16",
        estimatedBands: { reading: null, listening: null, writing: null, speaking: null },
        dueFlashcardsCount: 0,
        unmasteredMistakesCount: 0,
        todayActivity: {
          skillsCompleted: new Set(),
          dailyExamCompleted: false,
          flashcardsReviewed: false,
          dictationPracticed: false,
          mistakesDrilled: false,
        },
      });

      const onboardingHtml = renderToStaticMarkup(
        createElement(StudyPlanCard, { initialPlan: onboardingPlan, isEn: false })
      );
      expect(onboardingHtml).toContain("Thiết lập lộ trình ôn IELTS trong 15 giây");
      expect(onboardingHtml).toContain("Tạo lộ trình học của tôi");

      const activeHtml = renderToStaticMarkup(
        createElement(StudyPlanCard, {
          initialPlan: { ...onboardingPlan, onboarded: true },
          isEn: false,
        })
      );
      expect(activeHtml).toContain("Đề thi mỗi ngày");
      expect(activeHtml).toContain("Nghe chép chính tả");
    });
  });

  describe("1.2 Mistake Notebook & Wrong-Question Drill", () => {
    it("tracks 2-consecutive-correct mastery and resets streak on wrong answers", () => {
      const t1 = "2026-12-16T07:00:00.000Z";
      const t2 = "2026-12-16T07:05:00.000Z";
      const t3 = "2026-12-16T07:10:00.000Z";

      const step1 = computeNextMistakeMastery({ consecutiveCorrect: 0, wrongCount: 1 }, true, t1);
      expect(step1).toEqual({
        consecutiveCorrect: 1,
        wrongCount: 1,
        isMastered: false,
        masteredAt: null,
      });

      const step2 = computeNextMistakeMastery(step1, true, t2);
      expect(step2.consecutiveCorrect).toBe(MISTAKE_MASTERY_THRESHOLD);
      expect(step2.isMastered).toBe(true);
      expect(step2.masteredAt).toBe(t2);

      const slipped = computeNextMistakeMastery({ consecutiveCorrect: 1, wrongCount: 2 }, false, t3);
      expect(slipped).toEqual({
        consecutiveCorrect: 0,
        wrongCount: 3,
        isMastered: false,
        masteredAt: null,
      });
    });

    it("extracts referenced passage paragraph and resolves TFNG/YNNG drill options", () => {
      const passage = "A. Intro paragraph.\n\nB. Polar bears adapt to extreme cold.\n\nC. Conclusion.";
      expect(extractPassageContextSnippet(passage, "Paragraph B")).toBe(
        "B. Polar bears adapt to extreme cold."
      );
      expect(resolveDrillOptions("tfng")).toEqual(["TRUE", "FALSE", "NOT GIVEN"]);
      expect(resolveDrillOptions("ynng")).toEqual(["YES", "NO", "NOT GIVEN"]);
    });

    it("renders MistakeNotebookClient in drill mode with mastery badge", () => {
      const samplePayload: MistakeNotebookPayload = {
        activeCount: 1,
        masteredCount: 0,
        totalCount: 1,
        typeBreakdown: [{ type: "tfng", activeCount: 1, masteredCount: 0 }],
        items: [
          {
            key: "t1:q4",
            testId: "t1",
            testSlug: "cam-20-reading-1",
            testTitleVi: "Cambridge IELTS 20 Reading Test 1",
            testTitleEn: "Cambridge IELTS 20 Reading Test 1",
            skill: "reading",
            sectionTitle: "Passage 1",
            passageSnippet: "A. Ancient pottery was traded across rivers.",
            questionId: "q4",
            questionNumber: 4,
            questionType: "tfng",
            prompt: "Ancient pottery was only produced for local households.",
            options: ["TRUE", "FALSE", "NOT GIVEN"],
            lastUserAnswer: "TRUE",
            wrongCount: 2,
            consecutiveCorrect: 1,
            isMastered: false,
            masteredAt: null,
            lastWrongAt: "2026-12-16T06:00:00.000Z",
            acceptedAnswers: ["FALSE"],
            explanationVi: "Bài đọc nói đồ gốm được buôn bán dọc sông.",
            explanationEn: "The passage states pottery was traded across rivers.",
          },
        ],
      };

      const html = renderToStaticMarkup(
        createElement(MistakeNotebookClient, { initialData: samplePayload, isEn: false })
      );
      expect(html).toContain("Sổ tay lỗi sai");
      expect(html).toContain("Ancient pottery was only produced for local households.");
      expect(html).toContain("1/2");
      expect(html).toContain("Kiểm tra đáp án");
    });
  });

  describe("1.3 Speaking Examiner Mode (3-Part Mock & Cross-Part Report)", () => {
    const parts: SpeakingPartGroup[] = [
      {
        partNumber: 1,
        title: "Part 1",
        announcement: "Intro",
        questions: [
          {
            questionNumber: 1,
            partNumber: 1,
            questionType: "part_one",
            promptParagraphs: ["Where do you live?"],
            minRecordingSeconds: 3,
            maxRecordingSeconds: 45,
            samples: [],
          },
          {
            questionNumber: 2,
            partNumber: 1,
            questionType: "part_one",
            promptParagraphs: ["Do you like reading?"],
            minRecordingSeconds: 3,
            maxRecordingSeconds: 45,
            samples: [],
          },
        ],
      },
      {
        partNumber: 2,
        title: "Part 2",
        announcement: "Cue Card",
        questions: [
          {
            questionNumber: 3,
            partNumber: 2,
            questionType: "part_two",
            promptParagraphs: ["Describe a book you enjoyed."],
            minRecordingSeconds: 20,
            maxRecordingSeconds: 150,
            samples: [],
          },
        ],
      },
      {
        partNumber: 3,
        title: "Part 3",
        announcement: "Discussion",
        questions: [
          {
            questionNumber: 4,
            partNumber: 3,
            questionType: "part_three",
            promptParagraphs: ["How has reading changed?"],
            minRecordingSeconds: 5,
            maxRecordingSeconds: 75,
            samples: [],
          },
        ],
      },
    ];

    const makeGrade = (
      questionNumber: number,
      scores: { fc: number; lr: number; gra: number; pr: number; overall: number },
      words: Array<{ word: string; accuracyScore: number; ipa?: string }>
    ): SpeakingDraftResult => ({
      questionNumber,
      overallBand: scores.overall,
      speakingTimeSeconds: 45,
      wordCount: 90,
      pronunciation: {
        accuracyPercent: 78,
        polishedTranscript: "Sample transcript",
        actualTranscriptWords: words,
      },
      summaryMetrics: {
        vocabularyComplexity: "B2",
        vocabularyRepetition: "Low",
      },
      criteria: {
        pronunciation: { score: scores.pr, comment: "Clear overall." },
        taskResponse: { score: scores.overall, comment: "On topic." },
        fluencyCoherence: { score: scores.fc, comment: "Natural pace." },
        lexicalResource: { score: scores.lr, comment: "Good range." },
        grammaticalRangeAccuracy: { score: scores.gra, comment: "Minor slips." },
      },
      samples: [],
    });

    it("balances criteria across all 3 Parts and aggregates recurring mispronounced words", () => {
      const graded: Record<number, SpeakingDraftResult> = {
        1: makeGrade(1, { fc: 7.0, lr: 6.5, gra: 6.0, pr: 5.5, overall: 6.5 }, [
          { word: "environment", accuracyScore: 58, ipa: "/ɪnˈvaɪrənmənt/" },
        ]),
        2: makeGrade(2, { fc: 7.0, lr: 6.5, gra: 6.0, pr: 5.5, overall: 6.5 }, [
          { word: "literature", accuracyScore: 64 },
        ]),
        3: makeGrade(3, { fc: 7.5, lr: 7.0, gra: 6.5, pr: 6.0, overall: 7.0 }, [
          { word: "environment", accuracyScore: 62, ipa: "/ɪnˈvaɪrənmənt/" },
        ]),
        4: makeGrade(4, { fc: 7.0, lr: 7.0, gra: 6.5, pr: 6.0, overall: 6.5 }, [
          { word: "environment", accuracyScore: 60 },
        ]),
      };

      const report = buildSpeakingExaminerReport(parts, graded);
      expect(report.partsCovered).toBe(3);
      expect(report.gradedCount).toBe(4);
      expect(report.totalSpeakingSeconds).toBe(180);
      expect(report.averageWpm).toBe(120);
      expect(report.weakestCriterion).toBe("pronunciation");
      expect(report.strongestCriterion).toBe("fluencyCoherence");
      expect(report.overallBand).toBe(6.5);
      expect(report.recurringMispronouncedWords[0]).toMatchObject({
        word: "environment",
        occurrences: 3,
        minAccuracy: 58,
      });

      const bannerHtml = renderToStaticMarkup(
        createElement(SpeakingExaminerBanner, {
          activePartNumber: 2,
          listeningQuestion: false,
          currentQuestionGraded: true,
          canGoNext: true,
          report,
          onReplayQuestion: () => {},
          onNextQuestion: () => {},
          onOpenReport: () => {},
          onExitExaminerMode: () => {},
        })
      );
      expect(bannerHtml).toContain("Phòng thi Giám khảo Onie");
      expect(bannerHtml).toContain("Bấm giờ Part 2");
      expect(bannerHtml).toContain("Tổng kết 3 Parts");

      const modalHtml = renderToStaticMarkup(
        createElement(SpeakingExaminerReportModal, {
          open: true,
          testTitle: "Cambridge IELTS 20 Speaking Test 1",
          report,
          onClose: () => {},
          onExportPdf: () => {},
        })
      );
      expect(modalHtml).toContain("Band tổng hợp 3 Parts");
      expect(modalHtml).toContain("environment");
    });
  });

  describe("1.4 Time-per-Passage / Task Analytics", () => {
    it("warns when Reading Passage 1 exceeds 20 minutes and approves balanced 18/20/22 pacing", () => {
      const sections = [{ id: "p1" }, { id: "p2" }, { id: "p3" }];

      const imbalanced = analyzeReadingPacing(sections, {
        p1: 28 * 60,
        p2: 20 * 60,
        p3: 8 * 60,
      })!;
      expect(imbalanced.items[0].status).toBe("over");
      expect(imbalanced.items[2].status).toBe("rushed");
      expect(imbalanced.warningVi).toContain("28 phút");
      expect(imbalanced.warningVi).toContain("Passage 1");

      const balanced = analyzeReadingPacing(sections, {
        p1: 18 * 60,
        p2: 20 * 60,
        p3: 22 * 60,
      })!;
      expect(balanced.warningVi).toBeNull();
      expect(balanced.items.every((i) => i.status === "optimal")).toBe(true);

      const cardHtml = renderToStaticMarkup(
        createElement(TimePacingCard, { report: imbalanced, isEn: false })
      );
      expect(cardHtml).toContain("Phân bổ thời gian theo từng phần");
      expect(cardHtml).toContain("Passage 1");
    });

    it("warns when Writing Task 1 steals time from Task 2 (double weight)", () => {
      const report = analyzeWritingPacing({
        task1Seconds: 30 * 60,
        task2Seconds: 20 * 60,
      })!;
      expect(report.items[0].status).toBe("over");
      expect(report.items[1].status).toBe("rushed");
      expect(report.warningVi).toContain("Task 1");
      expect(report.warningVi).toContain("Task 2");

      const singleTask2 = analyzeWritingPacing(
        { task1Seconds: 0, task2Seconds: 35 * 60 },
        2
      )!;
      expect(singleTask2.items).toHaveLength(1);
      expect(singleTask2.items[0].label).toBe("Writing Task 2");
      expect(singleTask2.warningVi).toBeNull();
    });
  });
});
