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
  activeQuestionId?: string | null;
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
  activeQuestionId = null,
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

  const fullTitle = graded
    ? isEn
      ? `Answer Navigator (${subsetSummary ? subsetSummary.rawScore : graded.rawScore}/${navigatorItems.length} correct)`
      : `Chuyển nhanh chữa bài (Đúng ${subsetSummary ? subsetSummary.rawScore : graded.rawScore}/${navigatorItems.length})`
    : `${isEn ? "Question Navigator" : "Bảng chuyển nhanh câu hỏi"} (${scopedAnsweredCount}/${navigatorItems.length})`;

  const reviewFilterTabs = graded
    ? [
        {
          id: "all" as const,
          label: isEn ? `All (${navigatorItems.length})` : `Tất cả (${navigatorItems.length})`,
        },
        {
          id: "wrong" as const,
          label: isEn ? `Wrong (${wrongItems.length})` : `Sai (${wrongItems.length})`,
        },
        {
          id: "blank" as const,
          label: isEn ? `Blank (${blankItems.length})` : `Bỏ trống (${blankItems.length})`,
        },
        ...(flaggedItems.length > 0
          ? [
              {
                id: "flagged" as const,
                label: isEn ? `Flagged (${flaggedItems.length})` : `Đánh dấu (${flaggedItems.length})`,
              },
            ]
          : []),
      ]
    : [];

  const renderNumberStrip = () => {
    if (filteredNavItems.length === 0) {
      return (
        <p className="py-0.5 text-xs text-slate-500">
          {isEn ? "No questions in this filter." : "Không có câu nào trong bộ lọc này."}
        </p>
      );
    }

    return (
      <div className="flex min-w-0 flex-1 items-center gap-1 px-0.5 py-0.5 max-sm:flex-nowrap max-sm:overflow-x-auto sm:flex-wrap lg:flex-nowrap lg:gap-[2px] lg:overflow-x-auto xl:gap-1 [scrollbar-width:thin]">
        {filteredNavItems.map(({ q, secIdx }, idx) => {
          const prevSecIdx = idx > 0 ? filteredNavItems[idx - 1].secIdx : secIdx;
          const showSectionDivider = idx > 0 && secIdx !== prevSecIdx;
          const answered = Object.hasOwn(scopedAnswers, q.id);
          const isFlagged = Boolean(flagged[q.id]);
          const detail = detailsByQuestionId.get(q.id);

          let cls =
            "border-slate-200 bg-white text-slate-700 hover:border-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300";
          if (detail) {
            if (detail.isCorrect) {
              cls = "border-emerald-700 bg-emerald-700 text-white";
            } else if (!detail.userAnswer.trim()) {
              cls =
                "border-red-400 bg-slate-100 text-red-700 dark:border-red-500/80 dark:bg-slate-900 dark:text-red-300";
            } else {
              cls = "border-red-600 bg-red-600 text-white";
            }
          } else if (isFlagged && answered) {
            cls =
              "border-amber-500 bg-emerald-700 text-white ring-1 ring-amber-400/80";
          } else if (isFlagged) {
            cls =
              "border-amber-400 bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200";
          } else if (answered) {
            cls = "border-emerald-700 bg-emerald-700 text-white";
          }

          return (
            <React.Fragment key={q.id}>
              {showSectionDivider && (
                <span
                  aria-hidden="true"
                  className="mx-0.5 hidden h-3.5 w-px shrink-0 bg-slate-300/80 lg:block dark:bg-slate-700"
                />
              )}
              <button
                type="button"
                aria-current={q.id === activeQuestionId ? "location" : undefined}
                data-nav-active={q.id === activeQuestionId ? "true" : undefined}
                onClick={() => onJumpToQuestion(q.id, secIdx)}
                className={`relative flex items-center justify-center rounded-md border font-bold tabular-nums leading-none transition cursor-pointer max-sm:h-11 max-sm:w-11 max-sm:shrink-0 max-sm:text-xs sm:h-9 sm:min-w-9 sm:px-1 sm:text-xs lg:h-7 lg:w-auto lg:min-w-[24px] lg:max-w-9 lg:flex-1 lg:px-0 lg:text-[11px] ${cls} ${
                  q.id === activeQuestionId
                    ? "ring-2 ring-emerald-500 ring-offset-1 dark:ring-emerald-400 dark:ring-offset-slate-900"
                    : secIdx === effectiveSectionIdx
                    ? "ring-1 ring-emerald-500/45"
                    : "opacity-80 hover:opacity-100"
                }`}
              >
                {q.number}
                {isFlagged && (
                  <span
                    aria-hidden="true"
                    title={isEn ? "Flagged during exam" : "Đã đánh dấu khi làm"}
                    className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-amber-400 ring-1 ring-white dark:ring-slate-900"
                  />
                )}
              </button>
            </React.Fragment>
          );
        })}
      </div>
    );
  };

  // Graded review mode: slim 20px filter header + full-width auto-resizing 1–40 bar
  if (graded) {
    return (
      <Card className={`shrink-0 ${focusMode ? "px-2 py-1.5 sm:px-2.5" : "px-2.5 py-1.5 sm:px-3"}`}>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
            <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span>{fullTitle}</span>
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {reviewFilterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onReviewFilterChange(tab.id)}
                  className={`whitespace-nowrap rounded-md px-2 py-1 max-sm:min-h-9 text-[11px] sm:text-[10px] font-bold transition cursor-pointer ${
                    reviewFilter === tab.id
                      ? tab.id === "wrong"
                        ? "bg-red-600 text-white"
                        : "bg-emerald-700 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="hidden items-center gap-2 text-[10px] sm:flex">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="h-2 w-2 rounded-full bg-emerald-600" />
                {isEn ? "Correct" : "Đúng"}
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                {isEn ? "Wrong" : "Sai"}
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="h-2 w-2 rounded-full border-2 border-red-400 bg-slate-100 dark:bg-slate-800" />
                {isEn ? "Blank" : "Bỏ trống"}
              </span>
            </div>
          </div>
        </div>
        {renderNumberStrip()}
      </Card>
    );
  }

  // Exam mode: ultra-compact single-row fluid 1–40 bar (~36–40px tall on lg+)
  return (
    <Card className={`shrink-0 ${focusMode ? "px-2 py-1.5 sm:px-2.5" : "px-2.5 py-1.5 sm:px-3"}`}>
      <div className="flex items-center gap-1.5 sm:gap-2">
        <span
          className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300"
          title={fullTitle}
        >
          <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span className="sr-only">{fullTitle}</span>
          <span aria-hidden="true" className="tabular-nums font-bold text-slate-800 dark:text-slate-100">
            {scopedAnsweredCount}/{navigatorItems.length}
          </span>
        </span>

        {renderNumberStrip()}

        <div className="hidden shrink-0 items-center gap-2 text-[10px] text-slate-500 2xl:flex">
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            {isEn ? "Answered" : "Đã làm"}
          </span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            {isEn ? "Flagged" : "Đánh dấu"}
          </span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="h-2 w-2 rounded-full border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900" />
            {isEn ? "Unanswered" : "Chưa làm"}
          </span>
        </div>
      </div>
    </Card>
  );
}
