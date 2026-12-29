import React from "react";
import { getLocale } from "next-intl/server";
import { getAuthState } from "@/lib/auth";
import { getPublicLeaderboard } from "@/lib/db";
import { getVietnamDateString } from "@/lib/utils";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { LeaderboardClient } from "@/components/leaderboard-client";
import { PublicPageHeader, PublicPageShell } from "@/components/public/page-shell";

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
  const [locale, authState] = await Promise.all([
    getLocale(),
    getAuthState().catch(() => ({ user: null, status: "unauthenticated" as const })),
  ]);
  const { leaders, dailyRows, showingDemoData } = await getPublicLeaderboard(
    vnToday,
    authState.user?.id ?? null
  );
  const isEn = locale === "en";

  const rankStreakBoard = (capDays: number) => {
    const sorted = leaders
      .map((r) => {
        const days = Math.min(capDays, Math.max(0, r.streakDays));
        return {
          ...r,
          streakDays: days,
          examsDone: Math.min(capDays, Math.max(0, r.examsDone)),
          // Uniform 50 pts/day guarantees monotonic Weekly <= Monthly <= Yearly (MASTER-039)
          points: days * 50,
        };
      })
      .sort((a, b) => b.points - a.points || b.streakDays - a.streakDays);

    let prevKey = "";
    let prevRank = 1;
    return sorted.map((row, idx) => {
      const tieKey = `${row.points}:${row.streakDays}`;
      const rank = idx === 0 ? 1 : tieKey === prevKey ? prevRank : idx + 1;
      prevKey = tieKey;
      prevRank = rank;
      return { ...row, rank };
    });
  };

  const streakBoards = {
    weekly: rankStreakBoard(7),
    monthly: rankStreakBoard(30),
    yearly: rankStreakBoard(365),
  };

  return (
    <PublicPageShell width="medium" pattern="workspace">
      <PublicPageHeader
        title={isEn ? "Daily Exam & Streak Leaderboards" : "Bảng xếp hạng Ôn IELTS"}
        description={
          isEn
            ? "Compete fairly on accuracy, speed, and consistent daily study streaks."
            : "Thi đua minh bạch theo độ chính xác, tốc độ hoàn thành đề mỗi ngày và sự bền bỉ chuỗi học."
        }
        headingClassName="ht-pages-h1 text-2xl sm:text-3xl font-bold"
      />

      <LeaderboardClient
        examDate={vnToday}
        dailyRows={dailyRows}
        streakBoards={streakBoards}
        showingDemoData={showingDemoData}
      />
    </PublicPageShell>
  );
}
