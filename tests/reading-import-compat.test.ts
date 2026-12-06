import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseInlineMarkdown } from "@/components/exam/annotatable-passage";
import { QuestionGroupRenderer } from "@/components/exam/question-group-renderer";
import { splitPassageParagraphs } from "@/lib/test-groups";
import { testQuestionSchema } from "@/lib/test-schema";
import type { TestQuestion } from "@/lib/types";

describe("Reading import UI & schema compatibility", () => {
  it("unescapes backslash-escaped footnote asterisks in parseInlineMarkdown without triggering italics", () => {
    const raw =
      "Scientists studied **species\\*** and *genus* populations\\*\\*.\n\\* species: a biological group";
    const { plainText, runs } = parseInlineMarkdown(raw);

    expect(plainText).toBe(
      "Scientists studied species* and genus populations**.\n* species: a biological group"
    );
    expect(plainText).not.toContain("\\*");
    expect(runs.some((r) => r.bold && r.text === "species*")).toBe(true);
    expect(runs.some((r) => r.italic && r.text === "genus")).toBe(true);
    expect(runs.some((r) => !r.italic && r.text.includes("populations**."))).toBe(true);

    // Every run slice must match plainText offsets contiguously
    let cursor = 0;
    for (const run of runs) {
      expect(run.start).toBe(cursor);
      expect(run.end).toBe(cursor + run.text.length);
      expect(plainText.slice(run.start, run.end)).toBe(run.text);
      cursor = run.end;
    }
    expect(cursor).toBe(plainText.length);
  });

  it("renders escaped asterisks literally inside QuestionGroupRenderer formatted text", () => {
    const q: TestQuestion = {
      id: "q1",
      number: 1,
      type: "tfng",
      prompt: "The term *archipelago*\\* refers to a chain of islands\\*.",
      options: ["TRUE", "FALSE", "NOT GIVEN"],
      correctAnswers: ["TRUE"],
      explanation_vi: "Giải thích mẫu đầy đủ.",
      explanation_en: "",
    };
    const markup = renderToStaticMarkup(
      createElement(QuestionGroupRenderer, {
        group: {
          id: "g1",
          questionRange: { start: 1, end: 1 },
          type: "tfng",
          questionIds: ["q1"],
        },
        questions: [q],
        answers: {},
        flagged: {},
        graded: null,
        isEn: true,
        onAnswerChange: () => {},
        onAnswersPatch: () => {},
        onToggleFlag: () => {},
      })
    );
    expect(markup).toContain('<em class="italic">archipelago</em>* refers to a chain of islands*.');
    expect(markup).not.toContain("\\*");
  });

  it("detects standalone and bold paragraph labels in splitPassageParagraphs", () => {
    const passage = [
      "**A**",
      "First paragraph text.",
      "B.",
      "Second paragraph text.",
      "**C** Third paragraph inline label.",
      "**Paragraph D** Fourth paragraph.",
    ].join("\n\n");

    const paras = splitPassageParagraphs(passage);
    expect(paras.map((p) => p.label)).toEqual(["A", undefined, "B", undefined, "C", "D"]);
  });

  it("accepts legitimate short matching_features prompts (2-4 chars) in testQuestionSchema", () => {
    for (const prompt of ["1400", "Frog", "Bat", "UK"]) {
      const parsed = testQuestionSchema.safeParse({
        id: `q-${prompt}`,
        number: 29,
        type: "matching_features",
        prompt,
        correctAnswers: ["A"],
        explanation_vi: "Giải thích đầy đủ theo bài đọc.",
      });
      expect(parsed.success).toBe(true);
    }
  });
});
