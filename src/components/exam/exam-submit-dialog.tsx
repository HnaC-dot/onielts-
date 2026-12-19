"use client";

import React, { type RefObject } from "react";
import { AlertTriangle, Flag, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ExamNavigatorItem } from "./exam-bottom-navigator";

export interface ExamSubmitDialogProps {
  dialogRef: RefObject<HTMLDialogElement | null>;
  isEn: boolean;
  answeredCount: number;
  totalCount: number;
  unansweredItems: ExamNavigatorItem[];
  flaggedItems: ExamNavigatorItem[];
  submitting: boolean;
  draftReady: boolean;
  onJumpToQuestion: (questionId: string, secIdx: number) => void;
  onSubmit: () => void;
}

export function ExamSubmitDialog({
  dialogRef,
  isEn,
  answeredCount,
  totalCount,
  unansweredItems,
  flaggedItems,
  submitting,
  draftReady,
  onJumpToQuestion,
  onSubmit,
}: ExamSubmitDialogProps) {
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="confirm-test-submit-title"
      onCancel={(e) => {
        if (submitting) e.preventDefault();
      }}
      onClick={(e) => {
        if (!submitting && e.target === dialogRef.current) {
          dialogRef.current?.close();
        }
      }}
      className="fixed inset-0 m-auto w-[min(92vw,30rem)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
    >
      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="confirm-test-submit-title" className="text-base font-bold">
              {isEn ? "Submit your answers?" : "Xác nhận nộp bài?"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? "Check unanswered or flagged questions before grading."
                : "Kiểm tra nhanh câu bỏ trống hoặc đã đánh dấu trước khi chấm điểm."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label={isEn ? "Close dialog" : "Đóng hộp thoại"}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary counters */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 dark:border-emerald-900/60 dark:bg-emerald-950/40">
            <p className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
              {isEn ? "Answered" : "Đã làm"}
            </p>
            <p className="mt-0.5 text-base font-extrabold tabular-nums text-emerald-700 dark:text-emerald-200">
              {answeredCount}/{totalCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              {isEn ? "Unanswered" : "Bỏ trống"}
            </p>
            <p
              className={`mt-0.5 text-base font-extrabold tabular-nums ${
                unansweredItems.length > 0
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-slate-700 dark:text-slate-200"
              }`}
            >
              {unansweredItems.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              {isEn ? "Flagged" : "Xem lại"}
            </p>
            <p className="mt-0.5 text-base font-extrabold tabular-nums text-slate-700 dark:text-slate-200">
              {flaggedItems.length}
            </p>
          </div>
        </div>

        {/* Jumpable unanswered questions list */}
        {unansweredItems.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
            <p className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {isEn
                ? `You still have ${unansweredItems.length} unanswered question(s):`
                : `Bạn còn ${unansweredItems.length} câu chưa điền (bấm số để quay lại):`}
            </p>
            <div className="mt-2 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
              {unansweredItems.map(({ q, secIdx }) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    dialogRef.current?.close();
                    onJumpToQuestion(q.id, secIdx);
                  }}
                  className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border border-amber-300 bg-white px-1.5 text-[11px] font-bold tabular-nums text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 cursor-pointer"
                >
                  {q.number}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Jumpable flagged questions list */}
        {flaggedItems.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/50">
            <p className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
              <Flag className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              {isEn
                ? `Flagged for review (${flaggedItems.length}):`
                : `Câu đã đánh dấu xem lại (${flaggedItems.length}):`}
            </p>
            <div className="mt-2 flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
              {flaggedItems.map(({ q, secIdx }) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    dialogRef.current?.close();
                    onJumpToQuestion(q.id, secIdx);
                  }}
                  className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border border-slate-300 bg-white px-1.5 text-[11px] font-bold tabular-nums text-slate-800 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                >
                  {q.number}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => dialogRef.current?.close()}
          >
            {isEn ? "Keep working" : "Làm tiếp"}
          </Button>
          <Button
            type="button"
            disabled={submitting || !draftReady}
            onClick={onSubmit}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {isEn ? "Grading..." : "Đang chấm bài..."}
              </>
            ) : isEn ? (
              "Submit & Grade"
            ) : (
              "Nộp bài & Chấm điểm"
            )}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
