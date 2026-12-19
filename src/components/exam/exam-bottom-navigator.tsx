"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, FileText, LayoutGrid } from "lucide-react";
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
  const [expandedGrid, setExpandedGrid] = useState(false);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const activeSectionFirstBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevSectionIdxRef = useRef<number>(effectiveSectionIdx);

  const detailsByQuestionId = useMemo(
    () => new Map((graded?.details ?? []).map((item) => [item.questionId, item])),
    [graded]
  );

  // Smoothly scroll the horizontal 1-row dock so the newly selected Passage/Part starts in view
  useEffect(() => {
    if (prevSectionIdxRef.current === effectiveSectionIdx) return;
    prevSectionIdxRef.current = effectiveSectionIdx;
    if (expandedGrid) return;
    const strip = stripRef.current;
    const btn = activeSectionFirstBtnRef.current;
    if (!strip || !btn) return;
    strip.scrollTo({
      left: Math.max(0, btn.offsetLeft - 12),
      behavior: "smooth",
    });
  }, [effectiveSectionIdx, expandedGrid]);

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

  const renderLegend = (visibilityClass: string) =>
    graded ? (
      <div className={`${visibilityClass} items-center gap-2.5 text-[11px] text-slate-500`}>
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
    ) : (
      <div className={`${visibilityClass} items-center gap-2.5 text-[11px] text-slate-500`}>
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
    );

  const renderQuestionButtons = (wrapMode: boolean) => {
    if (filteredNavItems.length === 0) {
      return (
        <p className="py-1 text-xs text-slate-500">
          {isEn ? "No questions in this filter." : "Không có câu nào trong bộ lọc này."}
        </p>
      );
    }

    let boundActiveSectionFirst = false;

    return (
      <div
        ref={wrapMode ? undefined : stripRef}
        className={
          wrapMode
            ? "flex flex-wrap items-center gap-1.5"
            : "flex min-w-0 flex-1 flex-nowrap items-center gap-1 overflow-x-auto py-0.5 [scrollbar-width:thin]"
        }
      >
        {filteredNavItems.map(({ q, secIdx }, idx) => {
          const prevSecIdx = idx > 0 ? filteredNavItems[idx - 1].secIdx : secIdx;
          const showSectionDivider = !wrapMode && idx > 0 && secIdx !== prevSecIdx;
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

          let attachActiveRef = false;
          if (!boundActiveSectionFirst && secIdx === effectiveSectionIdx) {
            boundActiveSectionFirst = true;
            attachActiveRef = true;
          }

          return (
            <React.Fragment key={q.id}>
              {showSectionDivider && (
                <span
                  aria-hidden="true"
                  className="mx-0.5 h-4 w-px shrink-0 bg-slate-200 dark:bg-slate-700"
                />
              )}
              <button
                ref={
                  attachActiveRef
                    ? (el) => {
                        activeSectionFirstBtnRef.current = el;
                      }
                    : undefined
                }
                type="button"
                onClick={() => onJumpToQuestion(q.id, secIdx)}
                className={`relative flex shrink-0 items-center justify-center rounded-md border font-bold transition cursor-pointer ${
                  wrapMode
                    ? "h-8 w-8 text-xs"
                    : "h-[30px] min-w-[30px] px-1 text-[11px] max-sm:h-8 max-sm:min-w-8"
                } ${cls} ${
                  secIdx === effectiveSectionIdx
                    ? "ring-1 ring-emerald-500/45"
                    : "opacity-75 hover:opacity-100"
                }`}
              >
                {q.number}
                {isFlagged && (
                  <span
                    aria-hidden="true"
                    title={isEn ? "Flagged during exam" : "Đã đánh dấu khi làm"}
                    className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-amber-400 ring-1 ring-white dark:ring-slate-900"
                  />
                )}
              </button>
            </React.Fragment>
          );
        })}
      </div>
    );
  };

  const toggleGridButton = (
    <button
      type="button"
      onClick={() => setExpandedGrid((prev) => !prev)}
      aria-expanded={expandedGrid}
      aria-label={
        expandedGrid
          ? isEn
            ? "Collapse question strip to one row"
            : "Thu gọn thành 1 hàng"
          : isEn
            ? "Expand full question grid"
            : "Mở rộng lưới toàn bộ câu hỏi"
      }
      title={
        expandedGrid
          ? isEn
            ? "Collapse to 1 row"
            : "Thu gọn 1 hàng"
          : isEn
            ? "Show full grid"
            : "Mở lưới tất cả câu"
      }
      className="inline-flex h-[30px] shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-600 transition hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 cursor-pointer"
    >
      {expandedGrid ? (
        <ChevronDown className="h-3.5 w-3.5" />
      ) : (
        <LayoutGrid className="h-3.5 w-3.5" />
      )}
      <span className="hidden xl:inline">
        {expandedGrid ? (isEn ? "1 row" : "1 hàng") : isEn ? "Grid" : "Lưới"}
      </span>
    </button>
  );

  // Expanded multi-row grid mode (on-demand toggle)
  if (expandedGrid) {
    return (
      <Card className={`shrink-0 ${focusMode ? "px-3 py-2" : "px-3.5 py-2.5"}`}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
            <FileText className="h-3.5 w-3.5 text-emerald-600" />
            {fullTitle}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {graded && (
              <div className="flex flex-wrap items-center gap-1">
                {reviewFilterTabs.map((tab) => (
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
            )}
            {renderLegend("hidden sm:flex")}
            {toggleGridButton}
          </div>
        </div>
        {renderQuestionButtons(true)}
      </Card>
    );
  }

  // Default: compact 1-row CDI Dock (~44px tall across iPad Mini landscape -> 4K desktop)
  return (
    <Card className={`shrink-0 ${focusMode ? "px-2.5 py-1.5" : "px-3 py-1.5"}`}>
      <div
        className={`flex items-center gap-2 ${
          graded ? "flex-wrap md:flex-nowrap" : "flex-nowrap"
        }`}
      >
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300"
            title={fullTitle}
          >
            <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span className="sr-only">{fullTitle}</span>
            {!graded && (
              <span
                aria-hidden="true"
                className="tabular-nums text-[11px] font-bold text-slate-800 dark:text-slate-100"
              >
                {scopedAnsweredCount}/{navigatorItems.length}
              </span>
            )}
          </span>
          {graded && (
            <div className="flex items-center gap-1">
              {reviewFilterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onReviewFilterChange(tab.id)}
                  className={`whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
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
          )}
        </div>

        {renderQuestionButtons(false)}

        <div className="flex shrink-0 items-center gap-2">
          {renderLegend("hidden 2xl:flex")}
          {toggleGridButton}
        </div>
      </div>
    </Card>
  );
}
