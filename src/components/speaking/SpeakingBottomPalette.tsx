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
  onSelectQuestion: (questionNumber: number) => void;
  onSelectPart: (partNumber: SpeakingPartNumber) => void;
}

export function SpeakingBottomPalette({
  parts,
  activeQuestionNumber,
  activePartNumber,
  gradedQuestionNumbers,
  onSelectQuestion,
  onSelectPart,
}: SpeakingBottomPaletteProps) {
  return (
    <footer className="print:hidden shrink-0 border-t border-slate-200 bg-white px-3 py-2.5 sm:px-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Question numbers grouped by Part 1, Part 2, Part 3 */}
        <div className="flex max-h-28 min-w-0 flex-wrap items-center gap-x-4 gap-y-2 overflow-y-auto sm:max-h-none sm:overflow-visible">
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
                    return (
                      <button
                        key={q.questionNumber}
                        type="button"
                        onClick={() => onSelectQuestion(q.questionNumber)}
                        aria-current={isSelected ? 'step' : undefined}
                        title={`Part ${part.partNumber} · Question ${q.questionNumber}${
                          isGraded ? ' (Đã chấm)' : ''
                        }`}
                        className={`relative inline-flex h-8 min-w-[32px] items-center justify-center gap-0.5 rounded-lg border px-2 text-xs font-bold transition cursor-pointer ${
                          isGraded
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : isSelected
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                        } ${
                          isSelected
                            ? 'ring-2 ring-emerald-500/60 ring-offset-1 dark:ring-offset-slate-900'
                            : ''
                        }`}
                      >
                        <span>{q.questionNumber}</span>
                        {isGraded && <Check className="h-3 w-3 stroke-[3]" />}
                      </button>
                    );
                  })}
                </div>
                <span className="hidden text-[11px] text-slate-400 xl:inline">
                  ({part.questions.length}{' '}
                  {part.questions.length === 1 ? 'question' : 'questions'})
                </span>
              </div>
            );
          })}
        </div>

        {/* Right: Previous Part / Next Part */}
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
            <span className="hidden sm:inline">Previous Part</span>
            <span className="sm:hidden">Part trước</span>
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
            <span className="hidden sm:inline">Next Part</span>
            <span className="sm:hidden">Part tiếp</span>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </footer>
  );
}
