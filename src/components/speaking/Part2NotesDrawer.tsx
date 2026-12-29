'use client';

import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Pause,
  Play,
  RotateCcw,
  StickyNote,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface Part2NotesDrawerProps {
  prepSeconds?: number;
  notes: string;
  onChangeNotes: (value: string) => void;
}

function formatMmSs(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function Part2NotesDrawer({
  prepSeconds = 60,
  notes,
  onChangeNotes,
}: Part2NotesDrawerProps) {
  const [open, setOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(prepSeconds);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const handleResetTimer = () => {
    setRunning(false);
    setSecondsLeft(prepSeconds);
  };

  return (
    <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex items-center gap-2 text-xs font-bold text-amber-900 sm:text-sm dark:text-amber-200 cursor-pointer"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/70 dark:text-amber-300">
            <StickyNote className="h-4 w-4" />
          </span>
          <span>Take notes</span>
          <span className="hidden text-xs font-medium text-amber-700/90 sm:inline dark:text-amber-300/80">
            (Ghi chú nhanh &amp; 1 phút chuẩn bị Part 2)
          </span>
          <ChevronDown
            className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>

        {/* 1-Minute Prep Countdown */}
        <div className="flex items-center gap-1.5">
          <div
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-bold tabular-nums ${
              secondsLeft === 0
                ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/70 dark:text-red-300'
                : 'border-amber-200 bg-white text-amber-900 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200'
            }`}
          >
            <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span>{formatMmSs(secondsLeft)}</span>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              if (!open) setOpen(true);
              if (secondsLeft === 0) setSecondsLeft(prepSeconds);
              setRunning((r) => !r);
            }}
            className="min-h-9 sm:h-8 px-2.5 text-xs"
            title={running ? 'Tạm dừng đếm ngược' : 'Bắt đầu đếm ngược 1 phút chuẩn bị'}
          >
            {running ? (
              <Pause className="h-3 w-3" />
            ) : (
              <Play className="h-3 w-3 fill-current" />
            )}
            <span className="hidden sm:inline">{running ? 'Dừng' : '1 phút'}</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleResetTimer}
            className="min-h-9 min-w-9 sm:h-8 sm:w-8 p-0 text-amber-800 dark:text-amber-300"
            title="Đặt lại 01:00"
            aria-label="Đặt lại đồng hồ chuẩn bị 1 phút"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {open && (
        <div className="border-t border-amber-200/70 p-4 dark:border-amber-900/50">
          <textarea
            value={notes}
            onChange={(e) => onChangeNotes(e.target.value)}
            rows={4}
            placeholder="Gạch nhanh các ý chính (Who / What / When / Why / Feelings / 2–3 từ vựng ăn điểm) trước khi bấm micro..."
            className="w-full resize-y rounded-xl border border-amber-200 bg-white p-3 text-sm leading-6 text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      )}
    </div>
  );
}
