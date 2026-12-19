'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Award,
  Clock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Printer,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  FocusLockButton,
  FocusReenterFullscreenButton,
} from '@/components/exam/focus-lock';
import {
  formatExamClockDisplay,
  type ExamClockMode,
} from '@/lib/exam-clock';
import type { SpeakingSource } from '@/lib/speaking.types';

export interface SpeakingTopBarProps {
  title: string;
  source: SpeakingSource;
  elapsedSeconds: number;
  /** Standard IELTS Speaking duration in minutes (defaults to 14 min). */
  durationMinutes?: number;
  isPaused: boolean;
  averageBand: number | null;
  gradedCount: number;
  totalQuestions: number;
  focusMode: boolean;
  isFocusLocked?: boolean;
  lockHintSignal?: number;
  showReenterFullscreen?: boolean;
  needsFullscreenTopLeftInset?: boolean;
  backHref?: string;
  onTogglePause: () => void;
  onToggleFocusMode: () => void;
  onLockFocus?: () => void;
  onUnlockFocus?: () => void;
  onReenterFullscreen?: () => void;
  onExportPdf: () => void;
}

export function SpeakingTopBar({
  title,
  source,
  elapsedSeconds,
  durationMinutes = 14,
  isPaused,
  averageBand,
  gradedCount,
  totalQuestions,
  focusMode,
  isFocusLocked = false,
  lockHintSignal = 0,
  showReenterFullscreen = false,
  needsFullscreenTopLeftInset = false,
  backHref = '/tests',
  onTogglePause,
  onToggleFocusMode,
  onLockFocus,
  onUnlockFocus,
  onReenterFullscreen,
  onExportPdf,
}: SpeakingTopBarProps) {
  const [clockMode, setClockMode] = useState<ExamClockMode>('countdown');
  const limitSeconds = durationMinutes * 60;
  const clockDisplay = formatExamClockDisplay(elapsedSeconds, limitSeconds, clockMode, 120);
  const isWarning = clockDisplay.isOverTime || clockDisplay.isLowTime;
  return (
    <header
      className={`print:hidden shrink-0 border-b border-slate-200 bg-white/95 py-2.5 pr-3 backdrop-blur-md sm:pr-5 dark:border-slate-800 dark:bg-slate-900/95 ${
        needsFullscreenTopLeftInset ? 'pl-14' : 'pl-3 sm:pl-5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Back button + Test title (full row on narrow mobile/tablet portrait so title & badges never squash) */}
        <div className="flex min-w-0 max-sm:basis-full max-lg:basis-full lg:flex-1 items-center gap-2.5">
          <Link
            href={backHref}
            aria-disabled={isFocusLocked}
            tabIndex={isFocusLocked ? -1 : undefined}
            onClick={(e) => {
              if (isFocusLocked) e.preventDefault();
            }}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 ${
              isFocusLocked ? 'pointer-events-none opacity-45' : ''
            }`}
            title={isFocusLocked ? 'Đang khóa tập trung' : 'Quay lại danh sách đề'}
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Danh sách đề</span>
          </Link>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge className="hidden shrink-0 whitespace-nowrap sm:inline-flex">SPEAKING</Badge>
              <Badge variant="secondary" className="shrink-0 whitespace-nowrap gap-1">
                <span>
                  {gradedCount}/{totalQuestions}
                </span>
                <span className="hidden sm:inline">câu đã chấm</span>
              </Badge>
              <span className="hidden truncate text-[11px] font-medium text-slate-500 sm:inline dark:text-slate-400">
                {source}
              </span>
            </div>
            <h1
              title={title}
              className="truncate text-sm font-bold text-slate-900 sm:text-[15px] dark:text-white"
            >
              {title}
            </h1>
          </div>
        </div>

        {/* Center: Countdown / Count-up Timer + Pause/Resume + Average Overall Band */}
        <div className="flex items-center gap-2">
          <div
            className={`inline-flex items-center gap-1 rounded-xl border p-0.5 transition ${
              isWarning
                ? 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/50'
                : 'border-slate-200 bg-slate-100/90 dark:border-slate-700 dark:bg-slate-800'
            }`}
          >
            <button
              type="button"
              onClick={() =>
                setClockMode((prev) => (prev === 'countdown' ? 'countup' : 'countdown'))
              }
              aria-label={
                clockMode === 'countdown'
                  ? 'Đang đếm ngược — bấm để chuyển sang đếm tăng'
                  : 'Đang đếm tăng — bấm để chuyển sang đếm ngược'
              }
              title={
                clockMode === 'countdown'
                  ? `Thời gian còn lại (${durationMinutes} phút chuẩn phòng thi) · Bấm để chuyển sang đếm tăng`
                  : `Tổng thời gian làm bài · Bấm để chuyển sang đếm ngược ${durationMinutes} phút`
              }
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-bold tabular-nums transition hover:bg-white/70 dark:hover:bg-slate-700/70 cursor-pointer ${
                isWarning
                  ? 'text-amber-800 dark:text-amber-300'
                  : 'text-slate-800 dark:text-slate-100'
              }`}
            >
              <Clock
                className={`h-4 w-4 ${
                  isWarning
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              />
              <span className="hidden text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:inline dark:text-slate-400">
                {clockMode === 'countdown'
                  ? clockDisplay.isOverTime
                    ? 'Quá giờ'
                    : 'Còn'
                  : 'Đã nói'}
              </span>
              <span>{clockDisplay.formatted}</span>
            </button>

            <button
              type="button"
              onClick={onTogglePause}
              aria-label={isPaused ? 'Tiếp tục đồng hồ' : 'Tạm dừng đồng hồ'}
              title={isPaused ? 'Tiếp tục' : 'Tạm dừng'}
              className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white hover:text-emerald-700 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
            >
              {isPaused ? (
                <Play className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Pause className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {averageBand !== null && (
            <div
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 shadow-xs dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
              aria-label={`Overall Band ${averageBand.toFixed(1)}`}
            >
              <Award className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden sm:inline">Band tổng thể</span>
              <span className="rounded-md bg-emerald-600 px-1.5 py-0.5 text-xs font-extrabold text-white">
                {averageBand.toFixed(1)}
              </span>
            </div>
          )}
        </div>

        {/* Right: Focus Mode + Focus Lock + Export PDF */}
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={focusMode ? 'default' : 'outline'}
            aria-pressed={focusMode}
            aria-disabled={isFocusLocked}
            onClick={onToggleFocusMode}
            className={`max-sm:h-10 max-sm:w-10 max-sm:p-0 ${isFocusLocked ? 'opacity-65' : ''}`}
            title={
              isFocusLocked
                ? 'Đang khóa tập trung — Nhấn giữ nút ổ khóa 1,5 giây để mở'
                : 'Chế độ Tập trung (Ctrl/Cmd + Shift + F)'
            }
          >
            {focusMode ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden md:inline">
              {focusMode ? 'Thoát tập trung' : 'Tập trung'}
            </span>
          </Button>

          {onLockFocus && onUnlockFocus && (
            <FocusLockButton
              isLocked={isFocusLocked}
              onLock={onLockFocus}
              onUnlock={onUnlockFocus}
              hintSignal={lockHintSignal}
            />
          )}

          {onReenterFullscreen && (
            <FocusReenterFullscreenButton
              visible={showReenterFullscreen}
              onReenter={onReenterFullscreen}
            />
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onExportPdf}
            className="hidden sm:inline-flex"
            title="In hoặc xuất toàn bộ đề và câu trả lời ra PDF"
          >
            <Printer className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Xuất PDF</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
