import { useLocale } from "next-intl";
import type { PublishValidationReport } from "@/lib/test-cms-shared";
import type { TestSection } from "@/lib/types";
import { questionIssues, questionTarget, type OutlineTarget } from "./test-outline";

export function TestOutlineSelect({ active, sections, onJump, report, skill }: {
  active: number;
  sections: TestSection[];
  onJump: (target: OutlineTarget) => void;
  report: PublishValidationReport;
  skill: "reading" | "listening";
}) {
  const en = useLocale() === "en";
  const unit = skill === "reading" ? "Passage" : "Part";
  const targets: OutlineTarget[] = [];
  const content = sections.map((section, sectionIndex) => (
    <optgroup key={section.id} label={section.title || `${unit} ${sectionIndex + 1}`}>
      <option value={targets.push({ sectionIndex })}>
        {unit} {sectionIndex + 1} · {en ? "Content" : "Nội dung"}
      </option>
      {section.groups?.map((group, index) => (
        <option key={group.id} value={targets.push({ sectionIndex, groupId: group.id })}>
          {en ? "Group" : "Nhóm"} {index + 1} · {group.title || group.type.replaceAll("_", " ")}
        </option>
      ))}
      {section.questions.map(question => {
        const issues = questionIssues(section, question, report, en);
        return (
          <option key={question.id} value={targets.push(questionTarget(section, sectionIndex, question.id))}>
            {en ? "Question" : "Câu"} {question.number}
            {issues.length ? ` · ${issues.join(", ")}` : question.prompt ? ` · ${question.prompt.slice(0, 64)}` : ""}
          </option>
        );
      })}
    </optgroup>
  ));

  return (
    <select
      value=""
      aria-label={en ? "Jump to a section, group or question" : "Đi đến phần, nhóm hoặc câu hỏi"}
      onChange={event => {
        const selected = targets[Number(event.target.value) - 1];
        if (selected) onJump(selected);
      }}
    >
      <option disabled value="">P{active + 1} · {en ? "Jump to" : "Đi đến"}</option>
      {content}
    </select>
  );
}
