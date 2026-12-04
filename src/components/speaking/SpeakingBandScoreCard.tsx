'use client';

import React, { useState } from 'react';
import {
  BookMarked,
  ChevronDown,
  FileDown,
  Repeat,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type {
  SpeakingCriterionFeedback,
  SpeakingQuestionGradingResult,
} from '@/lib/speaking.types';

export interface SpeakingBandScoreCardProps {
  result: SpeakingQuestionGradingResult;
  onExportDocx: () => void;
}

function getScoreBadgeCls(score: number): string {
  if (score >= 7.5) return 'bg-emerald-600 text-white';
  if (score >= 6.0) return 'bg-sky-600 text-white';
  return 'bg-amber-500 text-white';
}

export function SpeakingBandScoreCard({
  result,
  onExportDocx,
}: SpeakingBandScoreCardProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    pronunciation: true,
    taskResponse: false,
    fluencyCoherence: false,
    lexicalResource: false,
    grammaticalRangeAccuracy: false,
  });

  const criteriaList: {
    key: keyof SpeakingQuestionGradingResult['criteria'];
    title: string;
    data: SpeakingCriterionFeedback;
  }[] = [
    { key: 'pronunciation', title: 'Pronunciation', data: result.criteria.pronunciation },
    { key: 'taskResponse', title: 'Task Response', data: result.criteria.taskResponse },
    {
      key: 'fluencyCoherence',
      title: 'Fluency & Coherence',
      data: result.criteria.fluencyCoherence,
    },
    {
      key: 'lexicalResource',
      title: 'Lexical Resource',
      data: result.criteria.lexicalResource,
    },
    {
      key: 'grammaticalRangeAccuracy',
      title: 'Grammatical Range & Accuracy',
      data: result.criteria.grammaticalRangeAccuracy,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Overall Band Score Card */}
      <Card className="overflow-hidden border-emerald-200/80 dark:border-emerald-900/60">
        <div className="bg-gradient-to-br from-emerald-50/90 via-white to-white p-5 dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
                <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">
                  Band
                </span>
                <span className="text-3xl font-extrabold leading-none">
                  {result.overallBand.toFixed(1)}
                </span>
                <span className="mt-0.5 text-[10px] font-medium opacity-85">
                  +/- 0.5
                </span>
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                    Overall Band Score: {result.overallBand.toFixed(1)}
                  </h3>
                  <Badge variant="default">+/- 0.5</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Question {result.questionNumber} · {result.wordCount} từ ·{' '}
                  {result.speakingTimeSeconds}s nói
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onExportDocx}
              className="shrink-0"
            >
              <FileDown className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Export Result to Word (.docx)
            </Button>
          </div>

          {/* 2 Quick Metrics */}
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <BookMarked className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Vocabulary Complexity
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                {result.summaryMetrics.vocabularyComplexity}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Repeat className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                Vocabulary Repetition
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                {result.summaryMetrics.vocabularyRepetition}
              </p>
            </div>
          </div>
        </div>
      </Card>

      {/* 5 Detailed Criteria Accordion */}
      <div className="space-y-2">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
          Bảng điểm 5 tiêu chí Speaking
        </h4>
        {criteriaList.map((item) => {
          const isOpen = Boolean(expanded[item.key]);
          return (
            <div
              key={item.key}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() =>
                  setExpanded((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                }
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`inline-flex h-8 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold tabular-nums ${getScoreBadgeCls(
                      item.data.score
                    )}`}
                  >
                    {item.data.score.toFixed(1)}
                  </span>
                  <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {item.title}
                  </span>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isOpen && (
                <div className="border-t border-slate-100 px-4 py-3.5 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:text-slate-300">
                  {item.data.comment}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
