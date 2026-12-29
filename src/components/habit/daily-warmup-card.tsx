"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  Loader2,
  Sparkles,
  XCircle,
  Zap,
} from "lucide-react";
import type {
  DailyWarmupGradeResult,
  DailyWarmupQuestion,
} from "@/lib/daily-warmup";
import { copyTextToClipboard } from "@/lib/clipboard";
import { reportMascotActivity, reportMascotAnswer } from "@/lib/mascot-activity";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuthOwnerId } from "@/components/auth-hint-context";

export type PublicWarmupQuestion = Omit<
  DailyWarmupQuestion,
  "correctOptionId" | "explanationVi" | "explanationEn"
>;

export interface DailyWarmupCardProps {
  vnDate: string;
  puzzleNumber: number;
  questions: PublicWarmupQuestion[];
  isEn: boolean;
  isAuthenticated: boolean;
}

interface SavedWarmupSnapshot {
  result: DailyWarmupGradeResult;
  streakSaved: boolean;
  streakCount: number | null;
}

export function getWarmupStorageKey(vnDate: string, ownerId = "guest"): string {
  const safeOwner = ownerId.trim() || "guest";
  return `onielts_daily_warmup_v2:${safeOwner}:${vnDate.slice(0, 10)}`;
}

export function DailyWarmupCard({
  vnDate,
  puzzleNumber,
  questions,
  isEn,
  isAuthenticated,
}: DailyWarmupCardProps) {
  const ownerId = useAuthOwnerId();
  const resolvedOwner = isAuthenticated ? ownerId : "guest";
  const storageKey = getWarmupStorageKey(vnDate, resolvedOwner);
  const [stepIdx, setStepIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<SavedWarmupSnapshot | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const rafId = window.requestAnimationFrame(() => {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (!raw) {
          setSaved(null);
          return;
        }
        const parsed = JSON.parse(raw) as SavedWarmupSnapshot | null;
        if (parsed?.result?.vnDate === vnDate && Array.isArray(parsed.result.items)) {
          setSaved(parsed);
        } else {
          setSaved(null);
        }
      } catch {
        setSaved(null);
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [vnDate, storageKey]);

  const currentQuestion = questions[stepIdx] ?? questions[0];
  const answeredCount = questions.filter((q) => Boolean(answers[q.id])).length;
  const allAnswered = answeredCount === questions.length;

  const handleSelectOption = (questionId: string, optionId: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: optionId }));
    setError("");
  };

  const handleSubmit = async () => {
    if (!allAnswered || submitting) return;
    reportMascotActivity("working");
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/daily-warmup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        result?: DailyWarmupGradeResult;
        streakSaved?: boolean;
        streakCount?: number | null;
      } | null;

      if (!res.ok || !data?.ok || !data.result) {
        setError(
          data?.error ||
            (isEn
              ? "Could not grade today's warmup. Please try again."
              : "Không thể chấm bài khởi động lúc này. Vui lòng thử lại.")
        );
        return;
      }

      const snapshot: SavedWarmupSnapshot = {
        result: data.result,
        streakSaved: Boolean(data.streakSaved),
        streakCount: typeof data.streakCount === "number" ? data.streakCount : null,
      };
      setSaved(snapshot);
      for (const item of snapshot.result.items) reportMascotAnswer(item.isCorrect);

      try {
        window.localStorage.setItem(storageKey, JSON.stringify(snapshot));
      } catch {
        // Storage quota ignored
      }

      window.dispatchEvent(
        new CustomEvent("onielts:daily-warmup-done", {
          detail: {
            vnDate,
            score: data.result.score,
            streakCount: snapshot.streakCount,
          },
        })
      );
    } catch {
      setError(
        isEn
          ? "Network error while checking answers."
          : "Lỗi kết nối mạng khi chấm bài."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyShare = async () => {
    if (!saved) return;
    const text = isEn ? saved.result.shareTextEn : saved.result.shareTextVi;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <Card
      id="daily-warmup"
      className="scroll-mt-24 flex flex-col justify-between overflow-hidden border-emerald-200/80 p-5 sm:p-6 dark:border-emerald-900/60"
    >
      <div className="space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="gap-1 bg-emerald-700 text-white border-emerald-700">
                <Zap className="h-3.5 w-3.5" />
                {isEn
                  ? `2-Min IELTS Bite #${puzzleNumber}`
                  : `Khởi động 2 phút #${puzzleNumber}`}
              </Badge>
              <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                {vnDate}
              </span>
            </div>
            <h3 className="mt-2 text-base font-bold text-slate-900 sm:text-lg dark:text-white">
              {isEn
                ? "3 quick IELTS traps"
                : "3 câu bẫy IELTS siêu nhanh"}
            </h3>
          </div>

          {!saved && (
            <div className="flex items-center gap-1.5" aria-label={isEn ? "Progress" : "Tiến độ"}>
              {questions.map((q, idx) => {
                const isDone = Boolean(answers[q.id]);
                const isCurrent = idx === stepIdx;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setStepIdx(idx)}
                    aria-current={isCurrent ? "step" : "false"}
                    aria-label={`${isEn ? "Question" : "Câu"} ${idx + 1}`}
                    className={`h-8 w-8 rounded-lg text-sm font-bold transition cursor-pointer ${
                      isCurrent
                        ? "bg-emerald-700 text-white ring-2 ring-emerald-600/30"
                        : isDone
                        ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300"
          >
            {error}
          </p>
        )}

        {/* Interactive Question View */}
        {!saved && currentQuestion && (
          <div className="space-y-3">
            <div className="space-y-2 border-t border-border pt-4">
              <span className="inline-flex text-sm font-semibold text-[var(--ink)]">
                {isEn ? currentQuestion.badgeEn : currentQuestion.badgeVi}
              </span>
              {currentQuestion.context && (
                <p className="text-sm leading-relaxed text-slate-700 italic dark:text-slate-300">
                  {currentQuestion.context}
                </p>
              )}
              <p className="text-base font-bold leading-snug text-slate-900 dark:text-white">
                {isEn ? currentQuestion.promptEn : currentQuestion.promptVi}
              </p>
            </div>

            <div className="grid gap-2 sm:grid-cols-3 md:grid-cols-1 lg:grid-cols-3">
              {currentQuestion.options.map((opt) => {
                const selected = answers[currentQuestion.id] === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectOption(currentQuestion.id, opt.id)}
                    aria-pressed={selected}
                    className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition cursor-pointer ${
                      selected
                        ? "border-emerald-700 bg-emerald-50 font-semibold text-emerald-950 ring-1 ring-emerald-600/30 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-100"
                        : "border-slate-200 bg-white text-slate-800 hover:border-emerald-400 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-200"
                    }`}
                  >
                    <span>{opt.label}</span>
                    {selected && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-sm text-slate-600 dark:text-slate-300">
                {isEn
                  ? `${answeredCount}/${questions.length} answered`
                  : `Đã chọn ${answeredCount}/${questions.length} câu`}
              </span>

              <div className="flex items-center gap-2">
                {stepIdx < questions.length - 1 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={answers[currentQuestion.id] ? "default" : "outline"}
                    onClick={() => setStepIdx((i) => Math.min(questions.length - 1, i + 1))}
                  >
                    {isEn ? "Next question" : "Câu tiếp theo"}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={!allAnswered || submitting}
                    onClick={() => void handleSubmit()}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {isEn ? "Checking..." : "Đang chấm..."}
                      </>
                    ) : (
                      <>
                        <Flame className="h-3.5 w-3.5" />
                        {isEn ? "Check & Save Streak" : "Chấm điểm & Giữ Streak"}
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Graded Result View (Wordle-style Grid + Explanations) */}
        {saved && (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-900/70 dark:bg-emerald-950/35">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-xl tracking-widest" aria-label={saved.result.shareGrid}>
                    {saved.result.shareGrid}
                  </span>
                  <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {saved.result.score}/{saved.result.total}{" "}
                    {isEn ? "correct" : "câu đúng"}
                  </span>
                </div>
                <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  {saved.streakSaved && saved.streakCount
                    ? isEn
                      ? `Streak protected: ${saved.streakCount} days in a row!`
                      : `Đã giữ vững chuỗi ${saved.streakCount} ngày liên tiếp!`
                    : isAuthenticated
                    ? isEn
                      ? "Today's warmup completed!"
                      : "Bạn đã hoàn thành khởi động hôm nay!"
                    : isEn
                    ? "Sign in to save your Streak and feed Onie every day."
                    : "Đăng nhập để lưu chuỗi Streak & nuôi Onie mỗi ngày."}
                </p>
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleCopyShare()}
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    {isEn ? "Copied!" : "Đã chép!"}
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    {isEn ? "Share result" : "Khoe kết quả"}
                  </>
                )}
              </Button>
            </div>

            <div className="space-y-2">
              {saved.result.items.map((item, idx) => {
                const q = questions.find((x) => x.id === item.questionId);
                return (
                  <div
                    key={item.questionId}
                    className={`rounded-xl border p-3 text-sm space-y-1 ${
                      item.isCorrect
                        ? "border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20"
                        : "border-rose-200/80 bg-rose-50/40 dark:border-rose-900/60 dark:bg-rose-950/20"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5 font-bold">
                      <span className="inline-flex items-center gap-1 text-slate-900 dark:text-white">
                        {item.isCorrect ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="h-4 w-4 text-rose-700 dark:text-rose-400" />
                        )}
                        {isEn ? `Q${idx + 1}` : `Câu ${idx + 1}`} ·{" "}
                        {q ? (isEn ? q.badgeEn : q.badgeVi) : ""}
                      </span>
                      <span className="text-emerald-800 dark:text-emerald-300">
                        {isEn ? "Key:" : "Đáp án:"} {item.correctOptionId}
                      </span>
                    </div>
                    <p className="leading-relaxed text-slate-700 dark:text-slate-300">
                      {isEn ? item.explanationEn : item.explanationVi}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {!isAuthenticated ? (
                <Link
                  href="/auth?next=/progress"
                  rel="nofollow"
                  prefetch={false}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-sm font-bold text-white hover:bg-emerald-800"
                >
                  <Sparkles className="h-4 w-4" />
                  {isEn ? "Sign in to save Streak" : "Đăng nhập lưu chuỗi Streak"}
                </Link>
              ) : (
                <Link
                  href="/tests/reading"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-sm font-bold text-white hover:bg-emerald-800"
                >
                  {isEn ? "Keep momentum: Practice Reading →" : "Đang vào guồng: Làm tiếp Reading →"}
                </Link>
              )}
              <Link
                href="/daily-exam"
                className="text-sm font-bold text-emerald-700 hover:underline dark:text-emerald-300"
              >
                {isEn ? "Try Daily Exam →" : "Làm Đề thi mỗi ngày →"}
              </Link>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
