'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, FileDown } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ExplanationMarkdown } from '@/components/exam/explanation-markdown';
import type {
  SpeakingCriterionFeedback,
  SpeakingQuestionGradingResult,
} from '@/lib/speaking.types';

export interface SpeakingBandScoreCardProps {
  result: SpeakingQuestionGradingResult;
  promptText?: string;
  isMocked?: boolean;
  collapsed?: boolean;
  onToggleCollapsed?: (collapsed: boolean) => void;
  onExportDocx: () => void;
}

function getScoreBadgeCls(score: number): string {
  if (score >= 7.5) return 'bg-emerald-700 text-white';
  if (score >= 6.0) return 'bg-sky-700 text-white';
  return 'bg-amber-700 text-white';
}

function localizeRepetition(value: string): string {
  const norm = value.trim().toLowerCase();
  if (norm === 'low') return 'Thấp (tốt)';
  if (norm === 'moderate' || norm === 'medium') return 'Trung bình';
  if (norm === 'high') return 'Cao';
  return value;
}

export function SpeakingBandScoreCard({
  result,
  isMocked = false,
  collapsed: controlledCollapsed,
  onToggleCollapsed,
  onExportDocx,
}: SpeakingBandScoreCardProps) {
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const isCollapsed =
    typeof controlledCollapsed === 'boolean' ? controlledCollapsed : localCollapsed;
  const toggleCollapsed = () => {
    const next = !isCollapsed;
    if (onToggleCollapsed) {
      onToggleCollapsed(next);
    } else {
      setLocalCollapsed(next);
    }
  };

  const [activeCriterionKey, setActiveCriterionKey] = useState<
    keyof SpeakingQuestionGradingResult['criteria'] | null
  >(null);

  // Official 4 IELTS Speaking criteria averaged into overallBand
  const officialCriteriaList: {
    key: keyof SpeakingQuestionGradingResult['criteria'];
    title: string;
    shortCode: string;
    data: SpeakingCriterionFeedback;
  }[] = useMemo(
    () => [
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
      {
        key: 'pronunciation',
        title: 'Pronunciation',
        shortCode: 'PR',
        data: result.criteria.pronunciation,
      },
    ],
    [result.criteria]
  );

  const allCriteria = useMemo(
    () => [
      ...officialCriteriaList,
      {
        key: 'taskResponse' as const,
        title: 'Task Response (Tham khảo)',
        shortCode: 'TR',
        data: result.criteria.taskResponse,
      },
    ],
    [officialCriteriaList, result.criteria.taskResponse]
  );

  const activeCriterion = useMemo(
    () => allCriteria.find((c) => c.key === activeCriterionKey) ?? null,
    [allCriteria, activeCriterionKey]
  );

  const renderDetail = (item: (typeof allCriteria)[number]) => (
    <div className="space-y-1 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
          {item.title} ({item.data.score.toFixed(1)})
        </p>
        <button
          type="button"
          onClick={() => setActiveCriterionKey(null)}
          className="text-xs font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer"
        >
          Thu gọn
        </button>
      </div>
      <ExplanationMarkdown
        content={item.data.comment}
        className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 break-words"
      />
    </div>
  );

  const trItem = allCriteria[allCriteria.length - 1];
  const isTrOpen = activeCriterionKey === 'taskResponse';

  return (
    <div className="@container/rubric">
      {/* Compact Reading/Listening-style Speaking Score Card */}
      <Card className="space-y-2.5 border-emerald-200/90 bg-gradient-to-r from-emerald-50/70 via-white to-white px-3.5 py-2.5 text-xs shadow-xs dark:border-emerald-900/60 dark:from-emerald-950/35 dark:via-slate-900 dark:to-slate-900">
        <div className="flex flex-col gap-2 @[600px]/rubric:flex-row @[600px]/rubric:items-center @[600px]/rubric:justify-between">
          {/* Left: Compact Band Pill + Inline Key Stats */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="inline-flex shrink-0 items-baseline gap-1 rounded-xl bg-primary px-2.5 py-1.5 text-primary-foreground shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">
                  Band
                </span>
                <span className="text-lg font-extrabold leading-none tabular-nums">
                  {result.overallBand.toFixed(1)}
                </span>
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    {isMocked
                      ? `Mô phỏng Câu ${result.questionNumber}`
                      : `Câu ${result.questionNumber} · ${Math.round(result.pronunciation.accuracyPercent)}% phát âm`}
                  </h3>
                  <Badge variant={isMocked ? 'secondary' : 'outline'} className="px-1.5 py-0 text-[10px]">
                    {isMocked ? 'Mô phỏng' : 'AI tham khảo'}
                  </Badge>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="tabular-nums">
                    {result.wordCount} từ · {result.speakingTimeSeconds}s
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span>
                    Từ vựng: <strong className="text-slate-900 dark:text-white">{result.summaryMetrics.vocabularyComplexity}</strong>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span>
                    Lặp từ: <strong className="text-slate-900 dark:text-white">{localizeRepetition(result.summaryMetrics.vocabularyRepetition)}</strong>
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              aria-expanded={!isCollapsed}
              onClick={toggleCollapsed}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
            >
              <span aria-hidden="true" className="text-[10px]">
                {isCollapsed ? '▸' : '▾'}
              </span>
              {isCollapsed ? '4 tiêu chí' : 'Thu gọn'}
            </button>
          </div>

          {/* Right: Compact Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onExportDocx}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
            >
              <FileDown className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              .docx
            </button>
            <Link
              href="/progress"
              className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-primary px-3 py-1 text-xs font-bold text-primary-foreground hover:bg-primary-hover"
            >
              Tiến độ →
            </Link>
          </div>
        </div>

        {/* Collapsible 4 Official Criteria + Compact Reference TR */}
        {!isCollapsed && (
          <div className="space-y-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                4 tiêu chí IELTS Speaking
              </span>
              <span>Bấm tiêu chí để xem nhận xét</span>
            </div>

            <div className="grid grid-cols-1 gap-1.5 @[460px]/rubric:grid-cols-2">
              {officialCriteriaList.map((item) => {
                const isOpen = activeCriterionKey === item.key;
                return (
                  <React.Fragment key={item.key}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      title={`${item.title} (${item.shortCode})`}
                      onClick={() =>
                        setActiveCriterionKey((prev) => (prev === item.key ? null : item.key))
                      }
                      className={`flex min-h-9 items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition cursor-pointer ${
                        isOpen
                          ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/30 dark:border-emerald-600 dark:bg-emerald-950/40'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`inline-flex h-6 w-8 shrink-0 items-center justify-center rounded-md text-[11px] font-extrabold tabular-nums ${getScoreBadgeCls(
                            item.data.score
                          )}`}
                        >
                          {item.data.score.toFixed(1)}
                        </span>
                        <span className="text-xs font-bold leading-snug text-slate-900 dark:text-white break-words">
                          {item.title}{' '}
                          <span className="font-medium text-slate-500 dark:text-slate-400">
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
                    {isOpen && <div className="@[460px]/rubric:hidden">{renderDetail(item)}</div>}
                  </React.Fragment>
                );
              })}
            </div>

            {/* Compact 1-line Reference Task Response */}
            <button
              type="button"
              aria-expanded={isTrOpen}
              onClick={() =>
                setActiveCriterionKey((prev) =>
                  prev === 'taskResponse' ? null : 'taskResponse'
                )
              }
              className={`flex min-h-8 w-full items-center justify-between gap-2 rounded-lg border border-dashed px-2.5 py-1 text-left transition cursor-pointer ${
                isTrOpen
                  ? 'border-emerald-500 bg-emerald-50/60 dark:border-emerald-600 dark:bg-emerald-950/30'
                  : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/60'
              }`}
            >
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="inline-flex h-5 w-7 shrink-0 items-center justify-center rounded bg-slate-200 text-[11px] font-extrabold tabular-nums text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                  {trItem.data.score.toFixed(1)}
                </span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Đúng trọng tâm (TR)
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  · Tham khảo, không cộng vào trung bình 4 tiêu chí
                </span>
              </div>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
                  isTrOpen ? 'rotate-180 text-emerald-600' : ''
                }`}
              />
            </button>
            {isTrOpen && <div className="@[460px]/rubric:hidden">{renderDetail(trItem)}</div>}

            {activeCriterion && (
              <div className="hidden @[460px]/rubric:block">{renderDetail(activeCriterion)}</div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
