'use client';

import React from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  RotateCcw,
  Send,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface BottomNavBarProps {
  activePart: 1 | 2;
  practicePart?: 1 | 2 | null;
  fullTestHref?: string;
  part1WordCount: number;
  part2WordCount: number;
  part1MinWords: number;
  part2MinWords: number;
  part1Band?: number | null;
  part2Band?: number | null;
  isSubmitted: boolean;
  isSubmitting: boolean;
  onSelectPart: (part: 1 | 2) => void;
  onSubmitClick: () => void;
  onEditResubmitClick?: () => void;
  onResetClick: () => void;
}

export function BottomNavBar({
  activePart,
  practicePart = null,
  fullTestHref,
  part1WordCount,
  part2WordCount,
  part1MinWords,
  part2MinWords,
  part1Band = null,
  part2Band = null,
  isSubmitted,
  isSubmitting,
  onSelectPart,
  onSubmitClick,
  onEditResubmitClick,
  onResetClick,
}: BottomNavBarProps) {
  const allParts: {
    num: 1 | 2;
    wordCount: number;
    minWords: number;
    band: number | null;
  }[] = [
    { num: 1, wordCount: part1WordCount, minWords: part1MinWords, band: part1Band },
    { num: 2, wordCount: part2WordCount, minWords: part2MinWords, band: part2Band },
  ];
  const parts =
    practicePart && fullTestHref
      ? allParts.filter((p) => p.num === practicePart)
      : allParts;

  return (
    <footer className="print:hidden shrink-0 border-t border-slate-200 bg-white px-3 py-2.5 sm:px-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Part 1 & Part 2 quick switch buttons with word counts */}
        <div className="flex items-center gap-2" role="tablist" aria-label="Chuyển đổi Part">
          {parts.map((part) => {
            const isActive = activePart === part.num;
            const reachedMin = part.wordCount >= part.minWords;
            return (
              <button
                key={part.num}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectPart(part.num)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                  isActive
                    ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-300 hover:bg-white dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <span>Task {part.num}</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : reachedMin
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                  }`}
                >
                  {isSubmitted ? (
                    part.wordCount > 0 && part.band !== null && part.band > 0 ? (
                      <>Band {part.band.toFixed(1)}</>
                    ) : (
                      <>Chưa làm</>
                    )
                  ) : (
                    <>
                      {reachedMin && <CheckCircle2 className="h-3 w-3" />}
                      {part.wordCount} từ
                    </>
                  )}
                </span>
              </button>
            );
          })}
          {practicePart && fullTestHref && (
            <Link
              href={fullTestHref}
              className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-emerald-300 hover:bg-white hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:text-emerald-300"
            >
              Chuyển sang đủ 2 Task
            </Link>
          )}
        </div>

        {/* Right: Submit or Edit/Retry */}
        <div className="flex flex-wrap items-center gap-2">
          {!isSubmitted ? (
            <Button
              type="button"
              id="writing-submit-btn"
              disabled={isSubmitting}
              onClick={onSubmitClick}
              className="px-5 shadow-sm"
            >
              <Send className="h-4 w-4" />
              Nộp bài
            </Button>
          ) : (
            <>
              {onEditResubmitClick && (
                <Button
                  type="button"
                  size="sm"
                  onClick={onEditResubmitClick}
                >
                  Sửa bài &amp; Nộp lại
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onResetClick}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Làm lại từ đầu
              </Button>
            </>
          )}
        </div>
      </div>
    </footer>
  );
}
