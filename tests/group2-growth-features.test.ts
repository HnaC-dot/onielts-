import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  buildWritingAttemptSnapshot,
  computeWritingBandDelta,
  formatBandDelta,
} from "@/lib/writing-rewrite-compare";
import {
  buildFullMockBundles,
  buildPredictedTrf,
  mapBandToCefr,
} from "@/lib/mock-trf";
import {
  buildClozeQuestion,
  buildLetterMaskHint,
  checkFlashcardClozeAnswer,
  resolveClozeSrsQuality,
} from "@/lib/flashcard-quiz";
import {
  buildChallengeInviteMessage,
  buildExamChallengeUrl,
  compareAgainstChallenge,
  parseExamChallengeParams,
} from "@/lib/exam-challenge";
import { WritingProgressCompareCard } from "@/components/writing/WritingProgressCompareCard";
import { MockTestClient } from "@/components/mock-test-client";
import type { GradingResult, TaskGradingResult } from "@/lib/writing.types";

describe("Group 2 Growth & Premium Features (Rewrite Diff, 4-Skill TRF, Cloze Quiz, Exam Challenges)", () => {
  describe("2.1 Writing Rewrite Diff & Band Delta", () => {
    const makeTaskResult = (
      partNumber: 1 | 2,
      overallBand: number,
      scores: { tr: number; cc: number; lr: number; gra: number }
    ): TaskGradingResult => ({
      partNumber,
      overallBand,
      summaryMetrics: {
        vocabularyComplexity: "B2",
        grammarMistakes: 2,
        vocabularyRepetition: "Low",
      },
      criteria: {
        taskResponse: { score: scores.tr, comment: "Good." },
        coherenceCohesion: { score: scores.cc, comment: "Clear." },
        lexicalResource: { score: scores.lr, comment: "Solid." },
        grammaticalRangeAccuracy: { score: scores.gra, comment: "Accurate." },
      },
      samples: [],
    });

    it("computes per-criterion Band deltas and renders WritingProgressCompareCard", () => {
      const grading1: GradingResult = {
        testSlug: "cam-20-writing-1",
        overallBand: 6.0,
        gradedAt: "2026-12-16T08:00:00.000Z",
        tasks: {
          1: makeTaskResult(1, 6.0, { tr: 6.0, cc: 6.0, lr: 5.5, gra: 6.0 }),
          2: makeTaskResult(2, 6.0, { tr: 6.0, cc: 6.0, lr: 6.0, gra: 5.5 }),
        },
      };
      const prevSnap = buildWritingAttemptSnapshot(
        grading1,
        {
          1: "The chart shows energy use.",
          2: "Many people think technology is good for students.",
        },
        1
      );

      const task2Regraded = makeTaskResult(2, 7.0, {
        tr: 7.0,
        cc: 7.0,
        lr: 6.5,
        gra: 6.5,
      });

      const delta = computeWritingBandDelta(
        prevSnap,
        task2Regraded,
        6.5,
        "A growing number of educators contend that digital tools significantly enhance student autonomy.",
        2
      );

      expect(delta.taskDelta).toBe(1.0);
      expect(delta.improvedCriteriaCount).toBe(4);
      expect(delta.criteria.taskResponse.delta).toBe(1.0);
      expect(delta.criteria.lexicalResource.delta).toBe(0.5);
      expect(formatBandDelta(0.5)).toBe("+0.5");
      expect(formatBandDelta(-0.5)).toBe("-0.5");
      expect(delta.summaryVi).toContain("+1.0");

      const html = renderToStaticMarkup(
        createElement(WritingProgressCompareCard, {
          previousAttempt: prevSnap,
          currentTask: task2Regraded,
          currentOverallBand: 6.5,
          currentEssay:
            "A growing number of educators contend that digital tools significantly enhance student autonomy.",
          partNumber: 2,
        })
      );
      expect(html).toContain("So sánh tiến bộ");
      expect(html).toContain("6.0");
      expect(html).toContain("7.0");
      expect(html).toContain("+1.0");
    });
  });

  describe("2.2 Full 4-Skill Mock Test Bundles & Predicted IELTS TRF", () => {
    it("maps IELTS bands to CEFR levels and applies official IELTS Overall rounding", () => {
      expect(mapBandToCefr(8.5).level).toBe("C2");
      expect(mapBandToCefr(7.0).level).toBe("C1");
      expect(mapBandToCefr(6.0).level).toBe("B2");
      expect(mapBandToCefr(4.5).level).toBe("B1");
      expect(mapBandToCefr(null).level).toBe("N/A");

      // (6.5 + 6.5 + 6.0 + 6.0) / 4 = 6.25 -> Official IELTS rounds UP to 6.5
      const trf = buildPredictedTrf({
        learnerName: "Minh Anh",
        issuedDate: "2026-12-16",
        targetBand: 7.0,
        bands: { listening: 6.5, reading: 6.5, writing: 6.0, speaking: 6.0 },
      });
      expect(trf.isOfficialFourSkill).toBe(true);
      expect(trf.overallBand).toBe(6.5);
      expect(trf.cefr.level).toBe("B2");
      expect(trf.targetGap).toBe(0.5);
      expect(trf.shareTextVi).toContain("Overall dự kiến: 6.5");
    });

    it("bundles Cambridge 4-skill tests and renders MockTestClient cleanly", () => {
      const bundles = buildFullMockBundles(
        [
          {
            slug: "cam-20-listening-1",
            skill: "listening",
            title_vi: "Cambridge IELTS 20 Academic Listening Test 1",
            title_en: "Cambridge IELTS 20 Academic Listening Test 1",
            duration_minutes: 30,
            is_published: true,
            module: "academic",
          },
          {
            slug: "cam-20-reading-1",
            skill: "reading",
            title_vi: "Cambridge IELTS 20 Academic Reading Test 1",
            title_en: "Cambridge IELTS 20 Academic Reading Test 1",
            duration_minutes: 60,
            is_published: true,
            module: "academic",
          },
          {
            slug: "cam-20-writing-1",
            skill: "writing",
            title_vi: "Cambridge IELTS 20 Academic Writing Test 1",
            title_en: "Cambridge IELTS 20 Academic Writing Test 1",
            duration_minutes: 60,
            is_published: true,
            module: "academic",
            writingSource: "Cambridge Academic",
          },
          {
            slug: "cam-20-speaking-1",
            skill: "speaking",
            title_vi: "Cambridge IELTS 20 Academic Speaking Test 1",
            title_en: "Cambridge IELTS 20 Academic Speaking Test 1",
            duration_minutes: 14,
            is_published: true,
            module: "academic",
            speakingSource: "Cambridge Academic",
          },
        ],
        {
          "cam-20-listening-1": {
            slug: "cam-20-listening-1",
            skill: "listening",
            bandScore: 7.5,
            count: 1,
            completedAt: "2026-12-16T05:00:00.000Z",
          },
        }
      );

      expect(bundles).toHaveLength(1);
      expect(bundles[0].availableSkillsCount).toBe(4);
      expect(bundles[0].completedSkillsCount).toBe(1);
      expect(bundles[0].totalMinutes).toBe(164);
      expect(bundles[0].slots.writing?.href).toBe("/writing/cam-20-writing-1");
      expect(bundles[0].slots.speaking?.href).toBe("/speaking/cam-20-speaking-1");
      expect(bundles[0].nextSkillHref).toBe("/tests/cam-20-reading-1");

      const trf = buildPredictedTrf({
        learnerName: "Minh Anh",
        issuedDate: "2026-12-16",
        targetBand: 7.5,
        bands: { listening: 7.5, reading: 7.0, writing: 6.5, speaking: 7.0 },
      });

      const html = renderToStaticMarkup(
        createElement(MockTestClient, {
          isEn: false,
          isAuthenticated: true,
          bundles,
          overallTrf: trf,
        })
      );
      expect(html).toContain("Cambridge IELTS 20 · Mock Test 1");
      expect(html).toContain("PREDICTED IELTS TEST REPORT FORM (TRF)");
    });
  });

  describe("2.3 Contextual Flashcard Cloze Quiz & SRS Mapping", () => {
    it("masks target word inside passage example sentence and checks answers tolerantly", () => {
      const cloze = buildClozeQuestion({
        id: "c1",
        term: "mitigate",
        example_sentence: "Governments must mitigate the impacts of climate change.",
        definition_vi: "giảm nhẹ, làm dịu bớt",
        definition_en: "make less severe",
        part_of_speech: "verb",
        phonetic: "/ˈmɪt.ɪ.ɡeɪt/",
      });

      expect(cloze.hasContextSentence).toBe(true);
      expect(cloze.maskedSentence).toBe(
        "Governments must _______ the impacts of climate change."
      );
      expect(buildLetterMaskHint("take off")).toBe("t _ _ _   o _ _");
      expect(checkFlashcardClozeAnswer("mitigate", "  Mitigate. ")).toBe(true);
      expect(checkFlashcardClozeAnswer("mitigate", "migrated")).toBe(false);
      expect(resolveClozeSrsQuality(true, false)).toBe(4);
      expect(resolveClozeSrsQuality(true, true)).toBe(3);
      expect(resolveClozeSrsQuality(false, false)).toBe(1);
    });
  });

  describe("2.4 Exam Challenge Links with Referral Attribution", () => {
    it("builds, parses, sanitizes, and compares head-to-head challenge results", () => {
      const url = buildExamChallengeUrl({
        origin: "https://onielts.vn",
        pathname: "/tests/cam-20-reading-1",
        challengerName: "Minh <script>",
        bandScore: 7.0,
        rawScore: 31,
        maxScore: 40,
        durationSeconds: 2450,
        referralCode: "minh26",
      });

      expect(url).toContain("challenge=1");
      expect(url).toContain("ref=MINH26");
      expect(url).not.toContain("<script>");

      const parsed = parseExamChallengeParams(new URL(url).search)!;
      expect(parsed).toMatchObject({
        challengerName: "Minh script",
        bandScore: 7.0,
        rawScore: 31,
        maxScore: 40,
        durationSeconds: 2450,
        referralCode: "MINH26",
      });

      const win = compareAgainstChallenge(parsed, {
        bandScore: 7.5,
        rawScore: 34,
        maxScore: 40,
        durationSeconds: 2600,
      });
      expect(win.outcome).toBe("win");

      // Tie on raw score, win on faster time
      const fasterWin = compareAgainstChallenge(parsed, {
        bandScore: 7.0,
        rawScore: 31,
        maxScore: 40,
        durationSeconds: 2100,
      });
      expect(fasterWin.outcome).toBe("win");

      const msg = buildChallengeInviteMessage({
        testTitle: "Cambridge IELTS 20 Reading Test 1",
        url,
        bandScore: 7.0,
        rawScore: 31,
        maxScore: 40,
        durationSeconds: 2450,
      });
      expect(msg).toContain("Band 7.0");
      expect(msg).toContain("31/40");
      expect(msg).toContain("https://onielts.vn/tests/cam-20-reading-1");
    });
  });
});
