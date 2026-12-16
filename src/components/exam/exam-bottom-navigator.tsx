"use client";

import React, { useMemo } from "react";
import { FileText } from "lucide-react";
import type { TestQuestion } from "@/lib/types";
import type { GradedTestResult } from "@/lib/test-grader";
import type { SubsetGradingSummary } from "./graded-result-summary";
import { Card } from "@/components/ui/card";

export type ExamReviewFilter = "all" | "wrong" | "blank" | "flagged";

export interface ExamNavigatorItem {
  q: TestQuestion;
  secIdx: number;
}

export interface ExamBottomNavigatorProps {
  navigatorItems: ExamNavigatorItem[];
  scopedAnswers: Record<string, string>;
  scopedAnsweredCount: number;
  flagged: Record<string, boolean>;
  graded: GradedTestResult | null;
  subsetSummary: SubsetGradingSummary | null;
  reviewFilter: ExamReviewFilter;
  onReviewFilterChange: (filter: ExamReviewFilter) => void;
  effectiveSectionIdx: number;
  focusMode: boolean;
  isEn: boolean;
  onJumpToQuestion: (questionId: string, secIdx: number) => void;
}

export function ExamBottomNavigator({
  navigatorItems,
  scopedAnswers,
  scopedAnsweredCount,
  flagged,
  graded,
  subsetSummary,
  reviewFilter,
  onReviewFilterChange,
  effectiveSectionIdx,
  focusMode,
  isEn,
  onJumpToQuestion,
}: ExamBottomNavigatorProps) {
  const detailsByQuestionId = useMemo(
    () => new Map((graded?.details ?? []).map((item) => [item.questionId, item])),
    [graded]
  );

  const wrongItems = graded
    ? navigatorItems.filter(({ q }) => {
        const d = detailsByQuestionId.get(q.id);
        return Boolean(d && !d.isCorrect && d.userAnswer.trim());
      })
    : [];
  const blankItems = graded
    ? navigatorItems.filter(({ q }) => {
        const d = detailsByQuestionId.get(q.id);
        return Boolean(d && !d.userAnswer.trim());
      })
    : [];
  const flaggedItems = navigatorItems.filter(({ q }) => Boolean(flagged[q.id]));
  const filteredNavItems = graded
    ? reviewFilter === "wrong"
      ? wrongItems
      : reviewFilter === "blank"
      ? blankItems
      : reviewFilter === "flagged"
      ? flaggedItems
      : navigatorItems
    : navigatorItems;

  return (
    <Card className={`shrink-0 ${focusMode ? "p-2.5 sm:p-3" : "p-4"}`}>
      <div
        className={`flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 ${
          focusMode ? "mb-1.5 sm:mb-2.5" : "mb-2.5"
        }`}
      >
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
          <FileText className="h-4 w-4 text-emerald-600" />
          {graded
            ? isEn
              ? `Answer Navigator (${subsetSummary ? subsetSummary.rawScore : graded.rawScore}/${navigatorItems.length} correct)`
              : `Chuyển nhanh chữa bài (Đúng ${subsetSummary ? subsetSummary.rawScore : graded.rawScore}/${navigatorItems.length})`
            : `${isEn ? "Question Navigator" : "Bảng chuyển nhanh câu hỏi"} (${scopedAnsweredCount}/${navigatorItems.length})`}
        </span>
        {graded ? (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  {
                    id: "all" as const,
                    label: isEn
                      ? `All (${navigatorItems.length})`
                      : `Tất cả (${navigatorItems.length})`,
                  },
                  {
                    id: "wrong" as const,
                    label: isEn
                      ? `Wrong (${wrongItems.length})`
                      : `Sai (${wrongItems.length})`,
                  },
                  {
                    id: "blank" as const,
                    label: isEn
                      ? `Blank (${blankItems.length})`
                      : `Bỏ trống (${blankItems.length})`,
                  },
                  ...(flaggedItems.length > 0
                    ? [
                        {
                          id: "flagged" as const,
                          label: isEn
                            ? `Flagged (${flaggedItems.length})`
                            : `Đánh dấu (${flaggedItems.length})`,
                        },
                      ]
                    : []),
                ]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onReviewFilterChange(tab.id)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                    reviewFilter === tab.id
                      ? tab.id === "wrong"
                        ? "bg-red-600 text-white"
                        : "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="hidden sm:inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />{" "}
              {isEn ? "Correct" : "Đúng"}
            </span>
            <span className="hidden sm:inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" />{" "}
              {isEn ? "Wrong" : "Sai"}
            </span>
            <span className="hidden sm:inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full border-2 border-red-400 bg-slate-100 dark:bg-slate-800" />{" "}
              {isEn ? "Blank" : "Bỏ trống"}
            </span>
          </div>
        ) : (
          <div
            className={`${focusMode ? "hidden sm:flex" : "flex"} flex-wrap items-center gap-3 text-[11px]`}
          >
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />{" "}
              {isEn ? "Answered" : "Đã làm"}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />{" "}
              {isEn ? "Flagged" : "Đánh dấu"}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900" />{" "}
              {isEn ? "Unanswered" : "Chưa làm"}
            </span>
          </div>
        )}
      </div>

      {filteredNavItems.length === 0 ? (
        <p className="py-1.5 text-xs text-slate-500">
          {isEn ? "No questions in this filter." : "Không có câu nào trong bộ lọc này."}
        </p>
      ) : (
        <div
          className={
            focusMode
              ? "flex gap-1.5 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:pb-1 sm:flex-wrap"
              : "flex flex-wrap gap-1.5"
          }
        >
          {filteredNavItems.map(({ q, secIdx }) => {
            const answered = Object.hasOwn(scopedAnswers, q.id);
            const isFlagged = Boolean(flagged[q.id]);
            const detail = detailsByQuestionId.get(q.id);

            let cls =
              "border-slate-200 bg-white text-slate-700 hover:border-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300";
            if (detail) {
              if (detail.isCorrect) {
                cls = "border-emerald-600 bg-emerald-600 text-white";
              } else if (!detail.userAnswer.trim()) {
                cls =
                  "border-red-400 bg-slate-100 text-red-700 dark:border-red-500/80 dark:bg-slate-900 dark:text-red-300";
              } else {
                cls = "border-red-500 bg-red-500 text-white";
              }
            } else if (isFlagged && answered) {
              cls =
                "border-amber-500 bg-emerald-600 text-white ring-2 ring-amber-400/70";
            } else if (isFlagged) {
              cls =
                "border-amber-400 bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200";
            } else if (answered) {
              cls = "border-emerald-600 bg-emerald-600 text-white";
            }

            return (
              <button
                key={q.id}
                type="button"
                onClick={() => onJumpToQuestion(q.id, secIdx)}
                className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-bold transition cursor-pointer ${cls} ${
                  secIdx === effectiveSectionIdx
                    ? "ring-1 ring-emerald-500/40"
                    : "opacity-85"
                }`}
              >
                {q.number}
                {isFlagged && (
                  <span
                    aria-hidden="true"
                    title={isEn ? "Flagged during exam" : "Đã đánh dấu khi làm"}
                    className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-1 ring-white dark:ring-slate-900"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </Card>
  );
}
