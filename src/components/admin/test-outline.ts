import type { PublishValidationReport } from "@/lib/test-cms-shared";
import { extractGroupBlankNumbers } from "@/lib/test-groups";
import type { TestQuestion, TestSection } from "@/lib/types";

export interface OutlineTarget {
  sectionIndex: number;
  groupId?: string;
  questionId?: string;
}

/** Use the editor's IDs, since numbers can repeat while someone is renumbering a test. */
export function questionTarget(section: TestSection, sectionIndex: number, questionId: string): OutlineTarget {
  return {
    sectionIndex,
    groupId: section.groups?.find(group => group.questionIds.includes(questionId))?.id,
    questionId,
  };
}

export function questionIssues(
  section: TestSection,
  question: TestQuestion,
  report: PublishValidationReport,
  en: boolean
): string[] {
  const { number, id } = question;
  const issues: string[] = [];
  if (report.missingAnswerNumbers.includes(number) && !question.correctAnswers.some(answer => answer.trim())) {
    issues.push(en ? "Missing answer" : "Thiếu đáp án");
  }
  if (report.duplicateNumbers.includes(number)) issues.push(en ? "Duplicate number" : "Trùng số câu");
  if (report.unmatchedBlankNumbers.includes(number)) issues.push(en ? "Check blank" : "Kiểm tra ô trống");

  // A completion blank or a shared MCQ prompt replaces the individual question text.
  if (!report.canPublish && (question.prompt?.trim().length ?? 0) < 2) {
    const hasSharedPrompt = section.groups?.some(group =>
      group.questionIds.includes(id) && (
        extractGroupBlankNumbers(group).includes(number) ||
        (group.type === "mcq_multi" && (group.sharedPrompt?.trim().length ?? 0) >= 2)
      )
    );
    if (!hasSharedPrompt) issues.push(en ? "Missing prompt" : "Thiếu nội dung câu hỏi");
  }
  return issues;
}
