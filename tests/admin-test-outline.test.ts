import { describe, expect, it } from "vitest";
import { questionIssues, questionTarget } from "@/components/admin/test-outline";
import { createQuestionGroupSkeleton, validateTestForPublish } from "@/lib/test-cms-shared";
import type { TestSection } from "@/lib/types";

function sectionFixture(): TestSection {
  let serial = 0;
  const { group, questions } = createQuestionGroupSkeleton(
    "summary_completion", 14, 2, prefix => `${prefix}-${++serial}`
  );
  group.sharedContent = { kind: "summary", text: "From {{14}} to {{15}}" };
  return { id: "passage-two", title: "Passage 2", questions, groups: [group] };
}

describe("Admin test outline", () => {
  it("uses group membership to reach the correct question even with duplicate numbers", () => {
    const section = sectionFixture();
    const [first, second] = section.questions;
    second.number = first.number;
    second.correctAnswers = ["coffee"];
    const report = validateTestForPublish({ skill: "reading", sections: [section] });
    expect(questionTarget(section, 1, second.id)).toEqual({
      sectionIndex: 1, groupId: section.groups![0].id, questionId: second.id,
    });
    expect(questionIssues(section, first, report, false)).toContain("Thiếu đáp án");
    expect(questionIssues(section, second, report, true)).not.toContain("Missing answer");
    expect(questionIssues(section, second, report, true)).toContain("Duplicate number");
  });

  it("does not flag a missing prompt for an inline blank, but flags the same question in flat mode", () => {
    const section = sectionFixture();
    const question = section.questions[0];
    question.prompt = "";
    question.correctAnswers = ["coffee"];
    const validate = () => validateTestForPublish({ skill: "reading", sections: [section] });
    expect(questionIssues(section, question, validate(), true)).toEqual([]);
    section.groups = [];
    expect(questionIssues(section, question, validate(), true)).toContain("Missing prompt");
    expect(questionTarget(section, 1, question.id).groupId).toBeUndefined();
  });
});
