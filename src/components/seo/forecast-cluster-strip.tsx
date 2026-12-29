import React from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Flame, Headphones, Mic, PenTool } from "lucide-react";
import {
  FORECAST_PILLAR_LINKS,
  FORECAST_Q1_2027_MASTER_HUB,
  FORECAST_Q1_2027_PILLAR_LINKS,
} from "@/lib/seo-clusters";
import type { IeltsTest } from "@/lib/types";
import { Card } from "@/components/ui/card";

const SKILL_ICON = {
  writing: PenTool,
  reading: BookOpen,
  listening: Headphones,
  speaking: Mic,
} as const;

const SKILL_ICON_COLOR = {
  writing: "text-amber-600 dark:text-amber-400",
  reading: "text-emerald-600 dark:text-emerald-400",
  listening: "text-sky-600 dark:text-sky-400",
  speaking: "text-rose-600 dark:text-rose-400",
} as const;

const SKILL_ACTIVE_BORDER = {
  writing: "border-amber-500/70 bg-amber-50/70 text-amber-950 dark:border-amber-600/70 dark:bg-amber-950/35 dark:text-amber-200",
  reading: "border-emerald-600/70 bg-emerald-50/70 text-emerald-950 dark:border-emerald-500/70 dark:bg-emerald-950/35 dark:text-emerald-200",
  listening: "border-sky-500/70 bg-sky-50/70 text-sky-950 dark:border-sky-500/70 dark:bg-sky-950/35 dark:text-sky-200",
  speaking: "border-rose-500/70 bg-rose-50/70 text-rose-950 dark:border-rose-500/70 dark:bg-rose-950/35 dark:text-rose-200",
} as const;

export function ForecastClusterStrip({
  activeSkill,
  isEn,
  variant = "hub",
}: {
  activeSkill?: IeltsTest["skill"];
  isEn: boolean;
  variant?: "hub" | "blog" | "home";
}) {
  const primary = activeSkill
    ? FORECAST_Q1_2027_PILLAR_LINKS.find((c) => c.skill === activeSkill)
    : undefined;

  if (variant === "home") {
    return (
      <section className="border-y border-border py-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6">
          <h2 className="ht-home-h2">{isEn ? "IELTS Forecast for Q1 2027" : "IELTS Forecast quý 1 năm 2027"}</h2>
          <Link href={FORECAST_Q1_2027_MASTER_HUB.href} prefetch={false}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--ink)] hover:underline">
            {isEn ? "Q4 2026 and Q1 2027 guide" : "Tổng hợp quý 4/2026 và quý 1/2027"}
          </Link>
        </div>
        {[FORECAST_Q1_2027_PILLAR_LINKS, FORECAST_PILLAR_LINKS].map((links, i) => (
          <div key={i} className="grid grid-cols-1 gap-x-4 sm:grid-cols-2 lg:grid-cols-4">
            {links.map(item => (
              <Link key={item.slug} href={item.href} prefetch={false}
                className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:underline">
                {isEn ? item.shortEn : item.shortVi}
              </Link>
            ))}
          </div>
        ))}
      </section>
    );
  }

  return (
    <Card className="border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              {isEn
                ? "IELTS Forecast Q1 2027 · 4 skills"
                : "IELTS Forecast Quý 1 2027 · 4 kỹ năng"}
            </p>
            <h2 className="text-base font-bold text-slate-900 sm:text-lg dark:text-white">
              {primary && variant === "hub"
                ? isEn
                  ? primary.titleEn
                  : primary.titleVi
                : isEn
                ? "Explore all 4 IELTS Forecast Q1 2027 study hubs"
                : "Khám phá đủ 4 bài tổng hợp đề thi IELTS Forecast Quý 1 2027"}
            </h2>
            {primary && variant === "hub" && (
              <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {isEn ? primary.descriptionEn : primary.descriptionVi}
              </p>
            )}
          </div>
          {primary && variant === "hub" ? (
            <Link
              href={primary.href}
              prefetch={false}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800"
            >
              <span>{isEn ? "Open Q1 2027 Guide" : "Xem bộ đề Q1 2027"}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : (
            <Link
              href={FORECAST_Q1_2027_MASTER_HUB.href}
              prefetch={false}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:border-emerald-600 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:text-emerald-300"
            >
              <span>{isEn ? "Full Q4 2026 & Q1 2027 Hub" : "Tổng hợp Q4 2026 & Q1 2027"}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {FORECAST_Q1_2027_PILLAR_LINKS.map((item) => {
            const Icon = SKILL_ICON[item.skill];
            const isActive = item.skill === activeSkill;
            return (
              <Link
                key={item.slug}
                href={item.href}
                prefetch={false}
                className={`group flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition ${
                  isActive
                    ? SKILL_ACTIVE_BORDER[item.skill]
                    : "border-slate-200 bg-slate-50/70 text-slate-800 hover:border-emerald-500 hover:bg-white dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:border-emerald-700"
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Icon className={`h-4 w-4 shrink-0 ${SKILL_ICON_COLOR[item.skill]}`} aria-hidden="true" />
                  <span className="leading-snug">{isEn ? item.shortEn : item.shortVi}</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 opacity-60 transition group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden="true" />
              </Link>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            {isEn ? "Archive 2026:" : "Kho Forecast 2026:"}
          </span>
          {FORECAST_PILLAR_LINKS.map((item) => (
            <Link
              key={item.slug}
              href={item.href}
              prefetch={false}
              className="inline-flex min-h-8 items-center font-medium hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
            >
              {isEn ? item.shortEn : item.shortVi}
            </Link>
          ))}
        </div>
      </div>
    </Card>
  );
}
