"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, Flame, Sparkles } from "lucide-react";
import { buildDailyQuests, resolveOnieMood } from "@/lib/daily-warmup";
import { getWarmupStorageKey } from "./daily-warmup-card";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export interface OnieCompanionCardProps {
  vnDate: string;
  streakCount: number;
  initialWarmupDone?: boolean;
  initialPracticeDone?: boolean;
  initialBreakthroughDone?: boolean;
  isEn: boolean;
  isAuthenticated: boolean;
}

export function OnieCompanionCard({
  vnDate,
  streakCount: initialStreakCount,
  initialWarmupDone = false,
  initialPracticeDone = false,
  initialBreakthroughDone = false,
  isEn,
  isAuthenticated,
}: OnieCompanionCardProps) {
  const [warmupDone, setWarmupDone] = useState(initialWarmupDone);
  const [streakCount, setStreakCount] = useState(initialStreakCount);
  const [isLateEvening, setIsLateEvening] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const rafId = window.requestAnimationFrame(() => {
      const hour = new Date().getHours();
      if (hour >= 20) setIsLateEvening(true);
      try {
        const raw = window.localStorage.getItem(getWarmupStorageKey(vnDate));
        if (raw) {
          setWarmupDone(true);
        }
      } catch {
        // ignore storage errors
      }
    });

    const onWarmupDone = (event: Event) => {
      const detail = (event as CustomEvent<{ streakCount?: number | null }>).detail;
      setWarmupDone(true);
      if (typeof detail?.streakCount === "number") {
        setStreakCount(detail.streakCount);
      }
    };
    window.addEventListener("onielts:daily-warmup-done", onWarmupDone);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("onielts:daily-warmup-done", onWarmupDone);
    };
  }, [vnDate]);

  const questSummary = buildDailyQuests({
    warmupDone,
    practiceDone: initialPracticeDone,
    breakthroughDone: initialBreakthroughDone,
  });

  const mood = resolveOnieMood({
    energyPercent: questSummary.energyPercent,
    streakCount,
    isLateEvening,
  });

  return (
    <Card className="flex min-w-0 flex-col justify-between overflow-hidden border-slate-200/90 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="space-y-4">
        {/* Onie Mascot + Live Mood Header */}
        <div className="flex items-center gap-4">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-emerald-200/80 bg-emerald-50/40 shadow-xs dark:border-emerald-800 dark:bg-slate-950">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`${mood.imageSrc}?v=4`}
              alt={`Onie — ${mood.pose}`}
              className="h-full w-full object-contain p-1"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant={questSummary.energyPercent >= 100 ? "default" : "secondary"}
              >
                {isEn ? mood.badgeEn : mood.badgeVi}
              </Badge>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-sm font-bold text-amber-900 dark:bg-amber-950/70 dark:text-amber-300">
                <Flame className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                {streakCount} {isEn ? "days" : "ngày"}
              </span>
            </div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              {isEn ? mood.headlineEn : mood.headlineVi}
            </h3>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {isEn ? mood.subtitleEn : mood.subtitleVi}
            </p>
          </div>
        </div>

        {/* Energy Meter */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-sm font-bold">
            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200">
              <Sparkles className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              {isEn ? "Onie's Daily Energy" : "Năng lượng Onie hôm nay"}
            </span>
            <span className="tabular-nums text-emerald-800 dark:text-emerald-300">
              {questSummary.energyPercent}% · {questSummary.earnedXp}/{questSummary.totalXp} XP
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-600 via-teal-600 to-amber-500 transition-all duration-500"
              style={{ width: `${questSummary.energyPercent}%` }}
            />
          </div>
        </div>

        {/* 3 Daily Quests */}
        <div className="space-y-2">
          <p className="text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            {isEn
              ? `3 Daily Quests (${questSummary.completedCount}/3)`
              : `3 Nhiệm vụ hôm nay (${questSummary.completedCount}/3)`}
          </p>
          <ul className="min-w-0 space-y-1.5">
            {questSummary.quests.map((q) => (
              <li key={q.id} className="min-w-0">
                <Link
                  href={q.href}
                  className={`flex min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm transition ${
                    q.done
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-200"
                      : "border-slate-200/90 bg-slate-50/50 text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/40 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200"
                  }`}
                >
                  <span className="flex min-w-0 flex-1 items-start gap-2 sm:items-center">
                    {q.done ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400 sm:mt-0" />
                    ) : (
                      <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 sm:mt-0 dark:text-slate-500" />
                    )}
                    <span className={`min-w-0 break-words font-semibold leading-snug sm:truncate ${q.done ? "line-through opacity-80" : ""}`}>
                      {isEn ? q.titleEn : q.titleVi}
                    </span>
                  </span>
                  <span className="shrink-0 whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 text-sm font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    +{q.xp} XP
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3 text-sm dark:border-slate-800">
        <span className="text-slate-600 dark:text-slate-300">
          {isAuthenticated
            ? isEn
              ? "Hit 7-day streak to unlock Onie's champion pose!"
              : "Đạt chuỗi 7 ngày mở khóa Onie siêu năng lượng!"
            : isEn
            ? "Sign in to sync Onie & 12-week heatmap"
            : "Đăng nhập để đồng bộ Onie & lưới chăm chỉ"}
        </span>
        <Link
          href={isAuthenticated ? "/progress" : "/auth?next=/progress"}
          rel="nofollow"
          prefetch={false}
          className="inline-flex shrink-0 items-center gap-1 font-bold text-emerald-700 hover:underline dark:text-emerald-300"
        >
          {isAuthenticated
            ? isEn
              ? "Heatmap"
              : "Lưới chăm chỉ"
            : isEn
            ? "Sign in"
            : "Đăng nhập"}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </Card>
  );
}
