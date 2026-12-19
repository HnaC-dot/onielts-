import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { QuestionGroupRenderer } from "@/components/exam/question-group-renderer";
import { ExamBottomNavigator } from "@/components/exam/exam-bottom-navigator";
import { ListeningDictationClient } from "@/components/exam/listening-dictation-client";
import {
  resolveGroupAllowReuse,
  sanitizeSingleUseDraftAnswers,
} from "@/lib/exam-navigation";
import {
  buildListeningDictation,
  isDictationAnswerCorrect,
  normalizeDictationPhrase,
  phraseMatch,
} from "@/lib/listening/dictation";
import type { IeltsTest, QuestionGroup, TestQuestion, TestSection } from "@/lib/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe("Listening QA P0/P1 regression reproduction tests", () => {
  describe("P0-A: BANK_REUSE_BLOCKED — reusable answerBank groups", () => {
    const bank = [
      { id: "C", text: "Chocolate" },
      { id: "I", text: "Ice cream" },
      { id: "B", text: "Biscuits" },
    ];
    const questions: TestQuestion[] = [6, 7, 8, 9, 10].map((number) => ({
      id: `q${number}`,
      number,
      type: "table_completion",
      prompt: `Day {{${number}}}`,
      correctAnswers: [],
      explanation_vi: "",
      explanation_en: "",
    }));
    const sharedContent: QuestionGroup["sharedContent"] = {
      kind: "table",
      table: {
        headers: ["Day", "Peter", "Mary"],
        rows: [
          ["Tuesdays", "B", "{{6}}"],
          ["Thursdays", "{{7}}", "{{8}}"],
          ["Sundays", "{{9}}", "{{10}}"],
        ],
      },
    };

    it("keeps bank options enabled when allowReuse=true even after all 3 options are placed", () => {
      const markup = renderToStaticMarkup(
        createElement(QuestionGroupRenderer, {
          group: {
            id: "g6",
            type: "table_completion",
            instruction: "Choose the correct letter, C, I, or B.",
            questionRange: { start: 6, end: 10 },
            answerBank: bank,
            allowReuse: true,
            sharedContent,
            questionIds: questions.map((q) => q.id),
          },
          questions,
          answers: { q6: "B", q7: "I", q8: "C" },
          flagged: {},
          graded: null,
          isEn: false,
          onAnswerChange: () => {},
          onAnswersPatch: () => {},
          onToggleFlag: () => {},
        }),
      );
      const optionButtons = markup.match(/role="option"[^>]*>/g) ?? [];
      expect(optionButtons).toHaveLength(3);
      expect(optionButtons.every((tag) => tag.includes('aria-disabled="false"'))).toBe(true);
      expect(optionButtons.some((tag) => /(?<!aria-)disabled(?:=|\s|>)/.test(tag))).toBe(false);
    });

    it("keeps bank options enabled by pigeonhole rule when questions.length > answerBank.length and allowReuse is omitted", () => {
      const markup = renderToStaticMarkup(
        createElement(QuestionGroupRenderer, {
          group: {
            id: "g6",
            type: "table_completion",
            instruction: "Choose the correct letter, C, I, or B.",
            questionRange: { start: 6, end: 10 },
            answerBank: bank,
            sharedContent,
            questionIds: questions.map((q) => q.id),
          },
          questions,
          answers: { q6: "B", q7: "I", q8: "C" },
          flagged: {},
          graded: null,
          isEn: true,
          onAnswerChange: () => {},
          onAnswersPatch: () => {},
          onToggleFlag: () => {},
        }),
      );
      const optionButtons = markup.match(/role="option"[^>]*>/g) ?? [];
      expect(optionButtons).toHaveLength(3);
      expect(optionButtons.every((tag) => tag.includes('aria-disabled="false"'))).toBe(true);
    });

    it("still disables used options for single-use flowchart_completion banks", () => {
      const flowQuestions: TestQuestion[] = [26, 27].map((number) => ({
        id: `q${number}`,
        number,
        type: "flowchart_completion",
        prompt: `Step {{${number}}}`,
        correctAnswers: [],
        explanation_vi: "",
        explanation_en: "",
      }));
      const markup = renderToStaticMarkup(
        createElement(QuestionGroupRenderer, {
          group: {
            id: "g26",
            type: "flowchart_completion",
            instruction: "Choose TWO answers from the box, A-C.",
            questionRange: { start: 26, end: 27 },
            answerBank: bank,
            sharedContent: {
              kind: "flowchart",
              flowchart: { steps: ["Step {{26}}", "Step {{27}}"] },
            },
            questionIds: flowQuestions.map((q) => q.id),
          },
          questions: flowQuestions,
          answers: { q26: "B" },
          flagged: {},
          graded: null,
          isEn: true,
          onAnswerChange: () => {},
          onAnswersPatch: () => {},
          onToggleFlag: () => {},
        }),
      );
      expect(markup).toMatch(/role="option" aria-selected="false" aria-disabled="true" disabled=""/);
    });
  });

  describe("P0-B: DICTATION_MISSING — formatted currency & thousands numbers", () => {
    it("matches bare numeric answers against currency + comma-formatted numbers in transcripts", () => {
      const vol6Text =
        "MAN: I'm not surprised. Is it true that if I book a tour, the prices start at only $1,100 per person?";
      const m1 = phraseMatch(vol6Text, "1100");
      expect(m1).toBeDefined();
      expect(vol6Text.slice(m1!.index, m1!.index + m1!.length)).toBe("1,100");

      const vol1Text =
        "LANDLORD: You are lucky. The rent will be $1,700 in total, which is within your budget. Deposit is $1,500.";
      const m2 = phraseMatch(vol1Text, "1700");
      expect(m2).toBeDefined();
      expect(vol1Text.slice(m2!.index, m2!.index + m2!.length)).toBe("1,700");

      // Also matches space-separated thousands and currency-included phrases
      const spaceText = "The total cost is 1 100 pounds.";
      const m3 = phraseMatch(spaceText, "1100");
      expect(m3).toBeDefined();
      expect(spaceText.slice(m3!.index, m3!.index + m3!.length)).toBe("1 100");

      const dollarMatch = phraseMatch(vol6Text, "$1,100");
      expect(dollarMatch).toBeDefined();
      expect(vol6Text.slice(dollarMatch!.index, dollarMatch!.index + dollarMatch!.length)).toBe("$1,100");

      const spokenText = "Prices start at eleven hundred per person.";
      const m4 = phraseMatch(spokenText, "1100");
      expect(m4).toBeDefined();
      expect(spokenText.slice(m4!.index, m4!.index + m4!.length)).toBe("eleven hundred");

      // Does not accidentally match another number in the sentence
      expect(phraseMatch("Budget is $500 or $600, deposit $1,500.", "1700")).toBeUndefined();
    });

    it("normalizes thousands with spaces/commas and grades all variants equivalently", () => {
      expect(normalizeDictationPhrase("1,100")).toBe("1100");
      expect(normalizeDictationPhrase("1 100")).toBe("1100");
      expect(normalizeDictationPhrase("eleven hundred")).toBe("1100");
      expect(normalizeDictationPhrase("one thousand one hundred")).toBe("1100");
      expect(isDictationAnswerCorrect("1100", "1,100", ["1,100", "1100"])).toBe(true);
      expect(isDictationAnswerCorrect("1 100", "1,100", ["1,100", "1100"])).toBe(true);
      expect(isDictationAnswerCorrect("1,100", "1,100", ["1,100", "1100"])).toBe(true);
    });

    it("builds blanks for Vol 6 Test 3 Q1 ($1,100) and Vol 1 Test 7 Q2 ($1,700) without swallowing $", () => {
      const test: IeltsTest = {
        id: "t-curr",
        slug: "currency-dictation-test",
        skill: "listening",
        module: "academic",
        title_vi: "Test",
        title_en: "Test",
        description_vi: "",
        description_en: "",
        duration_minutes: 30,
        difficulty: "band_6_7",
        questionCount: 2,
        is_published: true,
        created_at: "2026-12-19T00:00:00.000Z",
        sections: [
          {
            id: "part1",
            title: "Part 1",
            audioUrl: "https://example.test/p1.mp3",
            audioDuration: 200,
            transcript: [
              {
                id: "p1-cue7",
                speaker: "SPEAKER",
                text: "MAN: Prices start at only $1,100 per person?",
                startTime: 122.32,
                endTime: 129.67,
              },
              {
                id: "p1-cue13",
                speaker: "SPEAKER",
                text: "LANDLORD: The rent will be $1,700 in total.",
                startTime: 144.87,
                endTime: 154.3,
              },
            ],
            groups: [
              {
                id: "g1",
                type: "note_completion",
                questionRange: { start: 1, end: 2 },
                questionIds: ["q1", "q2"],
              },
            ],
            questions: [
              {
                id: "q1",
                number: 1,
                type: "note_completion",
                prompt: "Cost: ${{1}}",
                correctAnswers: ["1100"],
                explanation_vi: "",
                explanation_en: "",
                evidence: [{ transcriptId: "p1-cue7", text: "", startTime: 122.32, endTime: 129.67 }],
              },
              {
                id: "q2",
                number: 2,
                type: "note_completion",
                prompt: "Rent: ${{2}}",
                correctAnswers: ["1700"],
                explanation_vi: "",
                explanation_en: "",
                evidence: [{ transcriptId: "p1-cue13", text: "", startTime: 144.87, endTime: 154.3 }],
              },
            ],
          },
        ],
      };

      const built = buildListeningDictation(test)!;
      expect(built.key[1]).toBe("1,100");
      expect(built.key[2]).toBe("1,700");
      expect(built.parts[0].questions).toEqual([1, 2]);
      expect(built.parts[0].cues[0].segments).toEqual([
        { text: "MAN: Prices start at only $" },
        { blank: 1 },
        { text: " per person?" },
      ]);
    });
  });

  describe("P1-B: MATCHING_REUSE — radio matrix enforces allowReuse=false", () => {
    const questions: TestQuestion[] = [25, 26].map((number) => ({
      id: `q${number}`,
      number,
      type: "matching_features",
      prompt: `Resource ${number}`,
      correctAnswers: [],
      explanation_vi: "",
      explanation_en: "",
    }));
    const bank = [
      { id: "A", text: "Option A" },
      { id: "B", text: "Option B" },
      { id: "G", text: "Option G" },
    ];

    it("disables a selected letter on other rows when allowReuse=false", () => {
      const markup = renderToStaticMarkup(
        createElement(QuestionGroupRenderer, {
          group: {
            id: "g25",
            type: "matching_features",
            questionRange: { start: 25, end: 26 },
            allowReuse: false,
            answerBank: bank,
            questionIds: ["q25", "q26"],
          },
          questions,
          answers: { q25: "G" },
          flagged: {},
          graded: null,
          isEn: true,
          onAnswerChange: () => {},
          onAnswersPatch: () => {},
          onToggleFlag: () => {},
        }),
      );
      // Row 25 option G is selected and NOT disabled (clickable to release)
      expect(markup).toMatch(/aria-checked="true" aria-label="Question 25, option G"[^>]*>/);
      expect(markup).not.toMatch(/aria-label="Question 25, option G"[^>]*disabled=""/);
      // Row 26 option G IS disabled and aria-checked=false
      expect(markup).toMatch(/aria-checked="false"[^>]*aria-label="Question 26, option G[^"]*"[^>]*disabled=""/);
    });

    it("allows reusing the same letter across rows when allowReuse=true", () => {
      const markup = renderToStaticMarkup(
        createElement(QuestionGroupRenderer, {
          group: {
            id: "g25",
            type: "matching_features",
            questionRange: { start: 25, end: 26 },
            allowReuse: true,
            answerBank: bank,
            questionIds: ["q25", "q26"],
          },
          questions,
          answers: { q25: "G", q26: "G" },
          flagged: {},
          graded: null,
          isEn: true,
          onAnswerChange: () => {},
          onAnswersPatch: () => {},
          onToggleFlag: () => {},
        }),
      );
      expect(markup).toMatch(/aria-checked="true" aria-label="Question 25, option G"/);
      expect(markup).toMatch(/aria-checked="true" aria-label="Question 26, option G"/);
      expect(markup).not.toMatch(/aria-label="Question 26, option G[^"]*"[^>]*disabled=""/);
    });

    it("sanitizes corrupted legacy draft answers on allowReuse=false groups while keeping valid selections", () => {
      const sections: TestSection[] = [
        {
          id: "part3",
          title: "Part 3",
          groups: [
            {
              id: "g25",
              type: "matching_features",
              questionRange: { start: 25, end: 27 },
              allowReuse: false,
              answerBank: bank,
              questionIds: ["q25", "q26", "q27"],
            },
            {
              id: "g28",
              type: "matching_features",
              questionRange: { start: 28, end: 29 },
              allowReuse: true,
              answerBank: bank,
              questionIds: ["q28", "q29"],
            },
          ],
          questions: [25, 26, 27, 28, 29].map((n) => ({
            id: `q${n}`,
            number: n,
            type: "matching_features",
            prompt: `Item ${n}`,
            correctAnswers: [],
            explanation_vi: "",
            explanation_en: "",
          })),
        },
      ];
      const cleaned = sanitizeSingleUseDraftAnswers(sections, {
        q25: "G",
        q26: "G",
        q27: "B",
        q28: "A",
        q29: "A",
      });
      expect(cleaned).toEqual({ q25: "G", q27: "B", q28: "A", q29: "A" });
    });
  });

  describe("P1-A: NAV_FOCUS — active question highlight, mcq_multi redirect, and navigator indicator", () => {
    it("highlights active question across mcq_multi (including secondary question Q12) and wires data-focus-target", () => {
      const multiQs: TestQuestion[] = [
        {
          id: "q11",
          number: 11,
          type: "mcq_multi",
          prompt: "Choose TWO letters.",
          options: ["A. One", "B. Two", "C. Three"],
          correctAnswers: ["A", "B"],
          explanation_vi: "",
          explanation_en: "",
        },
        {
          id: "q11--12",
          number: 12,
          type: "mcq_multi",
          prompt: "Choose TWO letters.",
          options: ["A. One", "B. Two", "C. Three"],
          correctAnswers: ["A", "B"],
          explanation_vi: "",
          explanation_en: "",
        },
      ];
      const markup = renderToStaticMarkup(
        createElement(QuestionGroupRenderer, {
          group: {
            id: "g11",
            type: "mcq_multi",
            questionRange: { start: 11, end: 12 },
            maxSelections: 2,
            questionIds: ["q11", "q11--12"],
          },
          questions: multiQs,
          answers: {},
          flagged: {},
          graded: null,
          activeQuestionId: "q11--12",
          isEn: true,
          onAnswerChange: () => {},
          onAnswersPatch: () => {},
          onToggleFlag: () => {},
        }),
      );
      expect(markup).toContain('id="question-card-q11"');
      expect(markup).toContain('data-question-group-card="true"');
      expect(markup).toContain('data-question-ids="q11,q11--12"');
      expect(markup).toContain('data-active-question="true"');
      expect(markup).toContain('id="question-card-q11--12" data-focus-target="question-card-q11"');
    });

    it("marks the active question button in ExamBottomNavigator with aria-current=location", () => {
      const qs: TestQuestion[] = [1, 2].map((n) => ({
        id: `q${n}`,
        number: n,
        type: "note_completion",
        prompt: `Q${n}`,
        correctAnswers: [],
        explanation_vi: "",
        explanation_en: "",
      }));
      const navHtml = renderToStaticMarkup(
        createElement(ExamBottomNavigator, {
          navigatorItems: qs.map((q) => ({ q, secIdx: 0 })),
          scopedAnswers: {},
          scopedAnsweredCount: 0,
          flagged: {},
          graded: null,
          subsetSummary: null,
          reviewFilter: "all",
          onReviewFilterChange: () => {},
          effectiveSectionIdx: 0,
          activeQuestionId: "q2",
          focusMode: false,
          isEn: true,
          onJumpToQuestion: () => {},
        }),
      );
      expect(navHtml).toContain('aria-current="location" data-nav-active="true"');
      expect(resolveGroupAllowReuse({ type: "matching_headings", allowReuse: true, questionIds: ["q1", "q2"] })).toBe(false);
    });
  });

  describe("Warning: React duplicate key in ListeningDictationClient", () => {
    it("renders cues where segment index equals blank number with zero React duplicate key errors", () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        renderToStaticMarkup(
          createElement(ListeningDictationClient, {
            title: "Key Test",
            slug: "key-test",
            parts: [
              {
                id: "part1",
                partNumber: 1,
                title: "Part 1",
                audioUrl: "https://example.test/p1.mp3",
                questions: [1, 2],
                cues: [
                  {
                    id: "p1-cue1",
                    speaker: "SPEAKER",
                    startTime: 1,
                    endTime: 5,
                    // index 0=text, index 1=blank(2), index 2=text -> previously key={2} collided with key={2}!
                    segments: [{ text: "Start " }, { blank: 2 }, { text: " middle " }, { blank: 1 }, { text: " end." }],
                  },
                ],
              },
            ],
            initialPart: 0,
            questionCount: 2,
            isEn: true,
          }),
        );
        const dupErrors = errorSpy.mock.calls.filter((args) =>
          args.some((arg) => String(arg).includes("same key")),
        );
        expect(dupErrors).toEqual([]);
      } finally {
        errorSpy.mockRestore();
      }
    });
  });

  describe("Zero-layout-shift active highlight on inline blanks (Cambridge 19 T3 Q28-29)", () => {
    it("does not add horizontal/vertical padding when an inline bank blank becomes active", () => {
      const html = renderToStaticMarkup(
        createElement(QuestionGroupRenderer, {
          group: {
            id: "g26",
            type: "table_completion",
            instruction: "Choose FIVE answers from the box and write the correct letter, A-H.",
            questionRange: { start: 26, end: 26 },
            questionIds: ["q26"],
            sharedContent: {
              kind: "table",
              table: { headers: ["Step"], rows: [["Feed group B sugar contained in {{26}}."]] },
            },
            answerBank: [
              { id: "E", text: "cereal" },
              { id: "F", text: "calculations" },
            ],
          },
          questions: [
            {
              id: "q26",
              number: 26,
              type: "table_completion",
              prompt: "Feed group B sugar contained in {{26}}.",
              correctAnswers: ["E"],
              explanation_vi: "",
              explanation_en: "",
            },
          ],
          answers: {},
          flagged: {},
          graded: null,
          activeQuestionId: "q26",
          fontSize: "base",
          isEn: true,
          onAnswerChange: () => {},
          onAnswersPatch: () => {},
          onToggleFlag: () => {},
        }),
      );
      const activeSpan = html.match(/<span[^>]*id="question-card-q26"[^>]*>/)?.[0] ?? "";
      expect(activeSpan).toContain('data-active-question="true"');
      expect(activeSpan).toContain("ring-2");
      expect(activeSpan).not.toMatch(/\bpx-\d|\bpy-\d/);
    });
  });
});
