"use client";

import React from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import type { IeltsTest, QuestionType } from "@/lib/types";
import type { GradedTestResult } from "@/lib/test-grader";
import type { computeSubsetGradingSummary } from "@/lib/exam-session";
import { getQuestionTypeLabel } from "@/lib/progress-shared";
import { analyzeReadingPacing } from "@/lib/time-analytics";
import { ChallengeInviteButton } from "./challenge-banner";
import { TimePacingCard } from "./time-pacing-card";
import { Card } from "@/components/ui/card";

export type SubsetGradingSummary = ReturnType<typeof computeSubsetGradingSummary>;

export interface GradedResultSummaryProps {
  test: IeltsTest;
  graded: GradedTestResult;
  subsetSummary: SubsetGradingSummary | null;
  scopedQuestionIds: Set<string>;
  collapsed: boolean;
  onToggleCollapsed: (collapsed: boolean) => void;
  onSwitchToFullTest: () => void;
  onRetake?: () => void;
  isDaily: boolean;
  isEn: boolean;
  durationSeconds: number;
  distractionCount: number;
  usedFocusLock: boolean;
}

export function GradedResultSummary({
  test,
  graded,
  subsetSummary,
  scopedQuestionIds,
  collapsed,
  onToggleCollapsed,
  onSwitchToFullTest,
  onRetake,
  isDaily,
  isEn,
  durationSeconds,
  distractionCount,
  usedFocusLock,
}: GradedResultSummaryProps) {
  const scopedDetails = subsetSummary
    ? graded.details.filter((d) => scopedQuestionIds.has(d.questionId))
    : graded.details;
  const detailById = new Map(scopedDetails.map((d) => [d.questionId, d]));
  const wrongCount = scopedDetails.filter((d) => !d.isCorrect && d.userAnswer.trim()).length;
  const blankCount = scopedDetails.filter((d) => !d.userAnswer.trim()).length;
  const missedCount = wrongCount + blankCount;
  const raw = subsetSummary ? subsetSummary.rawScore : graded.rawScore;
  const max = subsetSummary ? subsetSummary.maxScore : graded.maxScore;
  const pct = subsetSummary ? subsetSummary.accuracyPercent : graded.accuracyPercent;

  const breakdownByPassage = test.sections
    .map((sec, idx) => {
      const secQuestions = subsetSummary
        ? sec.questions.filter((q) => scopedQuestionIds.has(q.id))
        : sec.questions;
      if (secQuestions.length === 0) return null;
      const correct = secQuestions.filter((q) => detailById.get(q.id)?.isCorrect).length;
      const cleanTitle = sec.title?.trim() || `Passage ${idx + 1}`;
      return {
        sectionId: sec.id,
        title: cleanTitle,
        correct,
        total: secQuestions.length,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const breakdownByType = subsetSummary
    ? subsetSummary.breakdownByType
    : graded.breakdownByType;

  const pacing =
    test.skill === "reading"
      ? analyzeReadingPacing(test.sections, graded.sectionDurations)
      : null;

  const hasOfficialBand = !subsetSummary && graded.isFullIeltsTest && graded.bandScore !== null;

  return (
    <Card
      id="test-result-summary"
      className="scroll-mt-44 shrink-0 space-y-2.5 border-emerald-200/90 bg-gradient-to-r from-emerald-50/70 via-white to-white px-3.5 py-2.5 text-xs shadow-xs dark:border-emerald-900/60 dark:from-emerald-950/35 dark:via-slate-900 dark:to-slate-900"
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Prominent Band / Accuracy score + Correct / Wrong / Blank stats */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <div className="flex items-center gap-2.5">
            {hasOfficialBand && graded.bandScore !== null ? (
              <div className="inline-flex items-baseline gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-white shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">
                  Band
                </span>
                <span className="text-lg font-extrabold leading-none tabular-nums">
                  {graded.bandScore.toFixed(1)}
                </span>
              </div>
            ) : (
              <div className="inline-flex items-baseline gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-white shadow-2xs dark:bg-emerald-700">
                <span className="text-lg font-extrabold leading-none tabular-nums">
                  {pct}%
                </span>
              </div>
            )}

            <div className="min-w-0">
              <strong className="block text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                {subsetSummary
                  ? isEn
                    ? "Practice Result"
                    : "Kết quả luyện tập"
                  : isEn
                  ? "Reading Result"
                  : "Kết quả Reading"}
              </strong>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                <span className="text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {isEn ? "Correct" : "Đúng"} <strong>{raw}/{max}</strong>
                </span>
                <span className="text-red-600 dark:text-red-400 tabular-nums">
                  {isEn ? "Wrong" : "Sai"} <strong>{wrongCount}</strong>
                </span>
                <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                  {isEn ? "Blank" : "Trống"} <strong>{blankCount}</strong>
                </span>
              </div>
            </div>
          </div>

          {(distractionCount > 0 || usedFocusLock) && (
            <span className="rounded-lg border border-slate-200 bg-white/90 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
              {isEn ? `Left room: ${distractionCount}` : `Số lần rời phòng thi: ${distractionCount}`}
            </span>
          )}

          <button
            type="button"
            aria-expanded={!collapsed}
            onClick={() => onToggleCollapsed(!collapsed)}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
          >
            <span aria-hidden="true" className="text-[10px]">
              {collapsed ? "▸" : "▾"}
            </span>
            {collapsed
              ? isEn
                ? "Breakdown"
                : "Phân tích chi tiết"
              : isEn
              ? "Collapse score breakdown"
              : "Thu gọn bảng điểm"}
          </button>
        </div>

        {/* Right: Clean touch-friendly actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          {missedCount > 0 && (
            <Link
              href="/mistakes"
              className="inline-flex min-h-8 items-center rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
            >
              {isEn ? "Practice Mistakes →" : "Luyện lại câu sai →"}
            </Link>
          )}
          {subsetSummary && (
            <button
              type="button"
              onClick={onSwitchToFullTest}
              className="inline-flex min-h-8 items-center rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
            >
              {isEn ? "Full 40Q" : "Thi đủ đề 40 câu"}
            </button>
          )}
          {!isDaily && onRetake && (
            <button
              type="button"
              onClick={onRetake}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {isEn ? "Retake" : "Làm lại"}
            </button>
          )}
          <ChallengeInviteButton
            pathname={isDaily ? "/daily-exam" : `/tests/${test.slug}`}
            testTitle={isEn ? test.title_en : test.title_vi}
            bandScore={subsetSummary ? null : graded.bandScore}
            rawScore={raw}
            maxScore={max}
            durationSeconds={durationSeconds}
            isEn={isEn}
            className="min-h-8 h-auto rounded-lg px-2.5 py-1 text-xs font-bold"
          />
          <Link
            href="/progress"
            className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700"
          >
            {isEn ? "Progress →" : "Tiến độ →"}
          </Link>
        </div>
      </div>

      {!collapsed && (
        <div className="space-y-2.5 border-t border-slate-200 pt-2.5 dark:border-slate-800">
          {subsetSummary ? (
            <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
              {isEn
                ? "Part/Group practice mode: switch to Full Test (40 questions) for an official IELTS Band score."
                : "Chế độ luyện từng phần / theo dạng: chuyển sang Thi đủ đề 40 câu để quy đổi Band IELTS chính thức."}
            </p>
          ) : !graded.isFullIeltsTest ? (
            <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
              {isEn
                ? "Short practice sprint (< 40 questions): official IELTS Band score is only calculated on full 40-question tests."
                : "Đề rút gọn (< 40 câu): chỉ hiển thị tỷ lệ % chính xác, không quy đổi Band IELTS chính thức."}
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <ul className="space-y-1">
              {breakdownByPassage.map((part) => (
                <li key={part.sectionId} className="flex justify-between gap-2">
                  <span className="min-w-0 truncate">{part.title}</span>
                  <strong className="shrink-0 tabular-nums">
                    {part.correct}/{part.total}
                  </strong>
                </li>
              ))}
            </ul>
            <ul className="space-y-1">
              {Object.entries(breakdownByType).map(([type, stat]) => {
                if (!stat) return null;
                return (
                  <li key={type} className="flex justify-between gap-2">
                    <span>{getQuestionTypeLabel(type as QuestionType, isEn)}</span>
                    <strong className="shrink-0 tabular-nums">
                      {stat.correct}/{stat.total}
                    </strong>
                  </li>
                );
              })}
            </ul>
          </div>

          {pacing && <TimePacingCard report={pacing} isEn={isEn} />}
        </div>
      )}
    </Card>
  );
}
