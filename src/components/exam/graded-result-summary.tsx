"use client";

import React from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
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
  const wrongCount = scopedDetails.filter((d) => !d.isCorrect && d.userAnswer.trim()).length;
  const blankCount = scopedDetails.filter((d) => !d.userAnswer.trim()).length;
  const missedCount = wrongCount + blankCount;
  const raw = subsetSummary ? subsetSummary.rawScore : graded.rawScore;
  const max = subsetSummary ? subsetSummary.maxScore : graded.maxScore;
  const pct = subsetSummary ? subsetSummary.accuracyPercent : graded.accuracyPercent;

  return (
    <div className="shrink-0 space-y-4">
      {collapsed ? (
        <div
          id="test-result-summary"
          className="scroll-mt-44 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/40"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-extrabold text-white">
              {subsetSummary
                ? `${isEn ? "Practice" : "Luyện tập"} ${subsetSummary.accuracyPercent}%`
                : graded.isFullIeltsTest && graded.bandScore !== null
                ? `Band ${graded.bandScore.toFixed(1)}`
                : `${graded.accuracyPercent}%`}
            </span>
            <span className="font-bold text-slate-900 dark:text-white">
              {isEn
                ? `Score: ${raw}/${max} (${pct}%)`
                : `Đúng ${raw}/${max} câu (${pct}%)`}
            </span>
            {(distractionCount > 0 || usedFocusLock) && (
              <span className="rounded-lg border border-slate-200 bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300">
                {isEn
                  ? `Times left exam room: ${distractionCount}`
                  : `Số lần rời phòng thi: ${distractionCount}`}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {missedCount > 0 && (
              <Link
                href="/mistakes"
                className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
              >
                {isEn ? `Drill ${missedCount} Mistakes` : `Luyện ${missedCount} câu sai`}
              </Link>
            )}
            <Link
              href="/progress"
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              {isEn ? "Progress →" : "Xem Tiến độ →"}
            </Link>
            <button
              type="button"
              onClick={() => onToggleCollapsed(false)}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
            >
              {isEn ? "Expand score & breakdown" : "Xem bảng điểm"}
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div
          id="test-result-summary"
          className="scroll-mt-44 grid gap-5 lg:grid-cols-12"
        >
          <Card className="p-6 lg:col-span-5 flex items-center gap-5 bg-emerald-50/50 dark:bg-emerald-950/30">
            {subsetSummary ? (
              <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm dark:bg-emerald-700">
                <span className="text-[10px] font-semibold uppercase opacity-85">
                  {isEn ? "Practice" : "Luyện tập"}
                </span>
                <span className="text-3xl font-bold">
                  {subsetSummary.accuracyPercent}%
                </span>
              </div>
            ) : graded.isFullIeltsTest && graded.bandScore !== null ? (
              <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
                <span className="text-[11px] font-semibold uppercase opacity-85">
                  Band
                </span>
                <span className="text-4xl font-bold">
                  {graded.bandScore.toFixed(1)}
                </span>
              </div>
            ) : (
              <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm dark:bg-emerald-700">
                <span className="text-[10px] font-semibold uppercase opacity-85">
                  {isEn ? "Accuracy" : "Chính xác"}
                </span>
                <span className="text-3xl font-bold">
                  {graded.accuracyPercent}%
                </span>
              </div>
            )}
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {subsetSummary
                  ? isEn
                    ? "Practice Session Completed!"
                    : "Hoàn thành phiên luyện tập!"
                  : isEn
                  ? "Test Completed!"
                  : "Hoàn thành bài thi!"}
              </h2>
              <p className="mt-1 text-sm font-semibold text-slate-700 dark:text-slate-300">
                {isEn
                  ? `Correct ${raw}/${max} (${pct}%) · Wrong ${wrongCount} · Blank ${blankCount}`
                  : `Đúng ${raw}/${max} câu (${pct}%) · Sai ${wrongCount} · Bỏ trống ${blankCount}`}
              </p>
              {subsetSummary ? (
                <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                  {isEn
                    ? "Part/Group practice mode: switch to Full Test (40 questions) for an official IELTS Band score."
                    : "Chế độ luyện từng phần / theo dạng: chuyển sang Thi đủ đề 40 câu để tính Band IELTS chính thức."}
                </p>
              ) : !graded.isFullIeltsTest ? (
                <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                  {isEn
                    ? "Short practice sprint (< 40 questions): official IELTS Band score is only calculated on full 40-question tests."
                    : "Đề rút gọn (< 40 câu): chỉ hiển thị tỷ lệ % chính xác, không quy đổi Band IELTS chính thức."}
                </p>
              ) : null}
              {(distractionCount > 0 || usedFocusLock) && (
                <p className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300">
                  {isEn
                    ? `Times left exam room: ${distractionCount}`
                    : `Số lần rời phòng thi: ${distractionCount}`}
                </p>
              )}
              <p className="mt-1 text-xs text-slate-500">
                {isEn
                  ? "Review bilingual explanations (VI + EN) for every question below."
                  : "Xem đáp án và giải thích chi tiết song ngữ VI + EN cho từng câu bên dưới."}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link
                  href="/progress"
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  {isEn ? "View Learning Progress →" : "Xem Tiến độ học tập →"}
                </Link>
                {missedCount > 0 && (
                  <Link
                    href="/mistakes"
                    className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                  >
                    {isEn ? "Practice Mistakes →" : "Luyện lại câu sai →"}
                  </Link>
                )}
                <ChallengeInviteButton
                  pathname={isDaily ? "/daily-exam" : `/tests/${test.slug}`}
                  testTitle={isEn ? test.title_en : test.title_vi}
                  bandScore={subsetSummary ? null : graded.bandScore}
                  rawScore={raw}
                  maxScore={max}
                  durationSeconds={durationSeconds}
                  isEn={isEn}
                />
                {subsetSummary && (
                  <button
                    type="button"
                    onClick={onSwitchToFullTest}
                    className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
                  >
                    {isEn ? "Try Full 40-Q Test" : "Thi đủ đề 40 câu"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleCollapsed(true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                >
                  {isEn ? "Collapse score summary" : "Thu gọn bảng điểm"}
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </Card>

          <Card className="p-6 lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {isEn
                  ? "Mistake Analysis by Question Type"
                  : "Phân tích độ chính xác theo từng dạng câu hỏi"}
              </h3>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(
                subsetSummary
                  ? subsetSummary.breakdownByType
                  : graded.breakdownByType
              ).map(([type, stat]) => {
                if (!stat) return null;
                const typePct = Math.round(
                  (stat.correct / Math.max(1, stat.total)) * 100
                );
                return (
                  <div
                    key={type}
                    className="rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>
                        {getQuestionTypeLabel(type as QuestionType, isEn)}
                      </span>
                      <span
                        className={
                          typePct >= 70 ? "text-emerald-600" : "text-amber-600"
                        }
                      >
                        {stat.correct}/{stat.total} ({typePct}%)
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full ${
                          typePct >= 70 ? "bg-emerald-600" : "bg-amber-500"
                        }`}
                        style={{ width: `${typePct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {test.skill === "reading" && (() => {
            const pacing = analyzeReadingPacing(
              test.sections,
              graded.sectionDurations
            );
            return pacing ? (
              <TimePacingCard
                report={pacing}
                isEn={isEn}
                className="lg:col-span-12"
              />
            ) : null;
          })()}
        </div>
      )}
    </div>
  );
}
