import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { QuestionGroupRenderer } from "@/components/exam/question-group-renderer";
import type { QuestionGroup, QuestionType, TestQuestion } from "@/lib/types";

function renderGroup(
  type: QuestionType,
  config: Partial<QuestionGroup> = {},
  options?: string[],
  answers: Record<string, string> = {}
) {
  const questions: TestQuestion[] = [1, 2].map((number) => ({
    type,
    id: `q${number}`,
    number,
    prompt: `Statement ${number}`,
    options,
    correctAnswers: [],
    explanation_vi: "",
    explanation_en: "",
  }));

  return renderToStaticMarkup(createElement(QuestionGroupRenderer, {
    group: {
      id: "group",
      questionRange: { start: 1, end: 2 },
      type,
      questionIds: questions.map(({ id }) => id),
      ...config,
    },
    questions,
    answers,
    flagged: {},
    graded: null,
    isEn: true,
    onAnswerChange: () => {},
    onAnswersPatch: () => {},
    onToggleFlag: () => {},
  }));
}

describe("Reading question controls", () => {
  it.each([
    ["tfng", "TRUE", "FALSE"],
    ["ynng", "YES", "NO"],
  ] as const)("renders three %s options per question with incomplete legacy options", (type, first, second) => {
    const markup = renderGroup(type, {}, [`A. ${first}`, "Unrelated text"], { q1: first });
    expect(markup.match(/role="radio"/g)).toHaveLength(6);
    expect(markup.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(markup.match(new RegExp(`>${second}<`, "g"))).toHaveLength(2);
    expect(markup.match(/>NOT GIVEN</g)).toHaveLength(2);
    expect(markup).not.toContain("Unrelated text");
  });

  it("disables unselected checkboxes at the selection limit (for both letter and legacy full-text values)", () => {
    const legacyMarkup = renderGroup("mcq_multi", { maxSelections: 2 },
      ["A. First", "B. Second", "C. Third"], { q1: "A. First", q2: "C. Third" });
    expect(legacyMarkup.match(/role="checkbox"/g)).toHaveLength(3);
    expect(legacyMarkup.match(/role="checkbox" aria-checked="true"/g)).toHaveLength(2);
    expect(legacyMarkup).toMatch(/role="checkbox" aria-checked="false"[^>]* disabled=""/);

    const letterMarkup = renderGroup("mcq_multi", { maxSelections: 2 },
      ["A. First, with comma", "B. Second and third", "C. Fourth"], { q1: "A", q2: "B" });
    expect(letterMarkup.match(/role="checkbox" aria-checked="true"/g)).toHaveLength(2);
    expect(letterMarkup).toMatch(/role="checkbox" aria-checked="false"[^>]* disabled=""/);
  });

  it.each(["summary_completion", "matching_sentence_endings"] as const)(
    "shows numbered targets and dims single-use bank entries for %s",
    (type) => {
      const markup = renderGroup(type, {
        allowReuse: false,
        answerBank: [{ id: "A", text: "First ending" }, { id: "B", text: "Second ending" }],
      }, undefined, { q1: "A" });
      expect(markup).toContain('aria-label="Question 1, selected A. First ending.');
      expect(markup).toContain('aria-label="Blank for question 2.');
      expect(markup).toMatch(/role="option" aria-selected="false" aria-disabled="true" disabled=""/);
      expect(markup).toMatch(/role="option" aria-selected="false" aria-disabled="false" draggable="true"/);
    }
  );

  it("keeps sentence completion in one list with numbered inline inputs and the PDF word limit", () => {
    const markup = renderGroup("sentence_completion", {
      instruction: "Complete the sentences below.\nUse ONE WORD for each answer.",
      wordLimit: { maxWords: 1, allowNumber: false, numberMode: "word_only" },
      sharedContent: { kind: "plain", text: "The first {{1}} goes here.\nThen write {{2}} here." },
    }, undefined, { q1: "two words" });
    const list = markup.match(/<ul[^>]*>[\s\S]*?<\/ul>/)?.[0] ?? "";
    expect(list.match(/<li>/g)).toHaveLength(2);
    expect(list).toMatch(/The first[\s\S]*id="question-card-q1"[\s\S]*<input [\s\S]*aria-invalid="true"[\s\S]*goes here/);
    expect(list).toContain('aria-label="Answer for question 2"');
    expect(markup).toContain("Use ONE WORD for each answer.");
  });

  it("disables a used heading for other questions even in legacy groups marked reusable", () => {
    const markup = renderGroup("matching_headings", {
      allowReuse: true,
      answerBank: [{ id: "i", text: "The main idea" }, { id: "ii", text: "A new direction" }],
    }, undefined, { q1: "i" });
    expect(markup).toContain("<option value=\"i\" selected=\"\">i</option>");
    expect(markup).toContain("<option value=\"i\" disabled=\"\">i (used)</option>");
    expect(markup).toContain("Each heading may be used once");
    expect(markup).toMatch(/<p data-annotatable="true"[^>]*>List of Headings<\/p>/);
  });

  it("marks note completion title and emerald section headings as annotatable and renders blanks inside headings", () => {
    const markup = renderGroup("note_completion", {
      sharedContent: {
        kind: "notes",
        notes: {
          title: "Carnegie's Life",
          sections: [
            {
              heading: "1835–1855",
              bullets: ["found employment in the same workplace as his {{1}}"],
            },
            {
              heading: "Excavations inside {{2}} revealed:",
              bullets: ["axes made out of stone"],
            },
          ],
        },
      },
    });
    expect(markup).toMatch(/<h4 data-annotatable="true"[^>]*>Carnegie&#x27;s Life<\/h4>/);
    expect(markup).toMatch(/text-emerald-700[^>]*><span data-annotatable="true">1835–1855<\/span><\/p>/);
    expect(markup).toMatch(
      /text-emerald-700[^>]*><span data-annotatable="true">Excavations inside <\/span><span id="question-card-q2"[^>]*normal-case[^>]*>[\s\S]*?<input [\s\S]*?aria-label="Answer for question 2"[\s\S]*?<\/span><span data-annotatable="true"> revealed:<\/span><\/p>/
    );
  });

  it("marks completion titles, matching list titles, and reuse notes as annotatable", () => {
    const summaryMarkup = renderGroup("summary_completion", {
      sharedContent: {
        kind: "summary",
        listTitle: "Early European reaction",
        text: "First {{1}} and second {{2}}.",
      },
    });
    expect(summaryMarkup).toMatch(/<h4 data-annotatable="true"[^>]*>Early European reaction<\/h4>/);

    const bankSummaryMarkup = renderGroup("summary_completion", {
      answerBank: [{ id: "A", text: "wood" }, { id: "B", text: "boats" }],
      sharedContent: {
        kind: "summary",
        listTitle: "Summary with Word Bank",
        text: "First {{1}} and second {{2}}.",
      },
    });
    expect(bankSummaryMarkup).toMatch(/<h4 data-annotatable="true"[^>]*>Summary with Word Bank<\/h4>/);

    const flowMarkup = renderGroup("flowchart_completion", {
      sharedContent: {
        kind: "flowchart",
        flowchart: {
          title: "Manufacturing Process",
          steps: ["Step {{1}}", "Step {{2}}"],
        },
      },
    });
    expect(flowMarkup).toMatch(/<h4 data-annotatable="true"[^>]*>Manufacturing Process<\/h4>/);

    const matchMarkup = renderGroup("matching_features", {
      allowReuse: true,
      title: "List of Researchers",
      answerBank: [{ id: "A", text: "Smith" }, { id: "B", text: "Jones" }],
    });
    expect(matchMarkup).toMatch(/<p data-annotatable="true"[^>]*>[\s\S]*?NB You may use any letter more than once\.<\/p>/);
    expect(matchMarkup).toMatch(/<p data-annotatable="true"[^>]*>List of Researchers<\/p>/);
  });
});
