'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BookMarked,
  ChevronDown,
  FileDown,
  Flame,
  Repeat,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ExplanationMarkdown } from '@/components/exam/explanation-markdown';
import { OnieRoastPanel, type OnieRoastPanelHandle } from '@/components/onie-roast-panel';
import type {
  SpeakingCriterionFeedback,
  SpeakingQuestionGradingResult,
} from '@/lib/speaking.types';

export interface SpeakingBandScoreCardProps {
  result: SpeakingQuestionGradingResult;
  promptText?: string;
  isMocked?: boolean;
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
  if (norm === 'high') return 'Cao (nên đa dạng từ)';
  return value;
}

export function SpeakingBandScoreCard({
  result,
  promptText,
  isMocked = false,
  onExportDocx,
}: SpeakingBandScoreCardProps) {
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
    <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-slate-900 dark:text-white">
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

  const roastRef = useRef<OnieRoastPanelHandle | null>(null);
  const roastPanelId = `onie-roast-speaking-q-${result.questionNumber}`;
  const speakingAnswerForRoast =
    result.pronunciation.actualTranscriptWords.map((w) => w.word).join(' ').trim() ||
    result.pronunciation.polishedTranscript;
  const canRoastSpeaking = speakingAnswerForRoast.trim().length >= 10;

  const jumpToRoast = () => {
    roastRef.current?.triggerRoast();
    if (typeof document !== 'undefined') {
      document.getElementById(roastPanelId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="@container/rubric space-y-4">
      {/* Question Band Score Card */}
      <Card className="overflow-hidden border-emerald-200/80 dark:border-emerald-900/60">
        <div className="bg-gradient-to-br from-emerald-50/90 via-white to-white p-5 dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">
                  Câu {result.questionNumber}
                </span>
                <span className="text-3xl font-extrabold leading-none tabular-nums">
                  {result.overallBand.toFixed(1)}
                </span>
                <span className="mt-0.5 text-[10px] font-medium opacity-85">
                  +/- 0.5
                </span>
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                    {isMocked
                      ? `Điểm mô phỏng Câu ${result.questionNumber}: Band ${result.overallBand.toFixed(1)}`
                      : `Điểm Câu ${result.questionNumber}: Band ${result.overallBand.toFixed(1)}`}
                  </h3>
                  <Badge variant={isMocked ? 'secondary' : 'default'}>
                    {isMocked ? 'Chế độ mô phỏng' : 'Onie AI · 4 tiêu chí IELTS'}
                  </Badge>
                  <Badge variant="outline">Điểm AI tham khảo</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {result.wordCount} từ · {result.speakingTimeSeconds}s nói · Trung bình 4 tiêu chí (FC, LR, GRA, PR).
                </p>
              </div>
            </div>

            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
              {canRoastSpeaking && (
                <Button
                  type="button"
                  size="sm"
                  onClick={jumpToRoast}
                  className="shrink-0 bg-amber-600 text-white hover:bg-amber-700"
                >
                  <Flame className="h-3.5 w-3.5" />
                  Nhờ Onie Roast
                </Button>
              )}
              <Link
                href="/progress"
                className="inline-flex h-9 items-center gap-1 rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground hover:bg-primary-hover"
              >
                Xem Tiến độ →
              </Link>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onExportDocx}
                className="shrink-0"
              >
                <FileDown className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Xuất .docx
              </Button>
            </div>
          </div>

          {/* 2 Quick Metrics */}
          <div className="mt-4 grid grid-cols-1 gap-2.5 @[460px]/rubric:grid-cols-2">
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
                {localizeRepetition(result.summaryMetrics.vocabularyRepetition)}
              </p>
            </div>
          </div>
        </div>
      </Card>

      {/* Compact 4 IELTS Criteria Grid + Reference Task Response */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
            Bảng điểm 4 tiêu chí IELTS Speaking
          </h4>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Bấm tiêu chí để xem nhận xét
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 @[460px]/rubric:grid-cols-2">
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
                  className={`flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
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
                    <span className="text-xs font-bold leading-snug text-slate-900 dark:text-white break-words">
                      {item.title}{' '}
                      <span className="font-medium text-slate-500 dark:text-slate-400">
                        ({item.shortCode})
                      </span>
                    </span>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                      isOpen ? 'rotate-180 text-emerald-600' : ''
                    }`}
                  />
                </button>
                {isOpen && <div className="@[460px]/rubric:hidden">{renderDetail(item)}</div>}
              </React.Fragment>
            );
          })}
        </div>

        {/* Supplementary Task Response note (clearly labeled reference-only) */}
        {(() => {
          const trItem = allCriteria[allCriteria.length - 1];
          const isOpen = activeCriterionKey === 'taskResponse';
          return (
            <div className="space-y-2">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() =>
                  setActiveCriterionKey((prev) =>
                    prev === 'taskResponse' ? null : 'taskResponse'
                  )
                }
                className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-dashed px-3 py-2 text-left transition cursor-pointer ${
                  isOpen
                    ? 'border-emerald-500 bg-emerald-50/60 dark:border-emerald-600 dark:bg-emerald-950/30'
                    : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/60'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="inline-flex h-7 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-xs font-extrabold tabular-nums text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                    {trItem.data.score.toFixed(1)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold leading-snug text-slate-800 dark:text-slate-100 break-words">
                      Mức độ trả lời đúng trọng tâm (TR)
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Chỉ số tham khảo — không cộng vào trung bình 4 tiêu chí IELTS
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                    isOpen ? 'rotate-180 text-emerald-600' : ''
                  }`}
                />
              </button>
              {isOpen && <div className="@[460px]/rubric:hidden">{renderDetail(trItem)}</div>}
            </div>
          );
        })()}

        {activeCriterion && (
          <div className="hidden @[460px]/rubric:block">{renderDetail(activeCriterion)}</div>
        )}
      </div>

      {/* On-demand Onie Examiner Roast (Speaking) */}
      <OnieRoastPanel
        panelId={roastPanelId}
        actionRef={roastRef}
        skill="speaking"
        promptText={promptText || `IELTS Speaking Question ${result.questionNumber}`}
        answerText={speakingAnswerForRoast}
        bandScore={result.overallBand}
      />
    </div>
  );
}
