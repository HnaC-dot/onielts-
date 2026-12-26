'use client';

import React from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SpeakingPartGroup, SpeakingPartNumber } from '@/lib/speaking.types';

export interface SpeakingBottomPaletteProps {
  parts: SpeakingPartGroup[];
  activeQuestionNumber: number;
  activePartNumber: SpeakingPartNumber;
  gradedQuestionNumbers: Set<number>;
  pendingQuestionNumbers?: Set<number>;
  onSelectQuestion: (questionNumber: number) => void;
  onSelectPart: (partNumber: SpeakingPartNumber) => void;
}

export function SpeakingBottomPalette({
  parts,
  activeQuestionNumber,
  activePartNumber,
  gradedQuestionNumbers,
  pendingQuestionNumbers,
  onSelectQuestion,
  onSelectPart,
}: SpeakingBottomPaletteProps) {
  return (
    <footer className="print:hidden sticky bottom-0 z-20 lg:static shrink-0 border-t border-slate-200 bg-white/95 px-3 py-1.5 backdrop-blur-xs sm:px-5 dark:border-slate-800 dark:bg-slate-900/95">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Question numbers grouped by Part 1, Part 2, Part 3 */}
        <div className="flex max-h-24 min-w-0 flex-wrap items-center gap-x-3.5 gap-y-1.5 overflow-y-auto px-1 py-1 sm:max-h-none sm:overflow-visible sm:px-0 sm:py-0">
          {parts.map((part) => {
            const isActivePart = part.partNumber === activePartNumber;
            return (
              <div
                key={part.partNumber}
                className="flex min-w-0 flex-wrap items-center gap-1.5"
              >
                <span
                  className={`text-xs font-bold ${
                    isActivePart
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {part.title}:
                </span>
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  {part.questions.map((q) => {
                    const isSelected = q.questionNumber === activeQuestionNumber;
                    const isGraded = gradedQuestionNumbers.has(q.questionNumber);
                    const hasPending = Boolean(pendingQuestionNumbers?.has(q.questionNumber));
                    return (
                      <button
                        key={q.questionNumber}
                        type="button"
                        onClick={() => onSelectQuestion(q.questionNumber)}
                        aria-current={isSelected ? 'step' : undefined}
                        title={`Part ${part.partNumber} · Question ${q.questionNumber}${
                          isGraded
                            ? ' (Đã chấm)'
                            : hasPending
                            ? ' (Có bản ghi chưa gửi)'
                            : ''
                        }`}
                        className={`relative inline-flex min-h-9 min-w-[36px] sm:min-h-8 sm:min-w-[34px] items-center justify-center gap-0.5 rounded-lg border px-2 text-xs font-bold transition cursor-pointer ${
                          isGraded
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : hasPending
                            ? 'border-amber-500 bg-amber-50 text-amber-900 dark:border-amber-500 dark:bg-amber-950/60 dark:text-amber-200'
                            : isSelected
                            ? 'border-emerald-700 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                        } ${
                          isSelected
                            ? 'ring-2 ring-emerald-500/60 ring-offset-1 dark:ring-offset-slate-900'
                            : ''
                        }`}
                      >
                        <span>{q.questionNumber}</span>
                        {isGraded && <Check className="h-3 w-3 stroke-[3]" />}
                        {!isGraded && hasPending && (
                          <span
                            aria-hidden="true"
                            className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-amber-500 dark:border-slate-900"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
                <span className="hidden text-[11px] text-slate-400 xl:inline">
                  ({part.questions.length} câu)
                </span>
              </div>
            );
          })}
        </div>

        {/* Right: Previous Part / Next Part (only shown when navigating across multiple parts) */}
        {parts.length > 1 && (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={activePartNumber === 1}
              onClick={() =>
                onSelectPart(Math.max(1, activePartNumber - 1) as SpeakingPartNumber)
              }
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Part trước</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={activePartNumber === 3}
              onClick={() =>
                onSelectPart(Math.min(3, activePartNumber + 1) as SpeakingPartNumber)
              }
            >
              <span>Part tiếp</span>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>
    </footer>
  );
}
