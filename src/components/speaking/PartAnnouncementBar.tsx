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
      className="print:hidden shrink-0 border-b border-emerald-200/80 bg-emerald-50/75 px-3 py-1.5 sm:px-5 dark:border-emerald-900/70 dark:bg-emerald-950/40"
    >
      <div className="flex items-center justify-between gap-2">
        {/* Left: Part info & question range */}
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-semibold text-emerald-950 sm:gap-2 sm:text-[13px] dark:text-emerald-200">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white">
            <Mic className="h-3 w-3" />
            {part.title}
          </span>
          <span className="truncate">{part.announcement}</span>
          {part.topic && (
            <span className="inline-flex max-w-full truncate rounded-full border border-emerald-300/80 bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 sm:px-2.5 dark:border-emerald-800 dark:bg-slate-900/80 dark:text-emerald-300">
              Chủ đề: {part.topic}
            </span>
          )}
        </div>

        {/* Right: Previous / Next Question */}
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canGoPrevious}
            onClick={onPreviousQuestion}
            className="h-8 bg-white px-2 sm:px-3 dark:bg-slate-900"
            aria-label="Câu trước"
          >
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Câu trước</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canGoNext}
            onClick={onNextQuestion}
            className="h-8 bg-white px-2 sm:px-3 dark:bg-slate-900"
            aria-label="Câu tiếp"
          >
            <span className="hidden sm:inline">Câu tiếp</span>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
