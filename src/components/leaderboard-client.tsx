"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { Clock, Flame, Medal, Trophy } from "lucide-react";
import type { DailyExamAttempt } from "@/lib/types";
import { formatDuration } from "@/lib/utils";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { buttonVariants } from "./ui/button";

export interface StreakLeaderRow {
  id: string;
  name: string;
  streakDays: number;
  avgBand: number;
  examsDone: number;
  points: number;
  isDemo?: boolean;
}

export function LeaderboardClient({
  examDate,
  dailyRows,
  streakBoards,
  showingDemoData = false,
  currentUserName = null,
}: {
  examDate: string;
  dailyRows: Array<Pick<DailyExamAttempt, "id" | "display_name" | "raw_score" | "max_score" | "duration_seconds"> & { isDemo: boolean }>;
  streakBoards: {
    weekly: StreakLeaderRow[];
    monthly: StreakLeaderRow[];
    yearly: StreakLeaderRow[];
  };
  showingDemoData?: boolean;
  currentUserName?: string | null;
}) {
  const locale = useLocale();
  const isEn = locale === "en";
  const [tab, setTab] = useState<"daily" | "weekly" | "monthly" | "yearly">("daily");
  const normalizedSelfName = currentUserName?.trim().toLowerCase() || "";
  const isGenericMaskedName =
    normalizedSelfName === "học viên ôn ielts" || normalizedSelfName === "ielts learner";
  const isSelfRow = (name: string, isDemo?: boolean) =>
    !isDemo &&
    !isGenericMaskedName &&
    normalizedSelfName.length > 0 &&
    name.trim().toLowerCase() === normalizedSelfName;

  const tabs = [
    { id: "daily", label: isEn ? "Today (Score + Speed)" : "Hôm nay (Điểm + Tốc độ)" },
    { id: "weekly", label: isEn ? "7-Day Streak Cap" : "Chuỗi 7 ngày" },
    { id: "monthly", label: isEn ? "30-Day Streak Cap" : "Chuỗi 30 ngày" },
    { id: "yearly", label: isEn ? "All-Time Streak" : "Chuỗi bền bỉ (365 ngày)" },
  ] as const;

  const activeStreakRows =
    tab === "weekly"
      ? streakBoards.weekly
      : tab === "monthly"
      ? streakBoards.monthly
      : streakBoards.yearly;

  return (
    <div className="space-y-6">
      {showingDemoData && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          {isEn
            ? "Local development preview: no real learner data yet, so sample demo seed entries are labeled below. Demo entries are automatically hidden in production."
            : "Chế độ xem thử cục bộ (Dev): chưa có dữ liệu học viên thật nên các dòng mẫu bên dưới được gắn nhãn Demo. Tài khoản mẫu luôn bị ẩn trên môi trường production."}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={isEn ? "Leaderboard periods" : "Kỳ xếp hạng"}
          className="flex flex-wrap gap-2"
        >
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`min-h-10 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
                tab === item.id
                  ? "bg-emerald-700 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <Link
          href="/daily-exam"
          className={buttonVariants({ size: "sm", className: "min-h-10" })}
        >
          <Flame className="h-4 w-4" />
          {isEn ? "Join Today's Exam" : "Thi Đề hôm nay"}
        </Link>
      </div>

      {tab === "daily" ? (
        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-4 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Trophy className="h-4 w-4 text-amber-500" />
                {isEn ? `Daily Exam Standings (${examDate} UTC+7)` : `Xếp hạng Đề thi ngày ${examDate} (UTC+7)`}
              </p>
              <span className="text-xs text-slate-500">
                {isEn ? "Ranked by score, then completion time" : "Ưu tiên điểm cao hơn, sau đó thời gian nhanh hơn"}
              </span>
            </div>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {dailyRows.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-slate-500">
                {isEn
                  ? "No learners have submitted today's Daily Exam yet. Start now to claim #1!"
                  : "Chưa có học viên nào nộp Đề thi hôm nay. Tham gia ngay để đứng đầu bảng!"}
              </p>
            ) : (
              dailyRows.map((row, idx) => {
                const pct = Math.round((row.raw_score / Math.max(1, row.max_score)) * 100);
                const isDemoRow = row.isDemo;
                const isMe = isSelfRow(row.display_name, isDemoRow);
                return (
                  <div
                    key={row.id}
                    className={`flex items-center justify-between px-6 py-4 ${
                      isMe ? "bg-emerald-50/70 dark:bg-emerald-950/30" : ""
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-xl text-xs font-bold ${
                          idx === 0
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            : idx === 1
                            ? "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200"
                            : idx === 2
                            ? "bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300"
                            : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {row.display_name}
                          </p>
                          {isMe && <Badge>{isEn ? "You" : "Bạn"}</Badge>}
                          {isDemoRow && <Badge variant="amber">Demo</Badge>}
                        </div>
                        <p className="text-xs text-slate-500">
                          {isEn ? `Accuracy ${pct}%` : `Độ chính xác ${pct}%`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <Badge>
                        {row.raw_score} / {row.max_score}
                      </Badge>
                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-600 dark:text-slate-400">
                        <Clock className="h-3.5 w-3.5" />
                        {formatDuration(row.duration_seconds)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-4 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Medal className="h-4 w-4 text-emerald-600" />
                {isEn
                  ? "Consistency & Streak Rewards Board"
                  : "Bảng vinh danh chuỗi ngày học bền bỉ (Streak Bonus)"}
              </p>
              <span className="text-xs text-slate-500">
                {isEn
                  ? "Ranked purely by verified consecutive study days"
                  : "Xếp hạng thuần theo chuỗi ngày luyện tập liên tiếp"}
              </span>
            </div>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {activeStreakRows.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-slate-500">
                {isEn
                  ? "Complete tests daily to build your streak and appear on the board."
                  : "Hoàn thành bài luyện mỗi ngày để tích lũy chuỗi ngày học và ghi danh lên bảng."}
              </p>
            ) : (
              activeStreakRows.map((row, idx) => {
                const isMe = isSelfRow(row.name, row.isDemo);
                return (
                  <div
                    key={row.id}
                    className={`flex items-center justify-between px-6 py-4 ${
                      isMe ? "bg-emerald-50/70 dark:bg-emerald-950/30" : ""
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-xl text-xs font-bold ${
                          idx === 0
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {row.name}
                          </p>
                          {isMe && <Badge>{isEn ? "You" : "Bạn"}</Badge>}
                          {row.isDemo && <Badge variant="amber">Demo</Badge>}
                        </div>
                        <p className="text-xs text-slate-500">
                          {isEn
                            ? `Current streak: ${row.examsDone} days`
                            : `Chuỗi hiện tại: ${row.examsDone} ngày`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                        <Flame className="h-3.5 w-3.5" />
                        {row.streakDays} {isEn ? "day streak" : "ngày liên tiếp"}
                      </span>
                      <Badge>{row.points} pts</Badge>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
