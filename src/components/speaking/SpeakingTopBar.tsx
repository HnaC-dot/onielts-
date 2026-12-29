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
  ExamSkillBadge,
  ExamThemeToggle,
  ExamToolsPopover,
  examRoomStyles,
} from '@/components/exam/exam-chrome';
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
      className={`${examRoomStyles.topBar} print:hidden shrink-0 py-1.5 ${
        needsFullscreenTopLeftInset ? '!pl-14' : ''
      }`}
    >
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2.5 gap-y-1.5">
        {/* Left: Back button + Skill badge + Title & graded counter */}
        <div className="flex min-w-0 max-sm:basis-full sm:flex-1 items-center gap-2 overflow-hidden">
          <Link
            href={backHref}
            aria-disabled={isFocusLocked}
            tabIndex={isFocusLocked ? -1 : undefined}
            onClick={(e) => {
              if (isFocusLocked) e.preventDefault();
            }}
            className={`inline-flex h-10 w-10 sm:h-8 sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white sm:px-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 ${
              isFocusLocked ? 'pointer-events-none opacity-45' : ''
            }`}
            title={isFocusLocked ? 'Đang khóa tập trung' : 'Quay lại danh sách đề'}
            aria-label="Quay lại danh sách đề"
          >
            <ArrowLeft className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden xl:inline">Kho đề</span>
          </Link>

          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
            <ExamSkillBadge skill="speaking" />
            <h1
              title={title}
              className="min-w-0 flex-1 truncate text-xs font-bold text-slate-900 sm:text-sm dark:text-white"
            >
              {title}
            </h1>
            <Badge variant="secondary" className="shrink-0 whitespace-nowrap gap-1 tabular-nums">
              <span>{gradedCount}/{totalQuestions}</span>
              <span className="hidden lg:inline">câu đã chấm</span>
            </Badge>
            <span className="hidden truncate text-[11px] font-medium text-slate-500 2xl:inline dark:text-slate-400">
              {source}
            </span>
          </div>
        </div>

        {/* Center: Countdown / Count-up Timer + Pause/Resume + Average Overall Band */}
        <div className="flex shrink-0 items-center gap-1.5">
          <div
            className={`inline-flex items-center gap-0.5 rounded-lg border p-0.5 transition ${
              isWarning
                ? 'border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/50'
                : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80'
            }`}
          >
            <button
              type="button"
              data-exam-clock="true"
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
              className={`inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-md px-2 py-0.5 text-xs sm:text-sm font-bold tabular-nums transition hover:bg-white/80 dark:hover:bg-slate-700/70 cursor-pointer ${
                isWarning
                  ? 'text-red-700 dark:text-red-300'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              <Clock
                className={`h-3.5 w-3.5 shrink-0 ${
                  isWarning
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              />
              <span className="hidden text-[10px] font-semibold uppercase tracking-wide text-slate-500 lg:inline dark:text-slate-400">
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
              className="inline-flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-md text-slate-600 transition hover:bg-white hover:text-rose-700 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-900 dark:border-rose-800 dark:bg-rose-950/70 dark:text-rose-200"
              aria-label={`Overall Band ${averageBand.toFixed(1)}`}
            >
              <Award className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
              <span className="hidden lg:inline">Band</span>
              <span className="rounded bg-rose-600 px-1.5 py-0.5 text-xs font-extrabold tabular-nums text-white">
                {averageBand.toFixed(1)}
              </span>
            </div>
          )}
        </div>

        {/* Right: Theme + Focus Mode + Focus Lock + Export PDF */}
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="hidden sm:inline-flex">
            <ExamThemeToggle />
          </span>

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
            <span className="hidden lg:inline">
              {focusMode ? 'Thoát tập trung' : 'Tập trung'}
            </span>
          </Button>

          {onLockFocus && onUnlockFocus && (
            <div className={isFocusLocked ? 'inline-flex' : 'hidden sm:inline-flex'}>
              <FocusLockButton
                isLocked={isFocusLocked}
                onLock={onLockFocus}
                onUnlock={onUnlockFocus}
                hintSignal={lockHintSignal}
              />
            </div>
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
            className="hidden md:inline-flex"
            title="In hoặc xuất toàn bộ đề và câu trả lời ra PDF"
            aria-label="Xuất PDF"
          >
            <Printer className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Xuất PDF</span>
          </Button>

          <ExamToolsPopover label="Công cụ phòng thi Speaking" buttonClassName="sm:hidden">
            {(close) => (
              <>
                <ExamThemeToggle showLabel />
                {onLockFocus && onUnlockFocus && (
                  <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Khóa tập trung
                    </span>
                    <FocusLockButton
                      isLocked={isFocusLocked}
                      onLock={onLockFocus}
                      onUnlock={onUnlockFocus}
                      hintSignal={lockHintSignal}
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    close();
                    onExportPdf();
                  }}
                  className="flex min-h-10 w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                >
                  <Printer className="h-4 w-4" />
                  In / Xuất PDF
                </button>
              </>
            )}
          </ExamToolsPopover>
        </div>
      </div>
    </header>
  );
}
