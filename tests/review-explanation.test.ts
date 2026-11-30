import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ recordAuditLog: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ isSupabaseConfigured: () => false }));
const store = vi.hoisted(() => ({ ielts_tests: [] as unknown[] }));
vi.mock("@/lib/store", () => ({
  readStore: () => store,
  updateStore: (update: (state: typeof store) => void) => update(store),
}));

import { QuestionGroupRenderer } from "@/components/exam/question-group-renderer";
import { OptionalEnglishExplanation } from "@/components/admin/optional-english-explanation";
import { createCmsTest, getAdminTestById } from "@/lib/cms-tests";
import { writingExerciseCmsSchema } from "@/lib/learning-cms-shared";
import { getReviewExplanation } from "@/lib/review-explanation";
import { DEFAULT_BAND_CONVERSIONS } from "@/lib/seed-data";
import { gradeObjectiveTest } from "@/lib/test-grader";
import { testQuestionSchema } from "@/lib/test-schema";
import { normalizeSectionToGroups } from "@/lib/test-groups";

const viExplanation = "Thông tin nằm ở đầu đoạn B.";
const enExplanation = "The information is at the beginning of paragraph B.";
const question = {
  id: "q-review-1",
  number: 1,
  type: "tfng",
  options: ["TRUE", "FALSE", "NOT GIVEN"],
  prompt: "The statement matches the passage.",
  correctAnswers: ["TRUE"],
  explanation_vi: viExplanation,
  explanation_en: enExplanation,
  sectionRef: "Paragraph B",
} as const;

const actor = { id: "staff", role: "admin", email: "staff@example.test" } as const;
const testForm = (slug: string, explanation_en?: string) => ({
  slug, title_vi: "Đề đọc kiểm thử lời giải", skill: "reading",
  sections: [{ id: "review-1", title: "Passage 1", questions: [{ ...question, explanation_en }] }],
});

describe("learner review explanations", () => {
  it("selects exactly one translation and falls back in English", () => {
    expect(getReviewExplanation(viExplanation, enExplanation, false)).toBe(viExplanation);
    expect(getReviewExplanation(viExplanation, enExplanation, true)).toBe(enExplanation);
    expect(getReviewExplanation(viExplanation, "  ", true)).toBe(viExplanation);
    expect(getReviewExplanation(viExplanation, viExplanation.replace("đoạn B", "đoạn  B"), true)).toBe(viExplanation);
    expect(getReviewExplanation("", enExplanation, false)).toBe("");
    expect(getReviewExplanation("", enExplanation, true)).toBe(enExplanation);
  });

  it("opens and grades an older test without rendering a separate EN block", async () => {
    const saved = await createCmsTest(testForm("existing-review-translation", enExplanation), actor);
    if (!saved.ok) throw new Error(saved.error);
    const test = (await getAdminTestById(saved.test.id))!;
    const section = test.sections[0];
    const answers = { [question.id]: "TRUE" };
    const graded = gradeObjectiveTest(test, answers, DEFAULT_BAND_CONVERSIONS);
    expect(graded.rawScore).toBe(1);
    expect(graded.details[0].explanation_en).toBe(enExplanation);
    const group = normalizeSectionToGroups(section)[0];
    const review = (isEn: boolean) => renderToStaticMarkup(createElement(QuestionGroupRenderer, {
      group, questions: section.questions, answers, flagged: {}, graded, isEn,
      onAnswerChange: () => {}, onAnswersPatch: () => {}, onToggleFlag: () => {},
      canLocateEvidence: true, onLocateEvidence: () => {},
    }));
    expect(review(false)).toContain("Giải thích (VI)");
    expect(review(false)).toContain("Xem đoạn chứa đáp án");
    expect(review(false)).not.toContain(enExplanation);
    expect(review(true)).toContain(enExplanation);
    expect(review(true)).not.toContain(viExplanation);
    expect(review(true)).not.toContain("Explanation (EN)");
  });

  it("accepts absent or blank EN when importing and saving, without copying the Vietnamese text", async () => {
    expect(testQuestionSchema.parse({ ...question, explanation_en: undefined }).explanation_en).toBe("");
    expect(testQuestionSchema.parse({ ...question, explanation_en: "  " }).explanation_en).toBe("");
    expect(writingExerciseCmsSchema.shape.explanation_en.parse(undefined)).toBe("");
    expect(writingExerciseCmsSchema.shape.explanation_en.parse("  ")).toBe("");
    const saved = await createCmsTest(testForm("blank-english-explanation", "  "), actor);
    if (!saved.ok) throw new Error(saved.error);
    expect(saved.test.sections[0].questions[0]).toMatchObject({
      explanation_vi: viExplanation, explanation_en: "",
    });
    const editor = renderToStaticMarkup(createElement(OptionalEnglishExplanation, { onChange: () => {} }));
    expect(editor).toContain("<details");
    expect(editor).not.toMatch(/<details[^>]*\sopen(?:\s|=|>)/);
    expect(editor).not.toContain("required");
  });
});
