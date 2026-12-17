"use client";

import React from "react";
import Link from "next/link";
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

  return (
    <Card
      id="test-result-summary"
      className="scroll-mt-44 shrink-0 space-y-2.5 border-emerald-200/80 bg-emerald-50/40 px-4 py-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/25"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <strong className="text-sm text-slate-900 dark:text-white">
            {subsetSummary
              ? isEn
                ? "Practice Results"
                : "Kết quả luyện tập"
              : isEn
              ? "Reading Results"
              : "Kết quả Reading"}
          </strong>
          {!subsetSummary && graded.isFullIeltsTest && graded.bandScore !== null ? (
            <span className="rounded-lg bg-emerald-600 px-2.5 py-0.5 font-extrabold text-white">
              Band {graded.bandScore.toFixed(1)}
            </span>
          ) : (
            <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 font-bold text-white dark:bg-emerald-700">
              {pct}%
            </span>
          )}
          <span className="text-emerald-700 dark:text-emerald-300">
            {isEn ? "Correct" : "Đúng"} <strong>{raw}/{max}</strong>
          </span>
          <span className="text-red-600 dark:text-red-400">
            {isEn ? "Wrong" : "Sai"} <strong>{wrongCount}</strong>
          </span>
          <span className="text-slate-600 dark:text-slate-300">
            {isEn ? "Blank" : "Bỏ trống"} <strong>{blankCount}</strong>
          </span>
          {(distractionCount > 0 || usedFocusLock) && (
            <span className="rounded-md border border-slate-200 bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300">
              {isEn ? `Left room: ${distractionCount}` : `Số lần rời phòng thi: ${distractionCount}`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {missedCount > 0 && (
            <Link
              href="/mistakes"
              className="inline-flex items-center rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
            >
              {isEn ? "Practice Mistakes →" : "Luyện lại câu sai →"}
            </Link>
          )}
          {subsetSummary && (
            <button
              type="button"
              onClick={onSwitchToFullTest}
              className="inline-flex items-center rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
            >
              {isEn ? "Try Full 40Q Test" : "Thi đủ đề 40 câu"}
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
            className="h-auto rounded-xl px-3 py-1.5 text-xs font-bold"
          />
          <Link
            href="/progress"
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
          >
            {isEn ? "Learning progress →" : "Xem Tiến độ →"}
          </Link>
        </div>
      </div>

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

      <div>
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={() => onToggleCollapsed(!collapsed)}
          className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-300 cursor-pointer"
        >
          <span aria-hidden="true" className="text-[10px]">
            {collapsed ? "▸" : "▾"}
          </span>
          {collapsed
            ? isEn
              ? "View Passage & question-type breakdown"
              : "Xem phân tích theo Passage và dạng câu hỏi"
            : isEn
            ? "Collapse score breakdown"
            : "Thu gọn bảng điểm & phân tích"}
        </button>

        {!collapsed && (
          <div className="mt-2 space-y-3 border-t border-slate-200 pt-2.5 dark:border-slate-800">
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
      </div>
    </Card>
  );
}
