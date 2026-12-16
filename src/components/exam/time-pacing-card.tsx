"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import {
  formatMinutesCompact,
  type PacingAnalyticsReport,
} from "@/lib/time-analytics";
import { Card } from "@/components/ui/card";

export function TimePacingCard({
  report,
  isEn = false,
  className = "",
}: {
  report: PacingAnalyticsReport;
  isEn?: boolean;
  className?: string;
}) {
  const warning = isEn ? report.warningEn : report.warningVi;

  return (
    <Card className={`p-4 sm:p-5 space-y-3 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2">
          <Clock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {isEn
              ? "Time Allocation per Section"
              : "Phân bổ thời gian theo từng phần"}
          </h3>
        </div>
        <span className="text-xs font-semibold text-slate-500 tabular-nums">
          {isEn ? "Total" : "Tổng"}:{" "}
          <strong className="text-slate-800 dark:text-slate-200">
            {formatMinutesCompact(report.totalSeconds, isEn)}
          </strong>
        </span>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {report.items.map((item) => {
          const isOver = item.status === "over";
          const isRushed = item.status === "rushed";
          const fillPct = Math.min(
            100,
            Math.max(
              item.elapsedSeconds > 0 ? 6 : 0,
              Math.round((item.elapsedSeconds / (item.maxRecommendedMinutes * 60)) * 100)
            )
          );
          return (
            <div
              key={item.id}
              className={`rounded-xl border p-3 space-y-1.5 ${
                isOver
                  ? "border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30"
                  : isRushed
                  ? "border-sky-200 bg-sky-50/50 dark:border-sky-900 dark:bg-sky-950/30"
                  : "border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/60"
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-900 dark:text-white">
                  {item.label}
                </span>
                <span
                  className={`font-extrabold tabular-nums ${
                    isOver
                      ? "text-amber-700 dark:text-amber-300"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {formatMinutesCompact(item.elapsedSeconds, isEn)} ({item.sharePercent}%)
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full ${
                    isOver ? "bg-amber-500" : "bg-emerald-600"
                  }`}
                  style={{ width: `${fillPct}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEn
                  ? `Recommended: ~${item.targetMinutes} min (max ${item.maxRecommendedMinutes} min)`
                  : `Khuyến nghị: ~${item.targetMinutes} phút (tối đa ${item.maxRecommendedMinutes} phút)`}
              </p>
            </div>
          );
        })}
      </div>

      {warning ? (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>{warning}</span>
        </div>
      ) : (
        <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>
            {isEn
              ? "Good pacing! All sections stayed within recommended IELTS time limits."
              : "Phân bổ thời gian hợp lý — các phần đều nằm trong ngưỡng khuyến nghị chuẩn IELTS."}
          </span>
        </div>
      )}
    </Card>
  );
}
