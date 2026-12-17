import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildAnkiCsv, escapeCsvCell } from "@/lib/flashcard-csv";
import { GradedResultSummary } from "@/components/exam/graded-result-summary";
import { ExamBottomNavigator } from "@/components/exam/exam-bottom-navigator";
import { ListeningReviewSummary } from "@/components/exam/listening-review-summary";
import type { TestQuestion, IeltsTest } from "@/lib/types";
import type { GradedTestResult } from "@/lib/test-grader";

const ROOT = process.cwd();

function makeMockQuestion(num: number): TestQuestion {
  return {
    id: `q-${num}`,
    number: num,
    type: "tfng",
    prompt: `Statement ${num}`,
    correctAnswers: ["TRUE"],
    explanation_vi: "Giải thích",
    explanation_en: "Explanation",
  };
}

function makeMockTest(): IeltsTest {
  return {
    id: "test-1",
    slug: "cambridge-19-reading-test-1",
    title_vi: "Cambridge 19 Reading Test 1",
    title_en: "Cambridge 19 Reading Test 1",
    description_vi: "Đề Reading mẫu",
    description_en: "Sample reading test",
    skill: "reading",
    module: "academic",
    difficulty: "band_6_7",
    duration_minutes: 60,
    questionCount: 40,
    is_published: true,
    created_at: "2026-04-01T00:00:00Z",
    sections: [
      {
        id: "sec-1",
        title: "Passage 1",
        passage: "Sample reading passage content.",
        questions: [makeMockQuestion(1), makeMockQuestion(2)],
      },
    ],
  };
}

function makeGradedResult(overrides: Partial<GradedTestResult> = {}): GradedTestResult {
  return {
    rawScore: 30,
    maxScore: 40,
    accuracyPercent: 75,
    isFullIeltsTest: true,
    bandScore: 7.0,
    breakdownByType: {
      tfng: { correct: 1, total: 2 },
    },
    details: [
      {
        questionId: "q-1",
        number: 1,
        type: "tfng",
        userAnswer: "TRUE",
        acceptedAnswers: ["TRUE"],
        isCorrect: true,
        explanation_vi: "Đúng",
        explanation_en: "Correct",
      },
      {
        questionId: "q-2",
        number: 2,
        type: "tfng",
        userAnswer: "FALSE",
        acceptedAnswers: ["TRUE"],
        isCorrect: false,
        explanation_vi: "Sai",
        explanation_en: "Wrong",
      },
    ],
    ...overrides,
  };
}

describe("Group 4 — Anki CSV Export & Formula Injection Safety", () => {
  it("escapes quotes, commas, newlines, and neutralizes spreadsheet formulas", () => {
    expect(escapeCsvCell('hello, "world"')).toBe('"hello, ""world"""');
    expect(escapeCsvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+1+2")).toBe("'+1+2");
    expect(escapeCsvCell("-SUM(A1)")).toBe("'-SUM(A1)");
    expect(escapeCsvCell("@evil")).toBe("'@evil");
  });

  it("builds UTF-8 BOM Anki CSV preserving Vietnamese meanings and deck names", () => {
    const csv = buildAnkiCsv(
      [
        {
          term: "ubiquitous",
          definition_vi: "có mặt khắp nơi, phổ biến",
          phonetic: "/juːˈbɪk.wɪ.təs/",
          part_of_speech: "adj",
          example_sentence: "Smartphones have become ubiquitous in modern cities.",
          set_id: "deck-1",
        },
      ],
      new Map([["deck-1", "IELTS Band 7.5+"]])
    );

    expect(csv.startsWith("\uFEFFFront,Back,Phonetic,PartOfSpeech,Example,Deck\r\n")).toBe(true);
    expect(csv).toContain('"có mặt khắp nơi, phổ biến"');
    expect(csv).toContain("IELTS Band 7.5+");
  });
});

describe("Group 4 — Extracted Exam Components SSR", () => {
  it("GradedResultSummary renders Band score + Mistake Notebook CTA when mistakes exist, and hides CTA on 100%", () => {
    const test = makeMockTest();
    const withMistake = renderToStaticMarkup(
      React.createElement(GradedResultSummary, {
        test,
        graded: makeGradedResult(),
        subsetSummary: null,
        scopedQuestionIds: new Set(["q-1", "q-2"]),
        collapsed: false,
        onToggleCollapsed: () => {},
        onSwitchToFullTest: () => {},
        isDaily: false,
        isEn: false,
        durationSeconds: 1800,
        distractionCount: 0,
        usedFocusLock: false,
      })
    );
    expect(withMistake).toContain("Band");
    expect(withMistake).toContain("7.0");
    expect(withMistake).toContain('href="/mistakes"');
    expect(withMistake).toContain("Luyện lại câu sai");

    const collapsedHtml = renderToStaticMarkup(
      React.createElement(GradedResultSummary, {
        test,
        graded: makeGradedResult(),
        subsetSummary: null,
        scopedQuestionIds: new Set(["q-1", "q-2"]),
        collapsed: true,
        onToggleCollapsed: () => {},
        onSwitchToFullTest: () => {},
        isDaily: false,
        isEn: true,
        durationSeconds: 1800,
        distractionCount: 0,
        usedFocusLock: false,
      })
    );
    expect(collapsedHtml).toContain("Practice Mistakes");

    const perfectHtml = renderToStaticMarkup(
      React.createElement(GradedResultSummary, {
        test,
        graded: makeGradedResult({
          rawScore: 40,
          accuracyPercent: 100,
          bandScore: 9.0,
          details: [
            {
              questionId: "q-1",
              number: 1,
              type: "tfng",
              userAnswer: "TRUE",
              acceptedAnswers: ["TRUE"],
              isCorrect: true,
              explanation_vi: "Đúng",
              explanation_en: "Correct",
            },
          ],
        }),
        subsetSummary: null,
        scopedQuestionIds: new Set(["q-1"]),
        collapsed: false,
        onToggleCollapsed: () => {},
        onSwitchToFullTest: () => {},
        isDaily: false,
        isEn: false,
        durationSeconds: 1500,
        distractionCount: 0,
        usedFocusLock: false,
      })
    );
    expect(perfectHtml).not.toContain('href="/mistakes"');
  });

  it("ListeningReviewSummary shows Mistake Notebook CTA when mistakes exist", () => {
    const html = renderToStaticMarkup(
      React.createElement(ListeningReviewSummary, {
        graded: makeGradedResult(),
        isEn: false,
      })
    );
    expect(html).toContain('href="/mistakes"');
    expect(html).toContain("Luyện lại câu sai");
  });

  it("ExamBottomNavigator renders exam mode and review filter mode cleanly", () => {
    const items = [
      { q: makeMockQuestion(1), secIdx: 0 },
      { q: makeMockQuestion(2), secIdx: 0 },
    ];
    const activeHtml = renderToStaticMarkup(
      React.createElement(ExamBottomNavigator, {
        navigatorItems: items,
        scopedAnswers: { "q-1": "TRUE" },
        scopedAnsweredCount: 1,
        flagged: { "q-2": true },
        graded: null,
        subsetSummary: null,
        reviewFilter: "all",
        onReviewFilterChange: () => {},
        effectiveSectionIdx: 0,
        focusMode: false,
        isEn: false,
        onJumpToQuestion: () => {},
      })
    );
    expect(activeHtml).toContain("Bảng chuyển nhanh câu hỏi (1/2)");
    expect(activeHtml).toContain("Đánh dấu");

    const reviewHtml = renderToStaticMarkup(
      React.createElement(ExamBottomNavigator, {
        navigatorItems: items,
        scopedAnswers: { "q-1": "TRUE", "q-2": "FALSE" },
        scopedAnsweredCount: 2,
        flagged: {},
        graded: makeGradedResult(),
        subsetSummary: null,
        reviewFilter: "wrong",
        onReviewFilterChange: () => {},
        effectiveSectionIdx: 0,
        focusMode: false,
        isEn: true,
        onJumpToQuestion: () => {},
      })
    );
    expect(reviewHtml).toContain("Wrong (1)");
    expect(reviewHtml).toContain("Blank (0)");
  });
});

describe("Group 4 — Discoverability & Modularity Contracts", () => {
  it("exposes /mock-test in XML sitemap, HTML sitemap, mobile drawer, and Cmd+K quick commands", () => {
    const sitemap = fs.readFileSync(path.join(ROOT, "src/app/sitemap.ts"), "utf8");
    const htmlSitemap = fs.readFileSync(path.join(ROOT, "src/app/sitemap-html/page.tsx"), "utf8");
    const header = fs.readFileSync(path.join(ROOT, "src/components/site-header.tsx"), "utf8");

    expect(sitemap).toContain('"/mock-test"');
    expect(htmlSitemap).toContain('"/mock-test"');
    expect(header.match(/\/mock-test/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });

  it("keeps TestEngineClient reduced below 3,550 lines after extraction", () => {
    const lines = fs
      .readFileSync(path.join(ROOT, "src/components/test-engine-client.tsx"), "utf8")
      .split("\n").length;
    expect(lines).toBeLessThan(3550);
  });
});
