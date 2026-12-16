import React from "react";
import { getLocale } from "next-intl/server";
import { getAuthState } from "@/lib/auth";
import { getPublicLeaderboard } from "@/lib/db";
import { getVietnamDateString } from "@/lib/utils";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { LeaderboardClient } from "@/components/leaderboard-client";

export async function generateMetadata() {
  return buildPublicPageMetadata({
    title: "Bảng xếp hạng Đề thi mỗi ngày & Chuỗi Streak",
    description:
      "Xếp hạng học viên Ôn IELTS theo độ chính xác, tốc độ hoàn thành đề mỗi ngày và chuỗi ngày học liên tục theo Tuần, Tháng, Năm.",
    pathname: "/leaderboard",
    type: "website",
  });
}

export default async function LeaderboardPage() {
  const vnToday = getVietnamDateString();
  const [locale, authState, { leaders, dailyRows, showingDemoData }] = await Promise.all([
    getLocale(),
    getAuthState().catch(() => ({ user: null, status: "unauthenticated" as const })),
    getPublicLeaderboard(vnToday),
  ]);
  const isEn = locale === "en";

  // Fair streak scoring: points strictly reflect verified study streak consistency
  // (never inflated by manually self-reported profiles.current_band), and active days
  // are clamped to each period's calendar window (7 / 30 / 365).
  const streakBoards = {
    weekly: leaders
      .map((r) => {
        const days = Math.min(7, Math.max(0, r.streakDays));
        return {
          ...r,
          streakDays: days,
          examsDone: Math.min(7, Math.max(0, r.examsDone)),
          points: days * 50,
        };
      })
      .sort((a, b) => b.points - a.points || b.streakDays - a.streakDays),
    monthly: leaders
      .map((r) => {
        const days = Math.min(30, Math.max(0, r.streakDays));
        return {
          ...r,
          streakDays: days,
          examsDone: Math.min(30, Math.max(0, r.examsDone)),
          points: days * 40,
        };
      })
      .sort((a, b) => b.points - a.points || b.streakDays - a.streakDays),
    yearly: leaders
      .map((r) => {
        const days = Math.min(365, Math.max(0, r.streakDays));
        return {
          ...r,
          streakDays: days,
          examsDone: Math.min(365, Math.max(0, r.examsDone)),
          points: days * 45,
        };
      })
      .sort((a, b) => b.points - a.points || b.streakDays - a.streakDays),
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          {isEn ? "Daily Exam & Streak Leaderboards" : "Bảng xếp hạng Ôn IELTS"}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          {isEn
            ? "Compete fairly on accuracy, speed, and consistent daily study streaks."
            : "Thi đua minh bạch theo độ chính xác, thời gian hoàn thành và sự bền bỉ mỗi ngày."}
        </p>
      </div>

      <LeaderboardClient
        examDate={vnToday}
        dailyRows={dailyRows}
        streakBoards={streakBoards}
        showingDemoData={showingDemoData}
        currentUserName={authState.user?.full_name ?? null}
      />
    </div>
  );
}
