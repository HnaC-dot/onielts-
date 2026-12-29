"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  Loader2,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { getVietnamDateString } from "@/lib/utils";
import type { DailyStudyPlanPayload } from "@/lib/study-plan";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

const BAND_CHOICES = [4.0, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0];
const DAILY_MINUTE_CHOICES = [30, 45, 60, 90];

function addDaysYmd(days: number): string {
  return getVietnamDateString(new Date(Date.now() + days * 86_400_000));
}

export interface StudyPlanCardProps {
  initialPlan: DailyStudyPlanPayload;
  isEn: boolean;
  compact?: boolean;
  onTargetBandUpdated?: (nextTargetBand: number) => void;
}

export function StudyPlanCard({
  initialPlan,
  isEn,
  compact = false,
  onTargetBandUpdated,
}: StudyPlanCardProps) {
  const [plan, setPlan] = useState<DailyStudyPlanPayload>(initialPlan);
  const [editing, setEditing] = useState(!initialPlan.onboarded);
  const [showWeekly, setShowWeekly] = useState(false);

  const [currentBand, setCurrentBand] = useState<string>(
    initialPlan.currentBand != null ? String(initialPlan.currentBand) : "5.5"
  );
  const [targetBand, setTargetBand] = useState<number>(initialPlan.targetBand || 6.5);
  const [targetExamDate, setTargetExamDate] = useState<string>(
    initialPlan.targetExamDate ?? ""
  );
  const [dailyMinutes, setDailyMinutes] = useState<number>(
    initialPlan.dailyStudyMinutes || 45
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const parsedCurrent = currentBand === "" ? null : Number(currentBand);
      const res = await fetch("/api/study-plan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          current_band: Number.isFinite(parsedCurrent) ? parsedCurrent : null,
          target_band: Number(targetBand),
          target_exam_date: targetExamDate.trim() || null,
          daily_study_minutes: Number(dailyMinutes),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        plan?: DailyStudyPlanPayload;
        error?: string;
      };
      if (!res.ok || !data.plan) {
        setError(
          data.error ||
            (isEn
              ? "Could not save your study plan. Please try again."
              : "Chưa lưu được lộ trình học. Vui lòng thử lại.")
        );
        return;
      }
      setPlan(data.plan);
      setEditing(false);
      onTargetBandUpdated?.(data.plan.targetBand);
    } catch {
      setError(
        isEn
          ? "Network error while saving study plan."
          : "Lỗi kết nối mạng khi lưu lộ trình học."
      );
    } finally {
      setSaving(false);
    }
  };

  const completionPct =
    plan.todayTasks.length > 0
      ? Math.round((plan.completedTasksCount / plan.todayTasks.length) * 100)
      : 0;

  return (
    <Card className="min-w-0 overflow-hidden border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              {isEn ? "Personal Study Plan" : "Kế hoạch học hôm nay"}
            </span>
            <Badge variant="secondary">
              {isEn ? plan.phaseLabelEn : plan.phaseLabelVi}
            </Badge>
            {plan.daysUntilExam !== null && (
              <Badge variant="amber" className="gap-1 tabular-nums">
                <Calendar className="h-3 w-3" aria-hidden="true" />
                {isEn
                  ? `${plan.daysUntilExam} days to exam`
                  : `Còn ${plan.daysUntilExam} ngày thi`}
              </Badge>
            )}
          </div>
          <h2 className="text-base font-bold text-slate-900 sm:text-lg dark:text-white">
            {editing && !plan.onboarded
              ? isEn
                ? "Set up your 15-second IELTS roadmap"
                : "Thiết lập lộ trình ôn IELTS trong 15 giây"
              : isEn
              ? plan.headlineEn
              : plan.headlineVi}
          </h2>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {!editing && (
            <span className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-emerald-700 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {plan.completedTasksCount}/{plan.todayTasks.length}{" "}
              {isEn ? "done" : "xong"}
            </span>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              setError("");
              setEditing((prev) => !prev);
            }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            {editing
              ? isEn
                ? "Close"
                : "Đóng"
              : isEn
              ? "Adjust goal"
              : "Chỉnh mục tiêu"}
          </Button>
        </div>
      </div>

      {editing ? (
        <form
          onSubmit={handleSavePlan}
          className="border-t border-slate-100 pt-4 space-y-4 dark:border-slate-800"
        >
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isEn
              ? "Tell Onie your current level, target band, and daily study time so we can prioritize the right practice tasks every day."
              : "Cho Onie biết trình độ hiện tại, mục tiêu Band và quỹ thời gian mỗi ngày để tự động sắp xếp nhiệm vụ ưu tiên sát nhất."}
          </p>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>{isEn ? "Current Band (est.)" : "Band hiện tại (ước lượng)"}</span>
              <select
                value={currentBand}
                onChange={(e) => setCurrentBand(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">{isEn ? "Not sure yet" : "Chưa rõ"}</option>
                {BAND_CHOICES.map((b) => (
                  <option key={b} value={b}>
                    Band {b.toFixed(1)}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>{isEn ? "Target IELTS Band" : "Mục tiêu Band"}</span>
              <select
                value={targetBand}
                onChange={(e) => setTargetBand(Number(e.target.value))}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {BAND_CHOICES.map((b) => (
                  <option key={b} value={b}>
                    Band {b.toFixed(1)}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>{isEn ? "Daily study time" : "Thời gian học / ngày"}</span>
              <div className="grid grid-cols-4 gap-1">
                {DAILY_MINUTE_CHOICES.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setDailyMinutes(mins)}
                    className={`h-10 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      dailyMinutes === mins
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    }`}
                  >
                    {mins}p
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <label htmlFor="study-plan-exam-date">
                {isEn ? "Target exam date (optional)" : "Ngày dự kiến thi (tuỳ chọn)"}
              </label>
              <input
                id="study-plan-exam-date"
                type="date"
                value={targetExamDate}
                onChange={(e) => setTargetExamDate(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <div className="flex flex-wrap gap-1 pt-0.5">
                {[
                  { days: 30, vi: "+1 tháng", en: "+1 mo" },
                  { days: 90, vi: "+3 tháng", en: "+3 mo" },
                  { days: 180, vi: "+6 tháng", en: "+6 mo" },
                ].map((preset) => (
                  <button
                    key={preset.days}
                    type="button"
                    onClick={() => setTargetExamDate(addDaysYmd(preset.days))}
                    className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                  >
                    {isEn ? preset.en : preset.vi}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {isEn ? "Save my daily roadmap" : "Tạo lộ trình học của tôi"}
            </Button>
          </div>
        </form>
      ) : (
        <>
          {/* Progress bar */}
          <div className="space-y-1">
            <div className="h-2 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>
          </div>

          {/* Daily tasks */}
          <div
            className={`grid gap-3 ${
              compact ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-3"
            }`}
          >
            {plan.todayTasks.map((task) => (
              <Link
                key={task.id}
                href={task.href}
                className={`group flex flex-col justify-between rounded-2xl border p-3.5 transition ${
                  task.done
                    ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/70 dark:bg-emerald-950/30"
                    : "border-slate-200 bg-white hover:border-emerald-400 hover:shadow-xs dark:border-slate-800 dark:bg-slate-950/70"
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                      {task.done ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Circle className="h-4 w-4 text-slate-300 group-hover:text-emerald-500 dark:text-slate-600" />
                      )}
                      {task.done
                        ? isEn
                          ? "Completed"
                          : "Đã xong"
                        : task.priority === "high"
                        ? isEn
                          ? "Priority"
                          : "Ưu tiên"
                        : isEn
                        ? "Daily habit"
                        : "Rèn luyện"}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                      <Clock className="h-3 w-3" />
                      {task.estimatedMinutes} {isEn ? "min" : "phút"}
                    </span>
                  </div>
                  <p
                    className={`text-sm font-bold leading-snug ${
                      task.done
                        ? "text-emerald-900 line-through decoration-emerald-400/70 dark:text-emerald-200"
                        : "text-slate-900 dark:text-white"
                    }`}
                  >
                    {isEn ? task.titleEn : task.titleVi}
                  </p>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {isEn ? task.subtitleEn : task.subtitleVi}
                  </p>
                </div>

                <div className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-emerald-700 group-hover:translate-x-0.5 transition dark:text-emerald-400">
                  {task.done
                    ? isEn
                      ? "Practice again"
                      : "Làm thêm"
                    : isEn
                    ? "Start now"
                    : "Bắt đầu ngay"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </div>
              </Link>
            ))}
          </div>

          {/* Weekly 7-day Rhythm toggle */}
          {!compact && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowWeekly((v) => !v)}
                className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
              >
                {showWeekly
                  ? isEn
                    ? "Hide 7-day study rhythm ▲"
                    : "Ẩn lịch học 7 ngày gợi ý ▲"
                  : isEn
                  ? "View suggested 7-day study rhythm ▼"
                  : "Xem lịch học 7 ngày gợi ý ▼"}
              </button>

              {showWeekly && (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                  {plan.weeklyRhythm.map((day) => (
                    <div
                      key={day.dayIndex}
                      className={`rounded-xl border p-2.5 text-xs ${
                        day.isToday
                          ? "border-emerald-500 bg-emerald-50/90 dark:border-emerald-600 dark:bg-emerald-950/50"
                          : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-extrabold text-slate-900 dark:text-white">
                          {isEn ? day.labelEn : day.labelVi}
                        </span>
                        <span className="text-[10px] font-semibold text-slate-500">
                          {day.minutes}p
                        </span>
                      </div>
                      <p className="mt-1 leading-snug text-slate-600 dark:text-slate-300">
                        {isEn ? day.focusEn : day.focusVi}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
