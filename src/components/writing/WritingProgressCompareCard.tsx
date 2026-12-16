"use client";

import React, { useMemo, useState } from "react";
import { ArrowRight, ChevronDown, ChevronUp, GitCompare, TrendingUp } from "lucide-react";
import { computeSideBySideDiff } from "@/lib/writing-diff";
import {
  computeWritingBandDelta,
  formatBandDelta,
  type WritingAttemptSnapshot,
  type WritingCriteriaScoresSnapshot,
} from "@/lib/writing-rewrite-compare";
import type { TaskGradingResult } from "@/lib/writing.types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const CRITERION_LABELS: Record<
  keyof WritingCriteriaScoresSnapshot,
  { task1: string; task2: string }
> = {
  taskResponse: { task1: "Task Achievement", task2: "Task Response" },
  coherenceCohesion: { task1: "Coherence & Cohesion", task2: "Coherence & Cohesion" },
  lexicalResource: { task1: "Lexical Resource", task2: "Lexical Resource" },
  grammaticalRangeAccuracy: { task1: "Grammar (GRA)", task2: "Grammar (GRA)" },
};

export function WritingProgressCompareCard({
  previousAttempt,
  currentTask,
  currentOverallBand,
  currentEssay,
  partNumber,
}: {
  previousAttempt: WritingAttemptSnapshot;
  currentTask: TaskGradingResult;
  currentOverallBand: number;
  currentEssay: string;
  partNumber: 1 | 2;
}) {
  const [showDiff, setShowDiff] = useState(false);

  const delta = useMemo(
    () =>
      computeWritingBandDelta(
        previousAttempt,
        currentTask,
        currentOverallBand,
        currentEssay,
        partNumber
      ),
    [previousAttempt, currentTask, currentOverallBand, currentEssay, partNumber]
  );

  const diff = useMemo(
    () =>
      showDiff
        ? computeSideBySideDiff(previousAttempt.answers[partNumber] ?? "", currentEssay)
        : null,
    [showDiff, previousAttempt.answers, partNumber, currentEssay]
  );

  const deltaBadgeClass = (d: number) =>
    d > 0
      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
      : d < 0
      ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300";

  const criteriaKeys: Array<keyof WritingCriteriaScoresSnapshot> = [
    "taskResponse",
    "coherenceCohesion",
    "lexicalResource",
    "grammaticalRangeAccuracy",
  ];

  return (
    <Card className="border-emerald-200 bg-gradient-to-br from-emerald-50/60 via-white to-white p-4 sm:p-5 space-y-3.5 dark:border-emerald-900/70 dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
            <TrendingUp className="h-3.5 w-3.5" />
            So sánh tiến bộ · Lần {delta.attemptBefore} → Lần {delta.attemptAfter}
          </span>
          <Badge variant="secondary">
            Task {partNumber}: {delta.taskBefore.toFixed(1)} → {delta.taskAfter.toFixed(1)} (
            {formatBandDelta(delta.taskDelta)})
          </Badge>
        </div>

        <button
          type="button"
          onClick={() => setShowDiff((v) => !v)}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
        >
          <GitCompare className="h-3.5 w-3.5 text-emerald-600" />
          {showDiff ? "Ẩn so sánh bản viết" : "Xem Diff Bản 1 vs Bản 2"}
          {showDiff ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
        {delta.summaryVi}
      </p>

      {/* 4 criteria before -> after */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {criteriaKeys.map((key) => {
          const item = delta.criteria[key];
          return (
            <div
              key={key}
              className="rounded-xl border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/70"
            >
              <p className="truncate text-[11px] font-semibold text-slate-500">
                {partNumber === 1
                  ? CRITERION_LABELS[key].task1
                  : CRITERION_LABELS[key].task2}
              </p>
              <div className="mt-1 flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 font-bold text-slate-900 dark:text-white tabular-nums">
                  {item.before.toFixed(1)}
                  <ArrowRight className="h-3 w-3 text-slate-400" />
                  {item.after.toFixed(1)}
                </span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${deltaBadgeClass(item.delta)}`}
                >
                  {formatBandDelta(item.delta)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Side-by-side Essay Diff */}
      {showDiff && diff && (
        <div className="grid gap-3 pt-1 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <span>Bản lần {delta.attemptBefore} (Band {delta.taskBefore.toFixed(1)})</span>
              <span>{delta.wordCountBefore} từ</span>
            </div>
            <div className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {diff.originalSegments.map((seg, idx) =>
                seg.type === "removed" ? (
                  <span
                    key={idx}
                    className="rounded bg-red-100 px-0.5 text-red-800 line-through dark:bg-red-950/70 dark:text-red-300"
                  >
                    {seg.text}
                  </span>
                ) : (
                  <React.Fragment key={idx}>{seg.text}</React.Fragment>
                )
              )}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 dark:border-emerald-900/70 dark:bg-emerald-950/20">
            <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
              <span>Bản lần {delta.attemptAfter} (Band {delta.taskAfter.toFixed(1)})</span>
              <span>{delta.wordCountAfter} từ</span>
            </div>
            <div className="whitespace-pre-wrap text-xs leading-relaxed text-slate-800 dark:text-slate-200">
              {diff.revisedSegments.map((seg, idx) =>
                seg.type === "added" ? (
                  <span
                    key={idx}
                    className="rounded bg-emerald-100 px-0.5 font-semibold text-emerald-900 dark:bg-emerald-900/70 dark:text-emerald-200"
                  >
                    {seg.text}
                  </span>
                ) : (
                  <React.Fragment key={idx}>{seg.text}</React.Fragment>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
