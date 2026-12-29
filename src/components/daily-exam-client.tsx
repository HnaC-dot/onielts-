"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { ArrowRight, CheckCircle2, Clock, Flame, Lock, Trophy } from "lucide-react";
import type { DailyExamAttempt, IeltsTest } from "@/lib/types";
import type { GradedTestResult } from "@/lib/test-grader";
import { formatDuration } from "@/lib/utils";
import { TestEngineClient } from "./test-engine-client";
import { ChallengeInviteButton } from "./exam/challenge-banner";
import { Card } from "./ui/card";
import { Button, buttonVariants } from "./ui/button";
import { Badge } from "./ui/badge";
import { cn } from "@/lib/utils";
import {
  PublicBreadcrumb,
  PublicPageShell,
} from "./public/page-shell";

interface DailyExamClientProps {
  examDate: string;
  durationSeconds: number;
  initialRemainingSeconds?: number;
  test: IeltsTest;
  isLoggedIn: boolean;
  initialAttempt: DailyExamAttempt | null;
  topDaily: DailyExamAttempt[];
}

export function DailyExamClient({
  examDate,
  durationSeconds,
  initialRemainingSeconds,
  test,
  isLoggedIn,
  initialAttempt,
  topDaily,
}: DailyExamClientProps) {
  const locale = useLocale();
  const isEn = locale === "en";

  const [attempt, setAttempt] = useState<DailyExamAttempt | null>(initialAttempt);
  const initialExpired = Boolean(
    initialAttempt &&
      !initialAttempt.is_completed &&
      typeof initialRemainingSeconds === "number" &&
      initialRemainingSeconds <= 0
  );
  const [started, setStarted] = useState(
    Boolean(initialAttempt && !initialAttempt.is_completed && !initialExpired)
  );
  const [stayInReview, setStayInReview] = useState(false);
  const [submittedReview, setSubmittedReview] = useState<{
    id: string;
    answers: Record<string, string>;
    graded: GradedTestResult;
    durationSeconds: number;
  } | null>(null);
  const [activeReviewSeed, setActiveReviewSeed] = useState<{
    id: string;
    answers: Record<string, string>;
    graded: GradedTestResult;
    durationSeconds: number;
  } | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(
    initialRemainingSeconds ?? durationSeconds
  );
  const [error, setError] = useState(
    initialExpired
      ? isEn
        ? "Today's Daily Exam timer has already expired. Come back tomorrow for the next attempt."
        : "Thời gian làm Đề thi hôm nay đã hết. Hẹn bạn quay lại vào ngày mai nhé."
      : ""
  );
  const [starting, setStarting] = useState(false);
  const submittingRef = React.useRef(false);
  const reviewStorageKey = attempt?.user_id
    ? `onielts_daily_review_v1:${examDate}:${attempt.user_id}`
    : null;
  const tabSyncStorageKey = `onielts_daily_completed_v1:${examDate}`;

  // MASTER-082: Restore today's review snapshot after F5 so "Review Today's Answers" stays available
  useEffect(() => {
    if (!reviewStorageKey || submittedReview) return;
    try {
      const raw = window.sessionStorage.getItem(reviewStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        id?: string;
        answers?: Record<string, string>;
        graded?: GradedTestResult;
        durationSeconds?: number;
      };
      if (parsed?.id && parsed.graded && parsed.answers) {
        const restored = {
          id: parsed.id,
          answers: parsed.answers,
          graded: parsed.graded,
          durationSeconds: Number(parsed.durationSeconds ?? 0),
        };
        queueMicrotask(() => setSubmittedReview(restored));
      }
    } catch {
      // ignore storage errors
    }
  }, [reviewStorageKey, submittedReview]);

  const syncCompletedFromServer = useCallback(async () => {
    try {
      const res = await fetch("/api/daily-exam", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) return false;
      const data = await res.json().catch(() => null);
      if (data?.attempt?.is_completed) {
        setAttempt(data.attempt as DailyExamAttempt);
        setStayInReview(false);
        setStarted(false);
        setError("");
        return true;
      }
    } catch {
      // ignore network error during sync
    }
    return false;
  }, []);

  // MASTER-082: Multi-tab sync via BroadcastChannel + storage event when another tab finishes today's exam
  useEffect(() => {
    if (typeof window === "undefined") return;
    let channel: BroadcastChannel | null = null;
    try {
      if ("BroadcastChannel" in window) {
        channel = new BroadcastChannel("onielts-daily-exam-sync");
        channel.onmessage = (ev) => {
          if (ev?.data?.examDate === examDate && ev?.data?.completed) {
            void syncCompletedFromServer();
          }
        };
      }
    } catch {
      channel = null;
    }
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === tabSyncStorageKey && ev.newValue) {
        void syncCompletedFromServer();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
      try {
        channel?.close();
      } catch {
        // ignore
      }
    };
  }, [examDate, tabSyncStorageKey, syncCompletedFromServer]);

  const handleStart = async () => {
    if (starting) return;
    setStarting(true);
    setError("");
    try {
      const res = await fetch("/api/daily-exam", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) {
        const synced = await syncCompletedFromServer();
        if (!synced) {
          setError(data?.error || "Bạn đã hoàn thành Đề thi hôm nay rồi.");
        }
        return;
      }
      if (!res.ok) {
        setError(data?.error || "Không thể bắt đầu đề thi hôm nay.");
        return;
      }
      setAttempt(data.attempt);
      setRemainingSeconds(data.remainingSeconds ?? durationSeconds);
      setActiveReviewSeed(null);
      setStarted(true);
    } catch {
      setError(
        isEn
          ? "Network error while starting today's exam. Please try again."
          : "Lỗi kết nối máy chủ khi bắt đầu đề thi. Vui lòng thử lại."
      );
    } finally {
      setStarting(false);
    }
  };

  const handleDailySubmit = async (
    answers: Record<string, string>
  ): Promise<GradedTestResult | null> => {
    if (submittingRef.current) return null;
    submittingRef.current = true;
    setError("");
    try {
      const res = await fetch("/api/daily-exam", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          attemptId: attempt?.id,
          answers,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) {
        // MASTER-082: Another tab or retried submission already completed today's attempt
        const synced = await syncCompletedFromServer();
        if (!synced) {
          setError(data?.error || "Đề thi hôm nay đã được nộp trước đó.");
        }
        return null;
      }
      if (!res.ok) {
        setError(data?.error || "Không thể nộp bài.");
        return null;
      }
      setAttempt(data.attempt);
      setStayInReview(true);
      // Save review snapshot for later "Review Today's Answers" WITHOUT changing activeReviewSeed mid-submit
      // so ExamSession stays mounted and keeps its graded state + draft cleanup intact.
      if (data.attempt?.id && data.graded) {
        const snapshot = {
          id: String(data.attempt.id),
          answers,
          graded: data.graded as GradedTestResult,
          durationSeconds: Number(data.attempt.duration_seconds ?? 0),
        };
        setSubmittedReview(snapshot);
        try {
          if (reviewStorageKey) {
            window.sessionStorage.setItem(reviewStorageKey, JSON.stringify(snapshot));
          }
          window.localStorage.setItem(tabSyncStorageKey, String(Date.now()));
          if ("BroadcastChannel" in window) {
            const ch = new BroadcastChannel("onielts-daily-exam-sync");
            ch.postMessage({ examDate, completed: true });
            ch.close();
          }
        } catch {
          // ignore storage/channel errors
        }
      }
      return data.graded as GradedTestResult;
    } catch {
      setError(
        isEn
          ? "Network error while submitting. Please click Submit again."
          : "Lỗi kết nối khi nộp bài. Vui lòng bấm Nộp bài lại."
      );
      return null;
    } finally {
      submittingRef.current = false;
    }
  };

  if (started && attempt && (!attempt.is_completed || stayInReview)) {
    return (
      <div>
        {error && (
          <div className="mx-auto max-w-[1440px] px-4 pt-4 sm:px-6">
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </div>
          </div>
        )}
        {attempt.is_completed && stayInReview && (
          <div className="mx-auto max-w-[1440px] px-4 pt-3 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setStayInReview(false);
                  setStarted(false);
                }}
              >
                ← {isEn ? "Daily Overview" : "Về tổng quan Đề hôm nay"}
              </Button>
              <Link
                href="/leaderboard"
                className={buttonVariants({ size: "sm", variant: "outline" })}
              >
                <Trophy className="h-3.5 w-3.5 text-amber-500" />
                {isEn ? "View Leaderboard" : "Xem bảng xếp hạng"}
              </Link>
            </div>
          </div>
        )}
        <TestEngineClient
          test={test}
          mode="daily"
          dailyAttemptId={attempt.id}
          draftOwnerId={attempt.user_id}
          initialSecondsLeft={remainingSeconds}
          initialReviewAttempt={activeReviewSeed ?? undefined}
          onDailySubmit={handleDailySubmit}
        />
      </div>
    );
  }

  return (
    <PublicPageShell width="medium" pattern="workspace">
      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "Daily Exam" : "Đề thi mỗi ngày" },
        ]}
      />

      <Card className="overflow-hidden border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 bg-emerald-50/60 px-5 py-4 sm:px-8 dark:border-slate-800 dark:bg-emerald-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 tabular-nums dark:text-emerald-300">
              <Flame className="h-4 w-4 text-amber-500" aria-hidden="true" />
              {isEn
                ? `Daily Exam · ${examDate} (Asia/Ho_Chi_Minh UTC+7)`
                : `Đề thi mỗi ngày · ${examDate} (Giờ Việt Nam UTC+7)`}
            </span>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600 tabular-nums dark:text-slate-300">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                {Math.round(durationSeconds / 60)} {isEn ? "min" : "phút"}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Trophy className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                {isEn ? "1 attempt / day" : "1 lượt / ngày"}
              </span>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-8 space-y-5">
          <div className="space-y-2">
            <h1 className="ht-tests-h1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {isEn ? test.title_en : test.title_vi}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {isEn
                ? "One official server-timed attempt per user per day. Ranked by accuracy first, then fastest completion time."
                : "Mỗi tài khoản làm 1 lượt duy nhất mỗi ngày, tính giờ trên máy chủ. Xếp hạng theo độ chính xác trước, sau đó đến tốc độ hoàn thành."}
            </p>
          </div>

          <div>
            {attempt?.is_completed ? (
              <div className="flex flex-col gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-900/70 dark:bg-emerald-950/30">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {isEn ? "You completed today's Daily Exam!" : "Bạn đã hoàn thành Đề thi hôm nay!"}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 tabular-nums dark:text-slate-300">
                      {isEn
                        ? `Score: ${attempt.raw_score}/${attempt.max_score} (${Math.round((attempt.raw_score / Math.max(1, attempt.max_score)) * 100)}%) · Time: ${formatDuration(attempt.duration_seconds)}`
                        : `Kết quả: ${attempt.raw_score}/${attempt.max_score} câu (${Math.round((attempt.raw_score / Math.max(1, attempt.max_score)) * 100)}%) · Thời gian: ${formatDuration(attempt.duration_seconds)}`}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {submittedReview && (
                    <Button
                      type="button"
                      className="min-h-11"
                      onClick={() => {
                        setActiveReviewSeed(submittedReview);
                        setStayInReview(true);
                        setStarted(true);
                      }}
                    >
                      {isEn ? "Review Today's Answers" : "Xem lại bài hôm nay"}
                    </Button>
                  )}
                  <Link
                    href="/leaderboard"
                    className={buttonVariants({
                      variant: submittedReview ? "outline" : "default",
                      className: "min-h-11",
                    })}
                  >
                    {isEn ? "View Leaderboard" : "Xem bảng xếp hạng"}
                  </Link>
                  <Link
                    href="/progress"
                    className={buttonVariants({
                      variant: "outline",
                      className: "min-h-11",
                    })}
                  >
                    {isEn ? "My Progress →" : "Xem Tiến độ →"}
                  </Link>
                  <ChallengeInviteButton
                    pathname="/daily-exam"
                    testTitle={isEn ? test.title_en : test.title_vi}
                    bandScore={attempt.band_score != null ? attempt.band_score : null}
                    rawScore={attempt.raw_score}
                    maxScore={attempt.max_score}
                    durationSeconds={attempt.duration_seconds}
                    isEn={isEn}
                  />
                </div>
              </div>
            ) : !isLoggedIn ? (
              <Link
                href="/auth?next=/daily-exam"
                rel="nofollow"
                prefetch={false}
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "h-auto min-h-12 w-full sm:w-auto max-w-full whitespace-normal px-6 py-3 text-center"
                )}
              >
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{isEn ? "Sign in to Start Daily Exam" : "Đăng nhập để bắt đầu thi hôm nay"}</span>
              </Link>
            ) : initialExpired ? (
              <Link
                href="/leaderboard"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "h-auto min-h-12 w-full sm:w-auto max-w-full whitespace-normal px-6 py-3 text-center"
                )}
              >
                <Trophy className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{isEn ? "View Today's Leaderboard" : "Xem bảng xếp hạng hôm nay"}</span>
              </Link>
            ) : (
              <Button
                type="button"
                size="lg"
                id="start-daily-exam-btn"
                disabled={starting}
                onClick={handleStart}
                className="h-auto min-h-12 w-full sm:w-auto max-w-full whitespace-normal px-6 py-3 text-center"
              >
                <span>{isEn ? "Start Timed Daily Exam" : "Bắt đầu làm Đề hôm nay"}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Button>
            )}
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
        </div>
      </Card>

      {/* Live Daily Top 10 Preview */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {isEn ? "Today's Leaderboard" : "Bảng xếp hạng Đề thi hôm nay"}
          </h2>
          <Link
            href="/leaderboard"
            className="inline-flex min-h-11 items-center text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            {isEn ? "Full Leaderboards →" : "Xem đầy đủ Tuần / Tháng / Năm →"}
          </Link>
        </div>

        {topDaily.length === 0 ? (
          <p className="p-6 text-sm text-slate-500 dark:text-slate-400">
            {isEn
              ? "No submissions recorded yet today. Be the first to set today's benchmark!"
              : "Chưa có thí sinh nào nộp Đề hôm nay. Hãy là người đầu tiên lập thành tích!"}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 w-16">{isEn ? "Rank" : "Hạng"}</th>
                  <th className="px-4 py-2.5">{isEn ? "Learner" : "Học viên"}</th>
                  <th className="px-4 py-2.5 text-right">{isEn ? "Score" : "Điểm"}</th>
                  <th className="px-4 py-2.5 text-right">{isEn ? "Time" : "Thời gian"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {topDaily.map((row, idx) => {
                  const pct = Math.round((row.raw_score / Math.max(1, row.max_score)) * 100);
                  const isCurrentUser = Boolean(attempt?.user_id && row.user_id === attempt.user_id);
                  return (
                    <tr
                      key={row.id}
                      className={
                        isCurrentUser
                          ? "bg-emerald-50/70 dark:bg-emerald-950/35"
                          : "hover:bg-slate-50/60 dark:hover:bg-slate-900/50"
                      }
                    >
                      <td className="px-4 py-3 tabular-nums">
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                            idx === 0
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                              : idx === 1
                              ? "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200"
                              : "bg-slate-100 text-slate-700 dark:bg-slate-800/80 dark:text-slate-300"
                          }`}
                        >
                          #{idx + 1}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                        <span>{row.display_name}</span>
                        {isCurrentUser && (
                          <Badge className="ml-2">{isEn ? "You" : "Bạn"}</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <Badge>
                          {row.raw_score}/{row.max_score} ({pct}%)
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-600 tabular-nums dark:text-slate-400">
                        {formatDuration(row.duration_seconds)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </PublicPageShell>
  );
}
