'use client';

import React, { useMemo, useState } from 'react';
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
  const [activeCriterionKey, setActiveCriterionKey] = useState<
    keyof SpeakingQuestionGradingResult['criteria'] | null
  >(null);

  const criteriaList: {
    key: keyof SpeakingQuestionGradingResult['criteria'];
    title: string;
    shortCode: string;
    data: SpeakingCriterionFeedback;
  }[] = useMemo(
    () => [
      {
        key: 'pronunciation',
        title: 'Pronunciation',
        shortCode: 'PR',
        data: result.criteria.pronunciation,
      },
      {
        key: 'taskResponse',
        title: 'Task Response',
        shortCode: 'TR',
        data: result.criteria.taskResponse,
      },
      {
        key: 'fluencyCoherence',
        title: 'Fluency & Coherence',
        shortCode: 'FC',
        data: result.criteria.fluencyCoherence,
      },
      {
        key: 'lexicalResource',
        title: 'Lexical Resource',
        shortCode: 'LR',
        data: result.criteria.lexicalResource,
      },
      {
        key: 'grammaticalRangeAccuracy',
        title: 'Grammatical Range & Accuracy',
        shortCode: 'GRA',
        data: result.criteria.grammaticalRangeAccuracy,
      },
    ],
    [result.criteria]
  );

  const activeCriterion = useMemo(
    () => criteriaList.find((c) => c.key === activeCriterionKey) ?? null,
    [criteriaList, activeCriterionKey]
  );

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
                    Band Speaking tổng thể: {result.overallBand.toFixed(1)}
                  </h3>
                  <Badge variant="default">Onie AI · 5 tiêu chí</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Câu {result.questionNumber} · {result.wordCount} từ ·{' '}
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
              Xuất kết quả (.docx)
            </Button>
          </div>

          {/* 2 Quick Metrics */}
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <BookMarked className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Độ đa dạng từ vựng
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                {result.summaryMetrics.vocabularyComplexity}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Repeat className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                Mức độ lặp từ
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                {result.summaryMetrics.vocabularyRepetition}
              </p>
            </div>
          </div>
        </div>
      </Card>

      {/* Compact 5-Criteria Grid */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
            Bảng điểm 5 tiêu chí Speaking
          </h4>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Bấm ô để xem chi tiết
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {criteriaList.map((item, idx) => {
            const isOpen = activeCriterionKey === item.key;
            const spanFullOnSm =
              idx === criteriaList.length - 1 && criteriaList.length % 2 === 1;
            return (
              <button
                key={item.key}
                type="button"
                aria-expanded={isOpen}
                onClick={() =>
                  setActiveCriterionKey((prev) => (prev === item.key ? null : item.key))
                }
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                  spanFullOnSm ? 'sm:col-span-2' : ''
                } ${
                  isOpen
                    ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/30 dark:border-emerald-600 dark:bg-emerald-950/40'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`inline-flex h-7 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold tabular-nums ${getScoreBadgeCls(
                      item.data.score
                    )}`}
                  >
                    {item.data.score.toFixed(1)}
                  </span>
                  <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                    {item.title}{' '}
                    <span className="font-medium text-slate-400 dark:text-slate-500">
                      ({item.shortCode})
                    </span>
                  </span>
                </div>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
                    isOpen ? 'rotate-180 text-emerald-600' : ''
                  }`}
                />
              </button>
            );
          })}
        </div>

        {activeCriterion && (
          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-slate-900 dark:text-white">
                {activeCriterion.title} ({activeCriterion.data.score.toFixed(1)})
              </p>
              <button
                type="button"
                onClick={() => setActiveCriterionKey(null)}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer"
              >
                Thu gọn
              </button>
            </div>
            <p className="leading-relaxed text-slate-700 dark:text-slate-300">
              {activeCriterion.data.comment}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
