'use client';

import React from 'react';
import { ChevronLeft, ChevronRight, Mic } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SpeakingPartGroup } from '@/lib/speaking.types';

export interface PartAnnouncementBarProps {
  part: SpeakingPartGroup;
  canGoPrevious: boolean;
  canGoNext: boolean;
  onPreviousQuestion: () => void;
  onNextQuestion: () => void;
}

export function PartAnnouncementBar({
  part,
  canGoPrevious,
  canGoNext,
  onPreviousQuestion,
  onNextQuestion,
}: PartAnnouncementBarProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="print:hidden shrink-0 border-b border-emerald-200/80 bg-emerald-50/75 px-3 py-2 sm:px-5 dark:border-emerald-900/70 dark:bg-emerald-950/40"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Part info & question range */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-950 sm:text-[13px] dark:text-emerald-200">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white">
            <Mic className="h-3.5 w-3.5" />
            {part.title}
          </span>
          <span>—</span>
          <span>{part.announcement}</span>
          {part.topic && (
            <span className="hidden rounded-full border border-emerald-300/80 bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 sm:inline dark:border-emerald-800 dark:bg-slate-900/80 dark:text-emerald-300">
              Topic: {part.topic}
            </span>
          )}
        </div>

        {/* Right: Previous / Next Question */}
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canGoPrevious}
            onClick={onPreviousQuestion}
            className="bg-white dark:bg-slate-900"
          >
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Previous Question</span>
            <span className="sm:hidden">Trước</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canGoNext}
            onClick={onNextQuestion}
            className="bg-white dark:bg-slate-900"
          >
            <span className="hidden sm:inline">Next Question</span>
            <span className="sm:hidden">Tiếp</span>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
