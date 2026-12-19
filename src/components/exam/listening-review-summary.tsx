"use client";

import React, { useState } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { getQuestionTypeLabel } from "@/lib/progress-shared";
import type { GradedTestResult } from "@/lib/test-grader";
import type { QuestionType } from "@/lib/types";
import { ChallengeInviteButton } from "./challenge-banner";
import { Card } from "@/components/ui/card";

export function ListeningReviewSummary({
  graded,
  isEn,
  isSubsetPractice = false,
  onSwitchToFullTest,
  onRetake,
  challengePathname,
  challengeTitle,
  durationSeconds,
  distractionCount = 0,
  usedFocusLock = false,
}: {
  graded: GradedTestResult;
  isEn: boolean;
  isSubsetPractice?: boolean;
  onSwitchToFullTest?: () => void;
  onRetake?: () => void;
  challengePathname?: string;
  challengeTitle?: string;
  durationSeconds?: number;
  distractionCount?: number;
  usedFocusLock?: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const wrong = graded.details.filter((item) => !item.isCorrect && item.userAnswer.trim()).length;
  const unanswered = graded.details.filter((item) => !item.userAnswer.trim()).length;
  const hasOfficialBand = graded.bandScore !== null && !isSubsetPractice;

  return (
    <Card
      id="test-result-summary"
      className="shrink-0 space-y-2.5 border-emerald-200/90 bg-gradient-to-r from-emerald-50/70 via-white to-white px-3.5 py-2.5 text-xs shadow-xs dark:border-emerald-900/60 dark:from-emerald-950/35 dark:via-slate-900 dark:to-slate-900"
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Prominent Score Badge + Stats */}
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
                  {graded.accuracyPercent}%
                </span>
              </div>
            )}

            <div className="min-w-0">
              <strong className="block text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                {isSubsetPractice
                  ? isEn
                    ? "Practice Result"
                    : "Kết quả luyện tập"
                  : isEn
                  ? "Listening Result"
                  : "Kết quả Listening"}
              </strong>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                <span className="text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {isEn ? "Correct" : "Đúng"} <strong>{graded.rawScore}/{graded.maxScore}</strong>
                </span>
                <span className="text-red-600 dark:text-red-400 tabular-nums">
                  {isEn ? "Wrong" : "Sai"} <strong>{wrong}</strong>
                </span>
                <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                  {isEn ? "Blank" : "Trống"} <strong>{unanswered}</strong>
                </span>
              </div>
            </div>
          </div>

          {(distractionCount > 0 || usedFocusLock) && (
            <span className="rounded-lg border border-slate-200 bg-white/90 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
              {isEn ? `Left room: ${distractionCount}` : `Rời phòng thi: ${distractionCount}`}
            </span>
          )}

          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
          >
            <span aria-hidden="true" className="text-[10px]">
              {expanded ? "▾" : "▸"}
            </span>
            {expanded
              ? isEn
                ? "Hide breakdown"
                : "Thu gọn bảng điểm"
              : isEn
              ? "Breakdown"
              : "Phân tích chi tiết"}
          </button>
        </div>

        {/* Right: Touch-friendly Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          {wrong + unanswered > 0 && (
            <Link
              href="/mistakes"
              className="inline-flex min-h-8 items-center rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
            >
              {isEn ? "Practice Mistakes →" : "Luyện lại câu sai →"}
            </Link>
          )}
          {isSubsetPractice && onSwitchToFullTest && (
            <button
              type="button"
              onClick={onSwitchToFullTest}
              className="inline-flex min-h-8 items-center rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
            >
              {isEn ? "Full 40Q" : "Thi đủ đề 40 câu"}
            </button>
          )}
          {onRetake && (
            <button
              type="button"
              onClick={onRetake}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {isEn ? "Retake" : "Làm lại"}
            </button>
          )}
          {challengePathname && challengeTitle && (
            <ChallengeInviteButton
              pathname={challengePathname}
              testTitle={challengeTitle}
              bandScore={isSubsetPractice ? null : graded.bandScore}
              rawScore={graded.rawScore}
              maxScore={graded.maxScore}
              durationSeconds={durationSeconds ?? null}
              isEn={isEn}
              className="min-h-8 h-auto rounded-lg px-2.5 py-1 text-xs font-bold"
            />
          )}
          <Link
            href="/progress"
            className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700"
          >
            {isEn ? "Progress →" : "Tiến độ →"}
          </Link>
        </div>
      </div>

      {expanded && (
        <div className="space-y-2 border-t border-slate-200 pt-2.5 dark:border-slate-800">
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
