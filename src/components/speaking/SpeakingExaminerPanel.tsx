"use client";

import React, { useEffect, useRef, useState } from "react";
import { useDialogA11y } from "@/components/ui/accessible-dialog";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Mic,
  Play,
  Printer,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { formatClockSeconds } from "@/lib/exam-clock";
import {
  PART2_PREP_SECONDS,
  PART2_SPEAK_SECONDS,
  SPEAKING_CRITERION_LABELS,
  type OfficialSpeakingCriterionKey,
  type SpeakingExaminerReport,
} from "@/lib/speaking-examiner";
import type { SpeakingPartNumber } from "@/lib/speaking.types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface SpeakingExaminerBannerProps {
  activePartNumber: SpeakingPartNumber;
  listeningQuestion: boolean;
  currentQuestionGraded: boolean;
  canGoNext: boolean;
  report: SpeakingExaminerReport;
  onReplayQuestion: () => void;
  onNextQuestion: () => void;
  onOpenReport: () => void;
  onExitExaminerMode: () => void;
}

export function SpeakingExaminerBanner({
  activePartNumber,
  listeningQuestion,
  currentQuestionGraded,
  canGoNext,
  report,
  onReplayQuestion,
  onNextQuestion,
  onOpenReport,
  onExitExaminerMode,
}: SpeakingExaminerBannerProps) {
  const [part2Stage, setPart2Stage] = useState<"idle" | "prep" | "speak" | "done">("idle");
  const [part2Remaining, setPart2Remaining] = useState(PART2_PREP_SECONDS);

  useEffect(() => {
    if (activePartNumber !== 2) return;
    if (part2Stage !== "prep" && part2Stage !== "speak") return;

    const timer = window.setInterval(() => {
      setPart2Remaining((prev) => {
        if (prev <= 1) {
          if (part2Stage === "prep") {
            setPart2Stage("speak");
            return PART2_SPEAK_SECONDS;
          }
          setPart2Stage("done");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [activePartNumber, part2Stage]);

  return (
    <div className="print:hidden shrink-0 border-b border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-white px-3 py-2 sm:px-5 dark:border-emerald-900/70 dark:from-emerald-950/50 dark:via-slate-900 dark:to-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
            <Mic className="h-3 w-3" />
            Phòng thi Giám khảo Onie
          </span>

          {/* 3-Part Stepper */}
          <div className="hidden items-center gap-1 text-[11px] font-semibold md:flex">
            {report.partBreakdown.map((p, idx) => {
              const isActive = p.partNumber === activePartNumber;
              const isDone = p.totalCount > 0 && p.gradedCount >= p.totalCount;
              return (
                <React.Fragment key={p.partNumber}>
                  {idx > 0 && <span className="text-slate-300 dark:text-slate-600">→</span>}
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                      isDone
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : isActive
                        ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {isDone && <CheckCircle2 className="h-3 w-3" />}
                    Part {p.partNumber} ({p.gradedCount}/{p.totalCount})
                  </span>
                </React.Fragment>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onReplayQuestion}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
          >
            <Volume2 className={`h-3.5 w-3.5 ${listeningQuestion ? "animate-pulse" : ""}`} />
            {listeningQuestion ? "Onie đang hỏi..." : "Nghe Giám khảo hỏi"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Part 2 Built-in 1-min prep + 2-min speak countdown */}
          {activePartNumber === 2 && (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/90 px-2.5 py-1 text-xs font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
              <Clock className="h-3.5 w-3.5 text-amber-600" />
              {part2Stage === "idle" ? (
                <button
                  type="button"
                  onClick={() => {
                    setPart2Remaining(PART2_PREP_SECONDS);
                    setPart2Stage("prep");
                  }}
                  className="inline-flex items-center gap-1 underline hover:text-amber-700 cursor-pointer"
                >
                  <Play className="h-3 w-3 fill-current" />
                  Bấm giờ Part 2 (1p chuẩn bị → 2p nói)
                </button>
              ) : part2Stage === "prep" ? (
                <>
                  <span>Chuẩn bị: {formatClockSeconds(part2Remaining)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPart2Remaining(PART2_SPEAK_SECONDS);
                      setPart2Stage("speak");
                    }}
                    className="rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold text-white cursor-pointer"
                  >
                    Nói ngay
                  </button>
                </>
              ) : part2Stage === "speak" ? (
                <>
                  <span className={part2Remaining <= 20 ? "text-red-600 dark:text-red-400" : ""}>
                    Thời gian nói: {formatClockSeconds(part2Remaining)}
                  </span>
                  <button
                    type="button"
                    aria-label="Đặt lại đồng hồ Part 2"
                    onClick={() => {
                      setPart2Stage("idle");
                      setPart2Remaining(PART2_PREP_SECONDS);
                    }}
                    className="text-amber-700 hover:text-amber-900 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </>
              ) : (
                <>
                  <span>Hết 2 phút Part 2</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPart2Stage("idle");
                      setPart2Remaining(PART2_PREP_SECONDS);
                    }}
                    className="underline cursor-pointer"
                  >
                    Đặt lại
                  </button>
                </>
              )}
            </div>
          )}

          {currentQuestionGraded && canGoNext && (
            <Button type="button" size="sm" onClick={onNextQuestion}>
              Câu tiếp theo
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          )}

          {report.gradedCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant={report.partsCovered >= 2 ? "default" : "outline"}
              onClick={onOpenReport}
            >
              <Award className="h-3.5 w-3.5" />
              Tổng kết 3 Parts
              {report.overallBand !== null && ` (${report.overallBand.toFixed(1)})`}
            </Button>
          )}

          <button
            type="button"
            onClick={onExitExaminerMode}
            aria-label="Thoát chế độ Giám khảo"
            title="Thoát chế độ Giám khảo"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function SpeakingExaminerReportModal({
  open,
  testTitle,
  report,
  onClose,
  onExportPdf,
}: {
  open: boolean;
  testTitle: string;
  report: SpeakingExaminerReport;
  onClose: () => void;
  onExportPdf: () => void;
}) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  useDialogA11y({ open, containerRef: modalRef, initialFocusRef: closeBtnRef, onClose });

  if (!open) return null;

  const criteriaOrder: OfficialSpeakingCriterionKey[] = [
    "fluencyCoherence",
    "lexicalResource",
    "grammaticalRangeAccuracy",
    "pronunciation",
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="examiner-report-title"
      onClick={onClose}
      className="print:hidden fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-5 focus:outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <Badge className="mb-1.5 gap-1">
              <Sparkles className="h-3 w-3" />
              Báo cáo Giám khảo Onie · Full 3 Parts
            </Badge>
            <h2
              id="examiner-report-title"
              className="text-lg font-bold text-slate-900 dark:text-white"
            >
              {testTitle}
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Đóng báo cáo"
            className="inline-flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Hero Band + Speaking Metrics */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-emerald-900 p-4 text-white">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-200">
              Band tổng hợp 3 Parts
            </p>
            <p className="mt-1 text-4xl font-extrabold tabular-nums">
              {report.overallBand !== null ? report.overallBand.toFixed(1) : "—"}
            </p>
            <p className="mt-1 text-[11px] text-emerald-200">
              {report.gradedCount}/{report.totalQuestions} câu đã chấm
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Tổng thời lượng nói
            </p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {formatClockSeconds(report.totalSpeakingSeconds)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {report.totalWords} từ{report.averageWpm > 0 ? ` · ~${report.averageWpm} từ/phút` : ""}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Độ phủ đề thi
            </p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {report.partsCovered} / {report.partBreakdown.length} Parts
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Cân bằng trọng số Part 1–2–3
            </p>
          </div>
        </div>

        {/* 4 Official Criteria Breakdown */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            4 Tiêu chí IELTS Speaking xuyên suốt cả bài
          </h3>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {criteriaOrder.map((key) => {
              const score = report.criteriaAverages[key];
              const pct = score !== null ? Math.min(100, Math.round((score / 9) * 100)) : 0;
              const isWeakest = report.weakestCriterion === key;
              return (
                <div
                  key={key}
                  className="rounded-xl border border-slate-200 p-3 space-y-1.5 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {SPEAKING_CRITERION_LABELS[key].vi}
                    </span>
                    <span
                      className={`font-extrabold tabular-nums ${
                        isWeakest
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-emerald-700 dark:text-emerald-400"
                      }`}
                    >
                      {score !== null ? score.toFixed(1) : "—"}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        isWeakest ? "bg-amber-500" : "bg-emerald-600"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Part-by-Part Comparison */}
        <div className="grid gap-2 sm:grid-cols-3">
          {report.partBreakdown.map((p) => (
            <div
              key={p.partNumber}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                <span>Part {p.partNumber}</span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  {p.band !== null ? `Band ${p.band.toFixed(1)}` : "Chưa chấm"}
                </span>
              </div>
              <p className="mt-1 text-slate-500">
                {p.gradedCount}/{p.totalCount} câu · {formatClockSeconds(p.speakingSeconds)}
              </p>
            </div>
          ))}
        </div>

        {/* Cross-part recurring pronunciation weaknesses */}
        {report.recurringMispronouncedWords.length > 0 && (
          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-4 space-y-2 dark:border-amber-900/60 dark:bg-amber-950/30">
            <p className="text-xs font-bold text-amber-900 dark:text-amber-300">
              Từ phát âm chưa chuẩn lặp lại xuyên suốt bài nói
            </p>
            <div className="flex flex-wrap gap-1.5">
              {report.recurringMispronouncedWords.map((item) => (
                <span
                  key={item.word}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 dark:border-amber-800 dark:bg-slate-900 dark:text-slate-100"
                >
                  <span>{item.word}</span>
                  {item.ipa && (
                    <span className="font-mono text-[11px] text-slate-500">
                      {item.ipa}
                    </span>
                  )}
                  <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
                    {item.minAccuracy}%
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Examiner Takeaway */}
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs leading-relaxed text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">
          <p className="font-bold">Nhận xét tổng thể từ Giám khảo Onie:</p>
          <p className="mt-1">{report.coachingNoteVi}</p>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onExportPdf}>
            <Printer className="h-4 w-4" />
            In / Xuất PDF
          </Button>
          <Button type="button" onClick={onClose}>
            Đóng báo cáo
          </Button>
        </div>
      </div>
    </div>
  );
}
