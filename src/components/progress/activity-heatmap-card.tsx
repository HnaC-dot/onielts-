"use client";

import React from "react";
import Link from "next/link";
import { CalendarDays, Flame, Sparkles } from "lucide-react";
import type { ActivityHeatmapData } from "@/lib/daily-warmup";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export interface ActivityHeatmapCardProps {
  heatmap: ActivityHeatmapData;
  isEn: boolean;
}

const LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-slate-100 border-slate-200/70 dark:bg-slate-800/80 dark:border-slate-700/60",
  1: "bg-emerald-200 border-emerald-300/70 dark:bg-emerald-900/70 dark:border-emerald-800",
  2: "bg-emerald-400 border-emerald-500/70 dark:bg-emerald-700 dark:border-emerald-600",
  3: "bg-emerald-500 border-emerald-600/80 dark:bg-emerald-500 dark:border-emerald-400",
  4: "bg-emerald-700 border-emerald-800 dark:bg-emerald-400 dark:border-emerald-300",
};

function formatDisplayDate(ymd: string): string {
  const [, m, d] = ymd.split("-");
  return m && d ? `${d}/${m}` : ymd;
}

export function ActivityHeatmapCard({
  heatmap,
  isEn,
}: ActivityHeatmapCardProps) {
  // Group flat 84 cells into 12 weekly columns of 7 days each
  const columns: Array<typeof heatmap.cells> = [];
  for (let i = 0; i < heatmap.cells.length; i += 7) {
    columns.push(heatmap.cells.slice(i, i + 7));
  }

  return (
    <Card className="p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CalendarDays className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              {isEn
                ? "12-Week Study Consistency Map"
                : "Bản đồ Chăm chỉ 12 tuần gần nhất"}
            </h2>
            <Badge variant={heatmap.activeToday ? "default" : "secondary"}>
              {heatmap.activeToday
                ? isEn
                  ? "Today green ✓"
                  : "Hôm nay đã tô xanh ✓"
                : isEn
                ? "Not logged today"
                : "Hôm nay chưa tô xanh"}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isEn
              ? "Every completed test, Writing/Speaking submission, or 2-minute warmup lights up your tile."
              : "Mỗi đề luyện tập, bài Writing/Speaking hoặc Khởi động 2 phút sẽ tô xanh ô ngày hôm đó."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-xl bg-slate-100 px-3 py-1.5 font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-100">
            {heatmap.activeDaysCount}/{heatmap.totalDays}{" "}
            {isEn ? "active days" : "ngày chăm chỉ"}
          </span>
          <span className="inline-flex items-center gap-1 rounded-xl bg-amber-50 px-3 py-1.5 font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            <Flame className="h-3.5 w-3.5 text-amber-500" />
            {isEn
              ? `Best run: ${heatmap.longestStreakInWindow}d`
              : `Chuỗi dài nhất: ${heatmap.longestStreakInWindow} ngày`}
          </span>
        </div>
      </div>

      {/* 12-week GitHub-style Grid */}
      <div className="overflow-x-auto pb-1">
        <div
          className="inline-grid grid-flow-col gap-1.5"
          role="img"
          aria-label={
            isEn
              ? `Study heatmap showing ${heatmap.activeDaysCount} active days out of ${heatmap.totalDays}`
              : `Bản đồ chăm chỉ gồm ${heatmap.activeDaysCount} ngày học trên ${heatmap.totalDays} ngày`
          }
        >
          {columns.map((col, colIdx) => (
            <div key={colIdx} className="grid grid-rows-7 gap-1.5">
              {col.map((cell) => {
                const isToday = cell.date === heatmap.vnToday;
                const label = isEn
                  ? `${formatDisplayDate(cell.date)}: ${cell.count} activit${cell.count === 1 ? "y" : "ies"}`
                  : `${formatDisplayDate(cell.date)}: ${cell.count} hoạt động`;
                return (
                  <div
                    key={cell.date}
                    title={label}
                    aria-label={label}
                    className={`h-3.5 w-3.5 sm:h-4 sm:w-4 rounded-[4px] border transition ${
                      LEVEL_CLASSES[cell.level]
                    } ${
                      isToday
                        ? "ring-2 ring-amber-400 ring-offset-1 dark:ring-offset-slate-900"
                        : ""
                    }`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Footer Legend + Nudge when today is still blank */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-1.5">
          <span>{isEn ? "Less" : "Ít"}</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className={`inline-block h-3 w-3 rounded-[3px] border ${LEVEL_CLASSES[lvl]}`}
            />
          ))}
          <span>{isEn ? "More" : "Nhiều"}</span>
        </div>

        {!heatmap.activeToday && (
          <Link
            href="/#daily-warmup"
            className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            <Sparkles className="h-3 w-3" />
            {isEn
              ? "Light up today in 2 minutes →"
              : "Tô xanh ô hôm nay chỉ với 2 phút →"}
          </Link>
        )}
      </div>
    </Card>
  );
}
