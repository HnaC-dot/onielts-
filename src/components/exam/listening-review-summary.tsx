"use client";

import React, { useState } from "react";
import Link from "next/link";
import { getQuestionTypeLabel } from "@/lib/progress-shared";
import type { GradedTestResult } from "@/lib/test-grader";
import type { QuestionType } from "@/lib/types";
import { Card } from "@/components/ui/card";

export function ListeningReviewSummary({
  graded,
  isEn,
  isSubsetPractice = false,
  onSwitchToFullTest,
  distractionCount = 0,
  usedFocusLock = false,
}: {
  graded: GradedTestResult;
  isEn: boolean;
  isSubsetPractice?: boolean;
  onSwitchToFullTest?: () => void;
  distractionCount?: number;
  usedFocusLock?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const wrong = graded.details.filter((item) => !item.isCorrect && item.userAnswer.trim()).length;
  const unanswered = graded.details.filter((item) => !item.userAnswer.trim()).length;
  return (
    <Card
      id="test-result-summary"
      className="shrink-0 space-y-2 border-emerald-200/80 bg-emerald-50/40 px-3 py-1.5 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/25"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <strong className="text-xs sm:text-sm text-slate-900 dark:text-white">
            {isSubsetPractice
              ? isEn
                ? "Practice"
                : "Kết quả luyện"
              : isEn
              ? "Listening"
              : "Kết quả Listening"}
          </strong>
          {graded.bandScore !== null && !isSubsetPractice ? (
            <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-extrabold text-white">
              Band {graded.bandScore.toFixed(1)}
            </span>
          ) : (
            <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white dark:bg-emerald-700">
              {graded.accuracyPercent}%
            </span>
          )}
          <span className="text-emerald-700 dark:text-emerald-300 tabular-nums">
            {isEn ? "Correct" : "Đúng"} <strong>{graded.rawScore}/{graded.maxScore}</strong>
          </span>
          <span className="text-red-600 dark:text-red-400 tabular-nums">
            {isEn ? "Wrong" : "Sai"} <strong>{wrong}</strong>
          </span>
          <span className="text-slate-600 dark:text-slate-300 tabular-nums">
            {isEn ? "Blank" : "Trống"} <strong>{unanswered}</strong>
          </span>
          {(distractionCount > 0 || usedFocusLock) && (
            <span className="rounded border border-slate-200 bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300">
              {isEn ? `Left room: ${distractionCount}` : `Rời phòng thi: ${distractionCount}`}
            </span>
          )}
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-emerald-200/80 bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900/80 dark:text-emerald-300 cursor-pointer"
          >
            <span aria-hidden="true" className="text-[10px]">
              {expanded ? "▾" : "▸"}
            </span>
            {expanded
              ? isEn
                ? "Hide breakdown"
                : "Thu gọn"
              : isEn
              ? "Breakdown"
              : "Phân tích"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {wrong + unanswered > 0 && (
            <Link
              href="/mistakes"
              className="inline-flex items-center rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
            >
              {isEn ? "Practice Mistakes →" : "Luyện lại câu sai →"}
            </Link>
          )}
          {isSubsetPractice && onSwitchToFullTest && (
            <button
              type="button"
              onClick={onSwitchToFullTest}
              className="inline-flex items-center rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
            >
              {isEn ? "Full 40Q" : "Thi đủ đề 40 câu"}
            </button>
          )}
          <Link
            href="/progress"
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
          >
            {isEn ? "Progress →" : "Tiến độ →"}
          </Link>
        </div>
      </div>

      {expanded && (
        <div className="space-y-2 border-t border-slate-200 pt-2 dark:border-slate-800">
          {isSubsetPractice && (
            <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
              {isEn
                ? "Group practice mode: switch to Full Test (40 questions) for an official IELTS Band score."
                : "Chế độ luyện theo dạng: chuyển sang Thi đủ đề 40 câu để quy đổi Band IELTS chính thức."}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <ul className="space-y-1">
              {graded.breakdownByPart?.map((part) => (
                <li key={part.sectionId} className="flex justify-between gap-2">
                  <span>{part.title}</span>
                  <strong className="tabular-nums">
                    {part.correct}/{part.total}
                  </strong>
                </li>
              ))}
            </ul>
            <ul className="space-y-1">
              {Object.entries(graded.breakdownByType).map(([type, stat]) => (
                <li key={type} className="flex justify-between gap-2">
                  <span>{getQuestionTypeLabel(type as QuestionType, isEn)}</span>
                  <strong className="tabular-nums">
                    {stat.correct}/{stat.total}
                  </strong>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Card>
  );
}
