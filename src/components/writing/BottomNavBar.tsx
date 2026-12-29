'use client';

import React from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  RotateCcw,
  Send,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { examRoomStyles } from '@/components/exam/exam-chrome';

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
    <footer className={`${examRoomStyles.bottomBar} print:hidden shrink-0 pt-2 sm:py-2`}>
      <div className={`flex items-center justify-between gap-1.5 sm:gap-2.5 ${isSubmitted ? 'flex-wrap' : 'flex-nowrap'}`}>
        {/* Left: Part 1 & Part 2 quick switch tabs (fullTestHref Link kept outside role="tablist" for valid ARIA) */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2" role="tablist" aria-label="Chuyển đổi Part">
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
                  className={`inline-flex min-h-11 sm:min-h-9 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold whitespace-nowrap transition cursor-pointer sm:gap-2 sm:px-3 ${
                    isActive
                      ? 'border-amber-600 bg-amber-50 text-amber-950 ring-1 ring-amber-500/30 dark:border-amber-500 dark:bg-amber-950/60 dark:text-amber-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:bg-amber-50/30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>Task {part.num}</span>
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                      isSubmitted
                        ? isActive
                          ? 'bg-amber-600 text-white'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        : reachedMin
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : isActive
                        ? 'bg-amber-200/70 text-amber-950 dark:bg-amber-900/70 dark:text-amber-200'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {isSubmitted ? (
                      part.wordCount > 0 && part.band !== null && part.band > 0 ? (
                        <>
                          <span className="hidden sm:inline">Band </span>
                          {part.band.toFixed(1)}
                        </>
                      ) : (
                        <>Chưa làm</>
                      )
                    ) : (
                      <>
                        {reachedMin && <CheckCircle2 className="h-3 w-3" />}
                        {part.wordCount}
                        <span className="max-[400px]:hidden"> từ</span>
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {practicePart && fullTestHref && (
            <Link
              href={fullTestHref}
              className="hidden sm:inline-flex min-h-9 items-center rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-amber-300 hover:text-amber-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-amber-300"
            >
              Chuyển sang đủ 2 Task
            </Link>
          )}
        </div>

        {/* Right: Submit or Edit/Retry */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {!isSubmitted ? (
            <Button
              type="button"
              id="writing-submit-btn"
              disabled={isSubmitting}
              onClick={onSubmitClick}
              className="min-h-11 sm:min-h-9 px-3.5 text-xs font-bold sm:px-5 sm:text-sm"
            >
              <Send className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              Nộp bài
            </Button>
          ) : (
            <>
              {onEditResubmitClick && (
                <Button
                  type="button"
                  size="sm"
                  onClick={onEditResubmitClick}
                  className="px-2.5 text-xs sm:px-3"
                >
                  <span className="sm:hidden">Sửa &amp; Nộp lại</span>
                  <span className="hidden sm:inline">Sửa bài &amp; Nộp lại</span>
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onResetClick}
                className="px-2.5 text-xs sm:px-3"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Làm lại từ đầu</span>
                <span className="sm:hidden">Làm lại</span>
              </Button>
            </>
          )}
        </div>
      </div>
    </footer>
  );
}
