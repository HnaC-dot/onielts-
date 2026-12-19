import React from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Flame, Headphones, Mic, PenTool } from "lucide-react";
import { FORECAST_PILLAR_LINKS } from "@/lib/seo-clusters";
import type { IeltsTest } from "@/lib/types";
import { Card } from "@/components/ui/card";

const SKILL_ICON = {
  writing: PenTool,
  reading: BookOpen,
  listening: Headphones,
  speaking: Mic,
} as const;

export function ForecastClusterStrip({
  activeSkill,
  isEn,
  variant = "hub",
}: {
  activeSkill?: IeltsTest["skill"];
  isEn: boolean;
  variant?: "hub" | "blog";
}) {
  const primary = activeSkill
    ? FORECAST_PILLAR_LINKS.find((c) => c.skill === activeSkill)
    : undefined;

  return (
    <Card className="border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-white to-white p-5 sm:p-6 dark:border-emerald-900/60 dark:from-emerald-950/30 dark:via-slate-950 dark:to-slate-950">
      <div className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              <Flame className="h-3.5 w-3.5" />
              {isEn
                ? "IELTS Forecast 2026 (Q3 & Q2) — 4 Skills"
                : "Trọn bộ IELTS Forecast Quý 3 & Q2 2026 — 4 kỹ năng"}
            </p>
            <h2 className="text-base font-bold text-slate-900 sm:text-lg dark:text-white">
              {primary && variant === "hub"
                ? isEn
                  ? primary.titleEn
                  : primary.titleVi
                : isEn
                ? "Explore all 4 IELTS Forecast 2026 study hubs"
                : "Khám phá đủ 4 bài tổng hợp đề thi IELTS Forecast Quý 3 2026"}
            </h2>
            {primary && variant === "hub" && (
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {isEn ? primary.descriptionEn : primary.descriptionVi}
              </p>
            )}
          </div>
          {primary && variant === "hub" && (
            <Link
              href={primary.href}
              prefetch={false}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-700"
            >
              <span>{isEn ? "Open Forecast Guide" : "Xem trọn bộ & bài mẫu"}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {FORECAST_PILLAR_LINKS.map((item) => {
            const Icon = SKILL_ICON[item.skill];
            const isActive = item.skill === activeSkill;
            return (
              <Link
                key={item.slug}
                href={item.href}
                prefetch={false}
                className={`group flex min-w-0 items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
                  isActive
                    ? "border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-200"
                    : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-emerald-400"
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="truncate">{isEn ? item.shortEn : item.shortVi}</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
              </Link>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
