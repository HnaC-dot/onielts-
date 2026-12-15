import Link from "next/link";
import { getQuestionTypeLabel } from "@/lib/progress-shared";
import type { GradedTestResult } from "@/lib/test-grader";
import type { QuestionType } from "@/lib/types";
import { Card } from "@/components/ui/card";

export function ListeningReviewSummary({ graded, isEn }: { graded: GradedTestResult; isEn: boolean }) {
  const wrong = graded.details.filter(item => !item.isCorrect && item.userAnswer.trim()).length;
  const unanswered = graded.details.filter(item => !item.userAnswer.trim()).length;
  return <Card id="test-result-summary" className="shrink-0 space-y-2 px-4 py-2.5 text-xs">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <strong className="text-sm">{isEn ? "Results" : "Kết quả"}</strong>
      {graded.bandScore !== null && <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100">
        {isEn ? "Est. Band" : "Band ước tính"} {graded.bandScore.toFixed(1)}
      </span>}
      <span>{isEn ? "Correct" : "Đúng"} <strong>{graded.rawScore}/{graded.maxScore}</strong></span>
      <span>{isEn ? "Incorrect" : "Sai"} {wrong}</span>
      <span>{isEn ? "Unanswered" : "Bỏ trống"} {unanswered}</span>
      <span>{isEn ? "Accuracy" : "Độ chính xác"} {graded.accuracyPercent}%</span>
    </div>
    <details>
      <summary className="cursor-pointer font-semibold text-emerald-700 hover:underline dark:text-emerald-300">
        {isEn ? "Part results and accuracy analysis" : "Kết quả theo Part và phân tích độ chính xác"}
      </summary>
      <div className="mt-2 grid gap-3 border-t pt-2 sm:grid-cols-2">
        <ul className="space-y-1">{graded.breakdownByPart?.map(part => <li key={part.sectionId} className="flex justify-between gap-2">
          <span>{part.title}</span><strong>{part.correct}/{part.total}</strong>
        </li>)}</ul>
        <ul className="space-y-1">{Object.entries(graded.breakdownByType).map(([type, stat]) => <li key={type} className="flex justify-between gap-2">
          <span>{getQuestionTypeLabel(type as QuestionType, isEn)}</span><strong>{stat.correct}/{stat.total}</strong>
        </li>)}</ul>
        <Link href="/progress" className="font-semibold text-emerald-700 underline dark:text-emerald-300">{isEn ? "Learning progress" : "Tiến độ học tập"}</Link>
      </div>
    </details>
  </Card>;
}
