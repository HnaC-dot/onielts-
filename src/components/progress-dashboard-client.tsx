"use client";

import { ResumeStudy } from "@/components/resume-study";
import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Eye,
  Flame,
  Headphones,
  Layers,
  Loader2,
  Lock,
  Mic,
  PenTool,
  Shield,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  calculateBandGap,
  formatStudyTime,
  type HistorySkillFilter,
  type ProgressAttemptReviewPayload,
  type ProgressHistoryPage,
  type ProgressSummaryPayload,
} from "@/lib/progress-shared";
import type { IeltsSkill } from "@/lib/types";
import type { DailyStudyPlanPayload } from "@/lib/study-plan";
import { StudyPlanCard } from "@/components/study-plan-card";
import { SkillBandChartSvg } from "@/components/progress/skill-band-chart";
import { AttemptReviewModal } from "@/components/progress/attempt-review-modal";
import { ActivityHeatmapCard } from "@/components/progress/activity-heatmap-card";
import { OnieCompanionCard } from "@/components/habit/onie-companion-card";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { useDialogA11y } from "@/components/ui/accessible-dialog";

interface ProgressDashboardClientProps {
  showCourseProgress: boolean;
  ownerId: string;
  userName: string;
  locale: string;
  initialSummary: ProgressSummaryPayload;
  initialHistory: ProgressHistoryPage;
  initialStudyPlan?: DailyStudyPlanPayload | null;
}

const TARGET_BAND_OPTIONS = [4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0];

function progressLoadError(status: number, isEn: boolean) {
  if (status === 401) return isEn ? "Please sign in again." : "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
  if (status === 429) return isEn ? "Too many requests. Please wait and try again." : "Bạn thao tác quá nhanh. Vui lòng đợi rồi thử lại.";
  if (status >= 500) return isEn ? "Server unavailable. Please try again." : "Máy chủ tạm thời gián đoạn. Vui lòng thử lại.";
  return isEn ? "Could not load data. Please try again." : "Không thể tải dữ liệu. Vui lòng thử lại.";
}

export function ProgressDashboardClient({
  ownerId,
  userName,
  locale,
  initialSummary,
  initialHistory,
  initialStudyPlan = null,
  showCourseProgress,
}: ProgressDashboardClientProps) {
  const router = useRouter();
  const isEn = locale === "en";

  const [summary, setSummary] = useState<ProgressSummaryPayload>(initialSummary);
  const [history, setHistory] = useState<ProgressHistoryPage>(initialHistory);
  const latest = history.items[0] ?? null;

  // Recommend either the first missing skill (to complete all 4) or the weakest estimated skill
  const skillOrder: Array<{ skill: IeltsSkill; band: number | null }> = [
    { skill: "reading", band: summary.estimatedBands.reading },
    { skill: "listening", band: summary.estimatedBands.listening },
    { skill: "writing", band: summary.estimatedBands.writing },
    { skill: "speaking", band: summary.estimatedBands.speaking },
  ];
  const missingSkill = skillOrder.find((s) => s.band === null)?.skill;
  const weakestSkill = skillOrder
    .filter((s): s is { skill: IeltsSkill; band: number } => s.band !== null)
    .sort((a, b) => a.band - b.band)[0]?.skill;
  const nextSkill: IeltsSkill = missingSkill ?? weakestSkill ?? latest?.skill ?? "reading";
  const practiceHref = nextSkill === "reading" || nextSkill === "listening" ? "/tests/" + nextSkill : "/" + nextSkill;
  const [skillFilter, setSkillFilter] = useState<HistorySkillFilter>("all");
  const [historyLoading, setHistoryLoading] = useState(false);

  // Target band inline edit
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetDraft, setTargetDraft] = useState<number>(initialSummary.targetBand);
  const [savingTarget, setSavingTarget] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  // Active chart skill tab
  const [chartSkill, setChartSkill] = useState<IeltsSkill>("reading");

  // Attempt review modal
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewData, setReviewData] = useState<ProgressAttemptReviewPayload | null>(null);
  const [reviewError, setReviewError] = useState("");

  // Clear history modal
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearScope, setClearScope] = useState<"all" | "tests" | "writing" | "speaking" | "daily">("all");
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState("");
  const clearDialogRef = useRef<HTMLDivElement | null>(null);
  const clearCancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useDialogA11y({
    open: clearModalOpen,
    containerRef: clearDialogRef,
    initialFocusRef: clearCancelBtnRef,
    onClose: () => {
      if (!clearing) {
        setClearModalOpen(false);
        setClearError("");
      }
    },
  });

  const [historyError, setHistoryError] = useState("");
  const historyRequest = useRef<AbortController | null>(null);
  const reviewRequest = useRef<AbortController | null>(null);
  useEffect(() => () => {
    historyRequest.current?.abort();
    reviewRequest.current?.abort();
  }, []);

  // Close open modals on Escape
  useEffect(() => {
    if (!clearModalOpen && !reviewLoading && !reviewData && !reviewError) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (clearModalOpen) {
        setClearModalOpen(false);
      } else {
        reviewRequest.current?.abort();
        setReviewLoading(false);
        setReviewData(null);
        setReviewError("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearModalOpen, reviewLoading, reviewData, reviewError]);

  const fetchHistoryPage = useCallback(
    async (nextSkill: HistorySkillFilter, nextPage: number) => {
      historyRequest.current?.abort();
      const controller = new AbortController();
      historyRequest.current = controller;
      const { signal } = controller;
      setHistoryLoading(true);
      setHistoryError("");
      try {
        const params = new URLSearchParams({ skill: nextSkill, page: String(nextPage), pageSize: "10" });
        const res = await fetch('/api/progress/history?' + params, { signal });
        if (signal.aborted) return;
        if (!res.ok) {
          setHistoryError(progressLoadError(res.status, isEn));
          return;
        }
        const data = await res.json() as ProgressHistoryPage;
        if (!Array.isArray(data?.items)) throw new Error("Invalid history");
        if (!signal.aborted) setHistory(data);
      } catch {
        if (!signal.aborted) setHistoryError(progressLoadError(0, isEn));
      } finally {
        if (!signal.aborted) setHistoryLoading(false);
      }
    },
    [isEn]
  );

  const handleFilterChange = (nextSkill: HistorySkillFilter) => {
    setSkillFilter(nextSkill);
    void fetchHistoryPage(nextSkill, 1);
  };

  const handleSaveTarget = async () => {
    setSavingTarget(true);
    setStatusMsg("");
    try {
      const res = await fetch("/api/progress", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target_band: targetDraft }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(data.error || "Không thể lưu mục tiêu Band.");
        return;
      }
      setSummary((prev) => ({ ...prev, targetBand: data.targetBand }));
      setEditingTarget(false);
      setStatusMsg(
        isEn
          ? `Target updated to Band ${Number(data.targetBand).toFixed(1)}.`
          : `Đã cập nhật mục tiêu Band ${Number(data.targetBand).toFixed(1)}.`
      );
      router.refresh();
    } catch {
      setStatusMsg(
        isEn
          ? "Network error while saving target Band."
          : "Lỗi kết nối máy chủ khi lưu mục tiêu Band."
      );
    } finally {
      setSavingTarget(false);
    }
  };

  const handleOpenReview = async (kind: "test" | "daily" | "writing" | "speaking", id: string) => {
    reviewRequest.current?.abort();
    const controller = new AbortController();
    reviewRequest.current = controller;
    const { signal } = controller;
    setReviewLoading(true);
    setReviewError("");
    setReviewData(null);
    try {
      const res = await fetch(
        `/api/progress/attempt/${encodeURIComponent(id)}?kind=${encodeURIComponent(kind)}`,
        { signal }
      );
      if (signal.aborted) return;
      if (!res.ok) {
        setReviewError(progressLoadError(res.status, isEn));
        return;
      }
      const data = await res.json() as ProgressAttemptReviewPayload;
      if (!signal.aborted) setReviewData(data);
    } catch {
      if (!signal.aborted) setReviewError(progressLoadError(0, isEn));
    } finally {
      if (!signal.aborted) setReviewLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const kind = params.get("reviewKind");
    const id = params.get("reviewId");
    if (
      !id ||
      (kind !== "writing" && kind !== "speaking" && kind !== "test" && kind !== "daily")
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void handleOpenReview(kind, id);
    }, 0);
    return () => window.clearTimeout(timer);
    // Only auto-open from initial query string once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closeReview = () => {
    reviewRequest.current?.abort();
    setReviewLoading(false);
    setReviewData(null);
    setReviewError("");
  };

  const handleClearHistory = async () => {
    setClearing(true);
    setStatusMsg("");
    setClearError("");
    try {
      const res = await fetch("/api/progress", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: clearScope, confirm: clearScope === "all" }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setClearError(err.error || "Xóa lịch sử thất bại.");
        return;
      }
      setClearModalOpen(false);
      setClearError("");
      const [sumRes] = await Promise.all([
        fetch("/api/progress"),
        fetchHistoryPage(skillFilter, 1),
      ]);
      if (sumRes.ok) {
        const nextSummary = (await sumRes.json().catch(() => null)) as ProgressSummaryPayload | null;
        if (nextSummary) setSummary(nextSummary);
      }
      setStatusMsg(
        isEn ? "Learning history cleared." : "Đã xóa lịch sử học tập đã chọn."
      );
      router.refresh();
    } catch {
      setStatusMsg(
        isEn
          ? "Network error while clearing history."
          : "Lỗi kết nối máy chủ khi xóa lịch sử."
      );
    } finally {
      setClearing(false);
    }
  };

  const skillCards: Array<{
    key: IeltsSkill;
    label: string;
    band: number | null;
    latestText: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      key: "reading",
      label: "Reading",
      band: summary.estimatedBands.reading,
      latestText: summary.latestScores.reading
        ? summary.latestScores.reading.band !== null
          ? `${isEn ? "Latest" : "Gần nhất"}: Band ${summary.latestScores.reading.band.toFixed(1)} (${summary.latestScores.reading.rawScore}/${summary.latestScores.reading.maxScore} ${
              isEn ? "correct" : "câu"
            })`
          : `${isEn ? "Latest practice" : "Luyện phần gần nhất"}: ${summary.latestScores.reading.rawScore}/${summary.latestScores.reading.maxScore} ${
              isEn ? "correct" : "câu"
            }`
        : isEn
        ? "No attempts yet"
        : "Chưa có bài",
      href: "/tests/reading",
      icon: BookOpen,
    },
    {
      key: "listening",
      label: "Listening",
      band: summary.estimatedBands.listening,
      latestText: summary.latestScores.listening
        ? summary.latestScores.listening.band !== null
          ? `${isEn ? "Latest" : "Gần nhất"}: Band ${summary.latestScores.listening.band.toFixed(1)} (${summary.latestScores.listening.rawScore}/${summary.latestScores.listening.maxScore} ${
              isEn ? "correct" : "câu"
            })`
          : `${isEn ? "Latest practice" : "Luyện phần gần nhất"}: ${summary.latestScores.listening.rawScore}/${summary.latestScores.listening.maxScore} ${
              isEn ? "correct" : "câu"
            }`
        : isEn
        ? "No attempts yet"
        : "Chưa có bài",
      href: "/tests/listening",
      icon: Headphones,
    },
    {
      key: "writing",
      label: "Writing · Onie",
      band: summary.estimatedBands.writing,
      latestText: summary.latestScores.writing
        ? `${isEn ? "Latest" : "Gần nhất"}: Band ${summary.latestScores.writing.band.toFixed(1)}`
        : isEn
        ? "No essays yet"
        : "Chưa có bài",
      href: "/writing",
      icon: PenTool,
    },
    {
      key: "speaking",
      label: "Speaking · Onie",
      band: summary.estimatedBands.speaking,
      latestText: summary.latestScores.speaking
        ? `${isEn ? "Latest" : "Gần nhất"}: Band ${summary.latestScores.speaking.band.toFixed(1)}`
        : isEn
        ? "No recordings yet"
        : "Chưa có bài",
      href: "/speaking",
      icon: Mic,
    },
  ];

  const overallGap = calculateBandGap(
    summary.estimatedBands.overall,
    summary.targetBand
  );
  const completedSkillCount = skillCards.filter((s) => s.band !== null).length;
  const totalSubmissionsCount =
    summary.counts.testsCompleted +
    summary.counts.dailyExamsCompleted +
    summary.counts.writingCount +
    summary.counts.speakingCount;
  const overallProgressPct =
    summary.estimatedBands.overall !== null && summary.targetBand > 0
      ? Math.min(100, Math.round((summary.estimatedBands.overall / summary.targetBand) * 100))
      : 0;

  const historyRetryHref = (item: { kind: string; skill: IeltsSkill; testSlug?: string }) => {
    if (!item.testSlug) return null;
    if (item.skill === "writing") return `/writing/${item.testSlug}`;
    if (item.skill === "speaking") return `/speaking/${item.testSlug}`;
    return `/tests/${item.testSlug}`;
  };

  const fullRoomReviewHref = (item: { kind: string; id: string; skill: IeltsSkill; testSlug?: string }) => {
    if (item.kind === "test" && item.testSlug && (item.skill === "reading" || item.skill === "listening")) {
      return `/tests/${item.testSlug}?attemptId=${encodeURIComponent(item.id)}`;
    }
    return null;
  };

  const renderPremiumAnalytics = () => (
    <div className="space-y-6">
      {summary.isPremium ? (
        <>
          {/* 1. Score Trend Chart */}
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-emerald-600" />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {isEn
                      ? "Band Score Trend Over Time"
                      : "Biểu đồ điểm Band theo thời gian"}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isEn
                      ? "Tracks full 40Q tests and Onie Writing/Speaking evaluations against your target."
                      : "Theo dõi tiến bộ từng lần làm đề 40 câu và kết quả Onie chấm so với đường mục tiêu."}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(["reading", "listening", "writing", "speaking"] as IeltsSkill[]).map(
                  (sk) => (
                    <button
                      key={sk}
                      type="button"
                      onClick={() => setChartSkill(sk)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold capitalize transition cursor-pointer ${
                        chartSkill === sk
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                      }`}
                    >
                      {sk}
                    </button>
                  )
                )}
              </div>
            </div>

            <SkillBandChartSvg
              points={summary.charts ? summary.charts[chartSkill] : []}
              targetBand={summary.targetBand}
              skillLabel={chartSkill.toUpperCase()}
              isEn={isEn}
            />
          </Card>

          {/* 2. Question-Type Mistake Analytics + 3. Next Practice Recommendations */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="min-w-0 p-4 sm:p-6 lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Target className="h-5 w-5 text-emerald-600" />
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {isEn
                        ? "Mistake Analytics by Question Type"
                        : "Phân tích lỗi sai theo dạng câu hỏi"}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {isEn
                        ? "Sorted from weakest to strongest so you know exactly what to drill next."
                        : "Xếp từ dạng sai nhiều nhất đến tốt nhất, kèm nút luyện lại ngay."}
                    </p>
                  </div>
                </div>
                <Link
                  href="/mistakes"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  {isEn ? "Open Mistake Notebook" : "Sổ tay lỗi sai"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {summary.questionTypeStats && summary.questionTypeStats.length > 0 ? (
                <div className="space-y-3.5">
                  {summary.questionTypeStats.map((st, idx) => (
                    <div key={st.type} className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                          {idx === 0 && st.wrong > 0 && (
                            <Badge variant="amber">
                              {isEn ? "Weakest" : "Hay sai nhất"}
                            </Badge>
                          )}
                          <span>{isEn ? st.labelEn : st.labelVi}</span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`font-bold ${
                              st.accuracyPercent >= 75
                                ? "text-emerald-600"
                                : st.accuracyPercent >= 55
                                ? "text-amber-600"
                                : "text-red-600"
                            }`}
                          >
                            {st.correct}/{st.total} ({st.accuracyPercent}%)
                          </span>
                          <Link
                            href={st.practiceHref}
                            className="inline-flex items-center gap-0.5 rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300"
                          >
                            {isEn ? "Drill" : "Luyện lại"}
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        </div>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${
                            st.accuracyPercent >= 75
                              ? "bg-emerald-600"
                              : st.accuracyPercent >= 55
                              ? "bg-amber-500"
                              : "bg-red-500"
                          }`}
                          style={{ width: `${st.accuracyPercent}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  {isEn
                    ? "Complete at least one Reading or Listening test to analyze accuracy by question type."
                    : "Hoàn thành ít nhất 1 đề Reading hoặc Listening để phân tích tỷ lệ đúng theo từng dạng câu hỏi."}
                </p>
              )}
            </Card>

            <Card className="p-6 lg:col-span-5 space-y-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {isEn ? "Recommended Next Practice" : "Gợi ý bài tiếp theo"}
                </h2>
              </div>
              <div className="space-y-3">
                {(summary.recommendations ?? []).map((rec, idx) => (
                  <Link
                    key={`${rec.href}-${idx}`}
                    href={rec.href}
                    className="block rounded-xl border border-slate-200 p-3.5 transition hover:border-emerald-400 hover:bg-emerald-50/30 dark:border-slate-800 dark:hover:bg-emerald-950/20 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary" className="uppercase">
                        {rec.skill}
                      </Badge>
                      <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                        {rec.badgeText}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {isEn ? rec.titleEn : rec.titleVi}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isEn ? rec.reasonEn : rec.reasonVi}
                    </p>
                  </Link>
                ))}
              </div>
            </Card>
          </div>
        </>
      ) : (
        <Card className="border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-white p-6 dark:border-emerald-900/60 dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                <Lock className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {isEn
                    ? "Unlock Progress Charts & Mistake Analytics"
                    : "Mở khóa Biểu đồ Tiến bộ & Phân tích Dạng câu hay sai"}
                </h3>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {isEn
                    ? "Track your Band trend across all 4 skills, pinpoint weak question types (T/F/NG, Matching Headings, MCQ...), and get tailored drills."
                    : "Theo dõi biểu đồ tiến bộ 4 kỹ năng, xem rõ dạng câu bạn hay mất điểm nhất (T/F/NG, Matching Headings, MCQ...) và nhận lộ trình luyện bù."}
                </p>
                {summary.lockedMeta.trackedQuestionTypesCount > 0 && (
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {isEn
                      ? `${summary.lockedMeta.trackedQuestionTypesCount} question types already tracked from your attempts.`
                      : `Hệ thống đã ghi nhận sẵn ${summary.lockedMeta.trackedQuestionTypesCount} dạng câu hỏi từ bài làm của bạn.`}
                  </p>
                )}
              </div>
            </div>
            <Link href="/pricing" className="shrink-0">
              <Button>
                <Crown className="h-4 w-4" />
                {isEn ? "Upgrade to Premium" : "Khám phá Premium"}
              </Button>
            </Link>
          </div>
        </Card>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl overflow-x-clip px-4 py-8 sm:px-6 space-y-6">
      {/* Header + Primary Practice CTA */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {isEn ? "Learning Progress" : "Tiến độ học tập"}
            </h1>
            <Badge variant={summary.isPremium ? "default" : "secondary"}>
              {summary.isPremium ? (
                <span className="inline-flex items-center gap-1">
                  <Crown className="h-3 w-3" /> Premium
                </span>
              ) : (
                "Free"
              )}
            </Badge>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">{userName}</p>
          {statusMsg && (
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {statusMsg}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/wrapped">
            <Button variant="outline">
              <Sparkles className="h-4 w-4 text-amber-500" />
              IELTS Wrapped
            </Button>
          </Link>
          <Link href="/tests">
            <Button>
              {isEn ? "Practice Tests" : "Làm thêm đề"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>

      {/* HERO OVERALL IELTS BAND CARD (4 Skills) */}
      <Card className="overflow-hidden border-emerald-200/90 bg-gradient-to-br from-emerald-50/80 via-white to-white p-5 sm:p-6 dark:border-emerald-900/70 dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
              <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">
                Overall
              </span>
              <span className="text-4xl font-extrabold leading-none tabular-nums">
                {summary.estimatedBands.overall !== null
                  ? summary.estimatedBands.overall.toFixed(1)
                  : "—"}
              </span>
              <span className="mt-1 text-[10px] font-medium opacity-85">
                {completedSkillCount}/4 {isEn ? "skills" : "kỹ năng"}
              </span>
            </div>

            <div className="min-w-0 space-y-1.5">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {completedSkillCount === 4
                  ? isEn
                    ? "Estimated IELTS Overall Band (4 Skills)"
                    : "Điểm IELTS Overall ước tính (đủ 4 kỹ năng)"
                  : completedSkillCount > 0
                  ? isEn
                    ? `Estimated Band (${completedSkillCount}/4 skills completed)`
                    : `Điểm ước tính tạm thời (${completedSkillCount}/4 kỹ năng)`
                  : isEn
                  ? "Complete tests across 4 skills to unlock your Overall Band"
                  : "Hoàn thành bài ở 4 kỹ năng để ước tính điểm IELTS Overall"}
              </h2>

              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                {!editingTarget ? (
                  <span className="inline-flex items-center gap-2">
                    <span>
                      {isEn ? "Target Band:" : "Mục tiêu:"}{" "}
                      <strong className="text-emerald-700 dark:text-emerald-400">
                        Band {summary.targetBand.toFixed(1)}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetDraft(summary.targetBand);
                        setEditingTarget(true);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {isEn ? "Edit" : "Đổi mục tiêu"}
                    </button>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <select
                      aria-label="Target Band"
                      value={targetDraft}
                      onChange={(e) => setTargetDraft(Number(e.target.value))}
                      className="rounded-lg border border-emerald-400 bg-white px-2 py-1 text-xs font-bold text-slate-900 dark:bg-slate-900 dark:text-white"
                    >
                      {TARGET_BAND_OPTIONS.map((b) => (
                        <option key={b} value={b}>
                          Band {b.toFixed(1)}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      size="sm"
                      disabled={savingTarget}
                      onClick={handleSaveTarget}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {isEn ? "Save" : "Lưu"}
                    </Button>
                    <button
                      type="button"
                      onClick={() => setEditingTarget(false)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                )}

                {overallGap !== null && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      overallGap <= 0
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                    }`}
                  >
                    {overallGap <= 0
                      ? isEn
                        ? "Target reached!"
                        : "Đã đạt mục tiêu!"
                      : isEn
                      ? `-${overallGap.toFixed(1)} band to target`
                      : `Còn thiếu ${overallGap.toFixed(1)} band`}
                  </span>
                )}
              </div>

              {summary.estimatedBands.overall !== null && (
                <div className="max-w-sm pt-1">
                  <div className="h-2 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all"
                      style={{ width: `${overallProgressPct}%` }}
                    />
                  </div>
                </div>
              )}
              {completedSkillCount > 0 && completedSkillCount < 4 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? "Official IELTS Overall requires all 4 skills (full 40Q tests for Reading/Listening + Onie Writing & Speaking)."
                    : "Điểm Overall chuẩn IELTS cần đủ 4 kỹ năng (đề đủ 40 câu cho Reading/Listening + bài chấm Writing & Speaking)."}
                </p>
              )}
            </div>
          </div>

          {/* Quick next-action buttons */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {latest && (
              <Button
                type="button"
                variant="outline"
                className="min-h-10"
                disabled={reviewLoading || clearing}
                onClick={() => void handleOpenReview(latest.kind, latest.id)}
              >
                <Eye className="size-4" />
                {isEn ? "Review latest" : "Xem bài gần nhất"}
              </Button>
            )}
            <Link
              href="/mock-test"
              className={buttonVariants({ variant: "outline", className: "min-h-10" })}
            >
              <Award className="size-4 text-emerald-600" />
              {isEn ? "4-Skill TRF PDF" : "Phiếu điểm TRF"}
            </Link>
            <Link
              href={practiceHref}
              prefetch={false}
              className={buttonVariants({ className: "min-h-10" })}
            >
              {missingSkill
                ? isEn
                  ? `Complete ${nextSkill.charAt(0).toUpperCase() + nextSkill.slice(1)}`
                  : `Bổ sung ${nextSkill.charAt(0).toUpperCase() + nextSkill.slice(1)}`
                : isEn
                ? `Boost ${nextSkill.charAt(0).toUpperCase() + nextSkill.slice(1)}`
                : `Cải thiện ${nextSkill.charAt(0).toUpperCase() + nextSkill.slice(1)}`}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </Card>

      <ResumeStudy key={ownerId} owner={ownerId} en={isEn} placement="progress" />

      {initialStudyPlan && (
        <StudyPlanCard
          initialPlan={initialStudyPlan}
          isEn={isEn}
          onTargetBandUpdated={(nextBand) => {
            setTargetDraft(nextBand);
            setSummary((prev) => ({ ...prev, targetBand: nextBand }));
          }}
        />
      )}

      {/* Daily Habit Loop: Live Onie Companion + 12-Week Study Consistency Heatmap */}
      {summary.activityHeatmap && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <OnieCompanionCard
              vnDate={summary.activityHeatmap.vnToday}
              streakCount={summary.streakCount}
              initialWarmupDone={Boolean(summary.todayQuestSignals?.activeToday)}
              initialPracticeDone={Boolean(summary.todayQuestSignals?.practiceDone)}
              initialBreakthroughDone={Boolean(summary.todayQuestSignals?.breakthroughDone)}
              isEn={isEn}
              isAuthenticated
            />
          </div>
          <div className="lg:col-span-7">
            <ActivityHeatmapCard
              heatmap={summary.activityHeatmap}
              isEn={isEn}
            />
          </div>
        </div>
      )}

      {/* 4 Skill Cards: Estimated Band vs Target Gap */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {skillCards.map((sk) => {
          const Icon = sk.icon;
          const gap = calculateBandGap(sk.band, summary.targetBand);
          return (
            <Link key={sk.key} href={sk.href}>
              <Card className="h-full p-5 transition hover:border-emerald-400 hover:shadow-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                    <Icon className="h-4 w-4 text-emerald-600" />
                    {sk.label}
                  </span>
                  {gap !== null ? (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        gap <= 0
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                      }`}
                    >
                      {gap <= 0
                        ? isEn
                          ? "On target"
                          : "Đạt mục tiêu"
                        : `-${gap.toFixed(1)} vs ${summary.targetBand.toFixed(1)}`}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400">
                      {isEn ? "No band yet" : "Chưa ước tính"}
                    </span>
                  )}
                </div>
                <div className="flex items-baseline gap-2">
                  <p className="text-3xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {sk.band !== null ? sk.band.toFixed(1) : "—"}
                  </p>
                  {sk.band !== null && (
                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      {isEn ? "Avg (last 5)" : "TB 5 bài gần nhất"}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {sk.latestText}
                </p>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* KPI Row: Streak, Weekly Study Time, Total Submissions (all 4 skills), Flashcards Learned */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{isEn ? "Study Streak" : "Chuỗi ngày học"}</span>
            <Flame className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
            {summary.streakCount} {isEn ? "days" : "ngày"}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {isEn ? "Updated daily (UTC+7)" : "Tính liên tiếp theo ngày (giờ VN)"}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{isEn ? "Study Time (7 days)" : "Thời gian học tuần này"}</span>
            <Clock className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatStudyTime(summary.weeklyStudySeconds, isEn)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {isEn ? "All 4 skills & Daily Exam" : "Tổng Reading, Listening, Writing & Speaking"}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{isEn ? "Completed Sessions" : "Tổng bài đã nộp"}</span>
            <BookOpen className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
            {totalSubmissionsCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {summary.counts.testsCompleted + summary.counts.dailyExamsCompleted}{" "}
            {isEn ? "R/L & Daily" : "R/L & Ngày"} · {summary.counts.writingCount} Writing ·{" "}
            {summary.counts.speakingCount} Speaking
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{isEn ? "Flashcards Learned" : "Từ Flashcard đã học"}</span>
            <Layers className="h-4 w-4 text-violet-600" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
            {summary.counts.flashcardsLearned}
            <span className="text-base font-medium text-slate-400">
              /{summary.counts.flashcardsTotal}
            </span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {isEn ? "Reviewed at least once" : "Số từ đã ôn tập ít nhất 1 lần"}
          </p>
        </Card>
      </div>

      {/* Premium users see charts right above History; Free users see their History FIRST */}
      {summary.isPremium && renderPremiumAnalytics()}

      {/* ===================================================================== */}
      {/* PAGINATED & FILTERABLE ATTEMPT HISTORY (Free & Premium)               */}
      {/* ===================================================================== */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="min-w-0 max-w-full overflow-hidden p-4 sm:p-6 lg:col-span-8 space-y-4">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {isEn ? "Attempt & Submission History" : "Lịch sử làm đề & chấm bài"}
              </h2>
              <p className="text-xs text-slate-500">
                {isEn
                  ? `Showing ${history.items.length} of ${history.total} records`
                  : `Hiển thị ${history.items.length}/${history.total} lượt làm bài`}
              </p>
            </div>

            <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: isEn ? "All" : "Tất cả" },
                  { id: "reading", label: "Reading" },
                  { id: "listening", label: "Listening" },
                  { id: "writing", label: "Writing" },
                  { id: "speaking", label: "Speaking" },
                  { id: "daily", label: isEn ? "Daily" : "Đề mỗi ngày" },
                ] as Array<{ id: HistorySkillFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  disabled={clearing}
                  onClick={() => handleFilterChange(f.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                    skillFilter === f.id
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {historyLoading ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-600" />
              {isEn ? "Loading history..." : "Đang tải lịch sử..."}
            </div>
          ) : historyError ? (
            <div role="alert" className="p-5 text-sm text-red-700 dark:text-red-300">
              {historyError}
              <button type="button" className="ml-2 underline" onClick={() => void fetchHistoryPage(skillFilter, 1)}>
                {isEn ? "Retry" : "Thử lại"}
              </button>
            </div>
          ) : history.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-800">
              {isEn
                ? "No submissions found for this filter yet."
                : "Chưa có lượt làm bài nào trong mục này."}
            </div>
          ) : (
            <div className="min-w-0 divide-y divide-slate-100 dark:divide-slate-800">
              {history.items.map((item) => {
                const retryHref = historyRetryHref(item);
                const fullReviewHref = fullRoomReviewHref(item);
                return (
                <div
                  key={`${item.kind}-${item.id}`}
                  className="flex min-w-0 flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
                      <Badge variant="secondary" className="shrink-0 uppercase">
                        {item.kind === "daily" ? "Daily" : item.skill}
                      </Badge>
                      <span className="min-w-0 break-words text-sm font-bold text-slate-900 sm:truncate dark:text-white">
                        {item.title}
                      </span>
                    </div>
                    <p className="min-w-0 break-words text-xs text-slate-500 sm:truncate dark:text-slate-400">
                      {item.subtitle} · {formatStudyTime(item.durationSeconds, isEn)} ·{" "}
                      {new Date(item.completedAt).toLocaleString(isEn ? "en-GB" : "vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {item.bandScore !== null && item.bandScore > 0 && (
                      <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                        Band {item.bandScore.toFixed(1)}
                      </span>
                    )}
                    {fullReviewHref ? (
                      <Link href={fullReviewHref}>
                        <Button type="button" size="sm" variant="outline">
                          <Eye className="h-3.5 w-3.5" />
                          {isEn ? "Full Review" : "Xem chữa bài"}
                        </Button>
                      </Link>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleOpenReview(item.kind, item.id)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {isEn ? "Review" : "Xem lại"}
                      </Button>
                    )}
                    {retryHref && (
                      <Link href={retryHref}>
                        <Button type="button" size="sm" variant="ghost">
                          {isEn ? "Retry" : "Làm lại"}
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}

          {/* Server pagination controls */}
          {!historyError && history.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 pt-4 text-xs dark:border-slate-800">
              <span className="text-slate-500">
                {isEn
                  ? `Page ${history.page} of ${history.totalPages}`
                  : `Trang ${history.page} / ${history.totalPages}`}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={history.page <= 1 || historyLoading}
                  onClick={() => void fetchHistoryPage(skillFilter, history.page - 1)}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {isEn ? "Prev" : "Trước"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={history.page >= history.totalPages || historyLoading}
                  onClick={() => void fetchHistoryPage(skillFilter, history.page + 1)}
                >
                  {isEn ? "Next" : "Sau"}
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </Card>

        {/* Course Progress + Privacy Note + Clear History */}
        <div className="min-w-0 lg:col-span-4 space-y-6">
          {showCourseProgress && (
            <Card className="min-w-0 p-4 sm:p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {isEn ? "Course Progress" : "Tiến độ Khóa học"}
              </h2>
              <div className="space-y-3">
                {summary.courseProgress.map((course) => (
                  <div
                    key={course.courseId}
                    className="block rounded-xl border border-slate-200 p-3.5 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="truncate pr-2">
                        {isEn ? course.titleEn : course.titleVi}
                      </span>
                      <Badge>{course.progressPercent}%</Badge>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full bg-emerald-600"
                        style={{ width: `${course.progressPercent}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card className="p-5 bg-slate-50/70 dark:bg-slate-900/50 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
              <Shield className="h-4 w-4 text-emerald-600" />
              <span>{isEn ? "Privacy & History" : "Quyền riêng tư & Dữ liệu học"}</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {isEn
                ? "Only you can view your test history, essays, and recordings. All submissions stay private to your account."
                : "Chỉ mình bạn xem được lịch sử làm đề, bài Writing và bài nói Speaking trong tài khoản của bạn."}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Link
                href="/daily-exam"
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                <CalendarDays className="h-3.5 w-3.5" />
                {isEn ? "Today's Daily Exam" : "Làm Đề thi mỗi ngày"}
              </Link>
              <button
                type="button"
                onClick={() => setClearModalOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isEn ? "Clear history" : "Xóa lịch sử"}
              </button>
            </div>
          </Card>
        </div>
      </div>

      {/* Free users see compact Premium upgrade banner BELOW their History */}
      {!summary.isPremium && renderPremiumAnalytics()}

      {/* ===================================================================== */}
      {/* ATTEMPT REVIEW MODAL (Answers, Correct Keys & Explanations)           */}
      {/* ===================================================================== */}
      <AttemptReviewModal
        reviewLoading={reviewLoading}
        reviewData={reviewData}
        reviewError={reviewError}
        isEn={isEn}
        fullReviewHref={reviewData ? fullRoomReviewHref(reviewData) : null}
        onClose={closeReview}
      />

      {/* ===================================================================== */}
      {/* CLEAR LEARNING HISTORY CONFIRMATION MODAL                             */}
      {/* ===================================================================== */}
      {clearModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? "Clear Learning History" : "Xóa lịch sử học tập"}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!clearing) {
              setClearModalOpen(false);
              setClearError("");
            }
          }}
        >
          <div ref={clearDialogRef} className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
          <Card className="w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isEn ? "Clear Learning History" : "Xóa lịch sử học tập"}
            </h3>
            {clearError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
              >
                {clearError}
              </div>
            )}
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {isEn
                ? "Select which records to permanently delete from your account. This action cannot be undone. Note: today's Daily Exam submission is kept to preserve leaderboard fairness."
                : "Chọn phạm vi dữ liệu muốn xóa vĩnh viễn khỏi tài khoản của bạn. Thao tác này không thể hoàn tác. Lưu ý: bài Đề thi mỗi ngày hôm nay sẽ được giữ lại để đảm bảo công bằng bảng xếp hạng."}
            </p>
            <label htmlFor="progress-clear-scope" className="sr-only">
              {isEn ? "Scope to delete" : "Phạm vi dữ liệu cần xóa"}
            </label>
            <select
              id="progress-clear-scope"
              value={clearScope}
              disabled={clearing}
              onChange={(e) =>
                setClearScope(
                  e.target.value as "all" | "tests" | "writing" | "speaking" | "daily"
                )
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">
                {isEn
                  ? "All learning history (Tests, past Daily Exams, Writing, Speaking & Streak)"
                  : "Toàn bộ lịch sử học (Đề thi, Đề mỗi ngày cũ, Writing, Speaking & Streak)"}
              </option>
              <option value="tests">
                {isEn ? "Reading & Listening test attempts only" : "Chỉ lịch sử làm đề Reading & Listening"}
              </option>
              <option value="writing">
                {isEn ? "Writing submissions only" : "Chỉ các bài Writing đã chấm"}
              </option>
              <option value="speaking">
                {isEn ? "Speaking submissions only" : "Chỉ các bài Speaking đã chấm"}
              </option>
              <option value="daily">
                {isEn ? "Past Daily Exam attempts only" : "Chỉ lịch sử Đề thi mỗi ngày các ngày trước"}
              </option>
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                ref={clearCancelBtnRef}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setClearModalOpen(false);
                  setClearError("");
                }}
              >
                {isEn ? "Cancel" : "Hủy"}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={clearing}
                onClick={() => void handleClearHistory()}
              >
                {clearing ? "..." : isEn ? "Delete Permanently" : "Xóa vĩnh viễn"}
              </Button>
            </div>
          </Card>
          </div>
        </div>
      )}
    </div>
  );
}
