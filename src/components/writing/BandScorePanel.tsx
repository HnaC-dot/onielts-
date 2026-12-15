'use client';

import type { UsageCheckResult } from "@/lib/usage-limits";
import { StudyUpgrade } from "@/components/study-upgrade";
import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileDown,
  Loader2,
  Repeat,
  Sparkles,
  Wand2,
  Zap,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { RelatedTestsCard, type RelatedExamLink } from '@/components/exam/related-tests-card';
import { DiffCompareView } from './DiffCompareView';
import {
  detectWritingInlineIssues,
  type WritingInlineIssue,
} from '@/lib/writing-inline-issues';
import { countWords } from '@/lib/writing-diff';
import type {
  CriterionFeedback,
  RevisionComparison,
  RevisionMode,
  TaskGradingResult,
} from '@/lib/writing.types';

export interface BandScorePanelProps {
  partNumber: 1 | 2;
  taskResult: TaskGradingResult;
  overallTestBand: number;
  isMocked?: boolean;
  usage?: UsageCheckResult | null;
  submittedEssay: string;
  hasTask1Image?: boolean;
  activeRevisionMode: RevisionMode | null;
  activeRevisionTargetBand?: number | null;
  revisionData: RevisionComparison | null;
  loadingRevisionMode: RevisionMode | null;
  onRequestRevision: (mode: RevisionMode, targetBand?: number) => void;
  onCloseRevision: () => void;
  onExportDocx: () => void;
  relatedTests?: RelatedExamLink[];
}

interface CriterionItem {
  key: 'taskResponse' | 'coherenceCohesion' | 'lexicalResource' | 'grammaticalRangeAccuracy';
  title: string;
  shortCode: string;
  data: CriterionFeedback;
}

function getScoreTone(score: number): string {
  if (score >= 7.5) {
    return 'bg-emerald-600 text-white';
  }
  if (score >= 6.0) {
    return 'bg-sky-600 text-white';
  }
  return 'bg-amber-500 text-white';
}

function getSuggestedTargetBands(currentBand: number): {
  primary: [number, number];
  recommended: number;
  extra: number[];
} {
  const rounded = Math.round(currentBand * 2) / 2;
  if (rounded <= 4.5) {
    return { primary: [5.0, 5.5], recommended: 5.0, extra: [6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0] };
  }
  if (rounded === 5.0) {
    return { primary: [5.5, 6.0], recommended: 5.5, extra: [6.5, 7.0, 7.5, 8.0, 8.5, 9.0] };
  }
  if (rounded === 5.5) {
    return { primary: [6.0, 6.5], recommended: 6.5, extra: [7.0, 7.5, 8.0, 8.5, 9.0] };
  }
  if (rounded === 6.0) {
    return { primary: [6.5, 7.0], recommended: 7.0, extra: [7.5, 8.0, 8.5, 9.0] };
  }
  if (rounded === 6.5) {
    return { primary: [7.0, 7.5], recommended: 7.5, extra: [8.0, 8.5, 9.0] };
  }
  if (rounded === 7.0) {
    return { primary: [7.5, 8.0], recommended: 7.5, extra: [8.5, 9.0] };
  }
  if (rounded === 7.5) {
    return { primary: [8.0, 8.5], recommended: 8.0, extra: [9.0] };
  }
  return { primary: [8.5, 9.0], recommended: 8.5, extra: [] };
}

export function BandScorePanel({
  partNumber,
  taskResult,
  overallTestBand,
  isMocked = false,
  usage,
  submittedEssay,
  hasTask1Image = false,
  activeRevisionMode,
  activeRevisionTargetBand = null,
  revisionData,
  loadingRevisionMode,
  onRequestRevision,
  onCloseRevision,
  onExportDocx,
  relatedTests,
}: BandScorePanelProps) {
  const [activeCriterionKey, setActiveCriterionKey] = useState<
    CriterionItem['key'] | null
  >(null);
  const [selectedIssueKey, setSelectedIssueKey] = useState<string | null>(null);
  const [scoreSummaryCollapsed, setScoreSummaryCollapsed] = useState(false);
  const revisionSectionRef = useRef<HTMLDivElement | null>(null);

  const inlineIssues = useMemo(
    () => detectWritingInlineIssues(submittedEssay),
    [submittedEssay]
  );

  const selectedIssue: WritingInlineIssue | null = useMemo(() => {
    if (!selectedIssueKey) return null;
    return (
      inlineIssues.find((issue) => `${issue.start}:${issue.end}` === selectedIssueKey) ??
      null
    );
  }, [inlineIssues, selectedIssueKey]);

  const essayWordCount = useMemo(() => countWords(submittedEssay), [submittedEssay]);

  const handleOpenPolished = () => {
    const willOpen = activeRevisionMode !== 'polished';
    onRequestRevision('polished');
    if (willOpen) {
      window.setTimeout(() => {
        revisionSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 120);
    }
  };

  const renderHighlightedAnswer = () => {
    if (!submittedEssay.trim()) {
      return (
        <p className="italic text-slate-400 dark:text-slate-500">
          Chưa có nội dung bài viết cho Part {partNumber}.
        </p>
      );
    }
    if (inlineIssues.length === 0) {
      return <>{submittedEssay}</>;
    }

    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    for (const issue of inlineIssues) {
      if (issue.start > cursor) {
        nodes.push(
          <React.Fragment key={`t-${cursor}`}>
            {submittedEssay.slice(cursor, issue.start)}
          </React.Fragment>
        );
      }
      const key = `${issue.start}:${issue.end}`;
      const isSelected = selectedIssueKey === key;
      nodes.push(
        <button
          key={`i-${key}`}
          type="button"
          title={`${issue.reason} — Gợi ý: ${issue.suggestion}`}
          onClick={() => setSelectedIssueKey(isSelected ? null : key)}
          className={`inline rounded px-1 py-0.5 text-left font-normal transition cursor-pointer ${
            isSelected
              ? 'bg-rose-300 text-rose-950 ring-2 ring-rose-500/60 dark:bg-rose-700 dark:text-white'
              : 'bg-rose-200/90 text-rose-950 hover:bg-rose-300/90 dark:bg-rose-900/70 dark:text-rose-100 dark:hover:bg-rose-800/80'
          }`}
        >
          {issue.text}
        </button>
      );
      cursor = issue.end;
    }
    if (cursor < submittedEssay.length) {
      nodes.push(
        <React.Fragment key={`t-${cursor}`}>
          {submittedEssay.slice(cursor)}
        </React.Fragment>
      );
    }
    return nodes;
  };

  const toggleCriterion = (key: CriterionItem['key']) => {
    setActiveCriterionKey((prev) => (prev === key ? null : key));
  };

  const criteriaList: CriterionItem[] = [
    {
      key: 'taskResponse',
      title: partNumber === 1 ? 'Task Achievement' : 'Task Response',
      shortCode: partNumber === 1 ? 'TA' : 'TR',
      data: taskResult.criteria.taskResponse,
    },
    {
      key: 'coherenceCohesion',
      title: 'Coherence & Cohesion',
      shortCode: 'CC',
      data: taskResult.criteria.coherenceCohesion,
    },
    {
      key: 'lexicalResource',
      title: 'Lexical Resource',
      shortCode: 'LR',
      data: taskResult.criteria.lexicalResource,
    },
    {
      key: 'grammaticalRangeAccuracy',
      title: 'Grammatical Range & Accuracy',
      shortCode: 'GRA',
      data: taskResult.criteria.grammaticalRangeAccuracy,
    },
  ];

  const hasEssay = essayWordCount >= 10;
  const isBand8Plus = taskResult.overallBand >= 8.0;
  const bandSuggestion = useMemo(
    () => getSuggestedTargetBands(taskResult.overallBand),
    [taskResult.overallBand]
  );
  const [selectedRevisionMode, setSelectedRevisionMode] = useState<RevisionMode>(
    isBand8Plus ? 'enhanced' : 'naturalness'
  );
  const [selectedTargetBand, setSelectedTargetBand] = useState<number>(
    bandSuggestion.recommended
  );
  const effectiveMode: RevisionMode = isBand8Plus ? 'enhanced' : selectedRevisionMode;
  const currentRoundedBand = Math.round(taskResult.overallBand * 2) / 2;
  const effectiveTargetBand =
    selectedTargetBand > currentRoundedBand
      ? selectedTargetBand
      : bandSuggestion.recommended;
  const activeCriterion = useMemo(
    () => criteriaList.find((c) => c.key === activeCriterionKey) ?? null,
    [criteriaList, activeCriterionKey]
  );

  const revisionActions: {
    mode: RevisionMode;
    shortLabel: string;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = isBand8Plus
    ? [
        {
          mode: 'enhanced',
          shortLabel: 'Từ vựng C1–C2',
          label: 'Gợi ý từ vựng nâng cao (C1–C2)',
          desc: 'Tinh chỉnh sắc thái từ vựng & collocation theo band mục tiêu',
          icon: Zap,
        },
      ]
    : [
        {
          mode: 'polished',
          shortLabel: 'Polished',
          label: 'Show Polished Writing',
          desc: 'Sửa lỗi ngữ pháp & diễn đạt, giữ nguyên ý gốc',
          icon: Wand2,
        },
        {
          mode: 'naturalness',
          shortLabel: 'Naturalness',
          label: 'Improve Naturalness',
          desc: 'Viết lại tự nhiên, mượt mà theo band mục tiêu',
          icon: Sparkles,
        },
        {
          mode: 'enhanced',
          shortLabel: 'Enhance',
          label: 'Enhance Answer',
          desc: 'Nâng cấp từ vựng & cấu trúc câu theo band mục tiêu',
          icon: Zap,
        },
      ];

  return (
    <div className="space-y-5">
      {/* 1. Brief Image Description (Part 1 Only — shown right at top after submit) */}
      {partNumber === 1 && (taskResult.imageDescription || hasTask1Image) && (
        <fieldset className="rounded-2xl border border-slate-300/90 bg-slate-100/70 px-5 pb-4 pt-2.5 shadow-2xs dark:border-slate-700 dark:bg-slate-900/70">
          <legend className="px-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Brief Image Description
          </legend>
          <p className="text-sm font-bold italic leading-relaxed text-slate-900 dark:text-slate-100">
            Our system evaluates your report based on this description generated by Onie.
          </p>
          <p className="mt-2.5 text-sm leading-7 text-slate-800 dark:text-slate-200">
            {taskResult.imageDescription ||
              'Visual data from the Task 1 chart/table is used as reference for Task Achievement evaluation.'}
          </p>
          <p className="mt-2.5 text-xs font-bold italic text-slate-700 dark:text-slate-400">
            Given the complexity of the image, the above description may not be entirely accurate.
          </p>
        </fieldset>
      )}

      {/* 2. Part Answer Card with Inline Highlights + Show Polished Writing */}
      <fieldset className="relative rounded-2xl border border-slate-300/90 bg-white px-5 pb-5 pt-4 shadow-2xs dark:border-slate-700 dark:bg-slate-900">
        <legend className="px-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          Part {partNumber} Answer
        </legend>

        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{essayWordCount} từ</span>
            {inlineIssues.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-950/70 dark:text-rose-300">
                {inlineIssues.length} điểm cần kiểm tra (bấm phần tô hồng để xem gợi ý)
              </span>
            )}
          </div>

          {hasEssay && !isBand8Plus && (
            <button
              type="button"
              disabled={loadingRevisionMode === 'polished'}
              onClick={handleOpenPolished}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-amber-600 disabled:opacity-60 cursor-pointer"
            >
              {loadingRevisionMode === 'polished' ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Polishing...</span>
                </>
              ) : activeRevisionMode === 'polished' ? (
                <span>Hide Polished Writing</span>
              ) : (
                <>
                  <span>Show Polished Writing</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          )}
        </div>

        <div className="whitespace-pre-wrap text-[15px] leading-8 text-slate-900 dark:text-slate-100">
          {renderHighlightedAnswer()}
        </div>

        {selectedIssue && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/80 px-3.5 py-2.5 text-xs text-rose-950 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-100">
            <div className="space-y-0.5">
              <p className="font-bold">
                &ldquo;{selectedIssue.text}&rdquo; → {selectedIssue.suggestion}
              </p>
              <p className="text-[11px] text-rose-800 dark:text-rose-300">
                {selectedIssue.reason}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedIssueKey(null)}
              className="rounded-md px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/60 cursor-pointer"
            >
              Đóng
            </button>
          </div>
        )}
      </fieldset>

      {/* 3. BandScoreCard + 4 IELTS Criteria (collapsible to maximize review space) */}
      {scoreSummaryCollapsed ? (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-extrabold text-white">
              Band {taskResult.overallBand.toFixed(1)}
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {criteriaList.map((c) => `${c.shortCode} ${c.data.score.toFixed(1)}`).join(' · ')}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExportDocx}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
            >
              <FileDown className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              .docx
            </button>
            <button
              type="button"
              onClick={() => setScoreSummaryCollapsed(false)}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
            >
              Mở bảng điểm
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : (
      <>
      <Card className="overflow-hidden border-emerald-200/80 dark:border-emerald-900/60">
        <div className="bg-gradient-to-br from-emerald-50/90 via-white to-white p-5 dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
                <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">
                  Part {partNumber}
                </span>
                <span className="text-3xl font-extrabold leading-none">
                  {taskResult.overallBand.toFixed(1)}
                </span>
                <span className="mt-0.5 text-[10px] font-medium opacity-85">
                  +/- 0.5
                </span>
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                    {isMocked
                      ? `Điểm mô phỏng: ${overallTestBand.toFixed(1)}`
                      : `Overall Writing Band: ${overallTestBand.toFixed(1)}`}
                  </h2>
                  <Badge variant={isMocked ? 'secondary' : 'default'}>
                    {isMocked ? 'Chế độ mô phỏng' : 'Onie AI · 4 tiêu chí'}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Điểm Part {partNumber} hiện tại:{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {taskResult.overallBand.toFixed(1)}
                  </strong>{' '}
                  · Trọng số IELTS Writing: Part 1 (1/3) + Part 2 (2/3).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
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
              <button
                type="button"
                onClick={() => setScoreSummaryCollapsed(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
              >
                Thu gọn bảng điểm
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* 3 Quick Metrics */}
          <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <BookMarked className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Vocabulary Complexity
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                {taskResult.summaryMetrics.vocabularyComplexity}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
                Grammar Mistakes
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                {taskResult.summaryMetrics.grammarMistakes} lỗi phát hiện
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Repeat className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                Vocabulary Repetition
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                {taskResult.summaryMetrics.vocabularyRepetition}
              </p>
            </div>
          </div>
        </div>
      </Card>
      <StudyUpgrade skill="writing" usage={usage} />

      {/* 2. Compact 2x2 IELTS Criteria Grid */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
            Bảng điểm 4 tiêu chí — Part {partNumber}
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Bấm ô để xem chi tiết
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {criteriaList.map((item) => {
            const isOpen = activeCriterionKey === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleCriterion(item.key)}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                  isOpen
                    ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/30 dark:border-emerald-600 dark:bg-emerald-950/40'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`inline-flex h-7 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold tabular-nums ${getScoreTone(
                      item.data.score
                    )}`}
                  >
                    {item.data.score.toFixed(1)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {item.title}{' '}
                      <span className="font-medium text-slate-400 dark:text-slate-500">
                        ({item.shortCode})
                      </span>
                    </p>
                  </div>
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
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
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

            {activeCriterion.data.strengths && activeCriterion.data.strengths.length > 0 && (
              <div className="rounded-lg bg-emerald-50/60 p-2.5 dark:bg-emerald-950/30">
                <p className="mb-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                  Điểm mạnh
                </p>
                <ul className="space-y-1 text-[11px] leading-relaxed text-emerald-950 dark:text-emerald-200">
                  {activeCriterion.data.strengths.map((s, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {activeCriterion.data.improvements && activeCriterion.data.improvements.length > 0 && (
              <div className="rounded-lg bg-amber-50/70 p-2.5 dark:bg-amber-950/30">
                <p className="mb-1 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                  Gợi ý cải thiện
                </p>
                <ul className="space-y-1 text-[11px] leading-relaxed text-amber-950 dark:text-amber-200">
                  {activeCriterion.data.improvements.map((imp, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>{imp}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
      </>
      )}

      {/* 5. Compact Essay Revision & Target Band Selector (manual AI trigger) */}
      {hasEssay && (
      <div ref={revisionSectionRef} className="space-y-2.5">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-white">
              {isBand8Plus
                ? `Nâng cấp từ vựng — Part ${partNumber}`
                : `Sửa & nâng cấp bài viết — Part ${partNumber}`}
            </h3>

            {/* Compact Mode Pills */}
            <div className="flex flex-wrap items-center gap-1">
              {revisionActions.map((action) => {
                const Icon = action.icon;
                const isSelected = effectiveMode === action.mode;
                return (
                  <button
                    key={action.mode}
                    type="button"
                    title={action.desc}
                    onClick={() => setSelectedRevisionMode(action.mode)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{action.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            {revisionActions.find((a) => a.mode === effectiveMode)?.desc}
          </p>

          {/* Target Band Selector + Explicit AI Call Button */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            {effectiveMode === 'polished' ? (
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Sửa trực tiếp lỗi ngữ pháp &amp; diễn đạt trên bài gốc.
              </span>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Mục tiêu:
                </span>
                {bandSuggestion.primary.map((band) => {
                  const isSelected = effectiveTargetBand === band;
                  const isRecommended = band === bandSuggestion.recommended;
                  return (
                    <button
                      key={band}
                      type="button"
                      onClick={() => setSelectedTargetBand(band)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold tabular-nums transition cursor-pointer ${
                        isSelected
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <span>Band {band.toFixed(1)}</span>
                      {isRecommended && (
                        <span
                          className={`text-[9px] font-semibold ${
                            isSelected ? 'text-emerald-100' : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          Gợi ý
                        </span>
                      )}
                    </button>
                  );
                })}
                {bandSuggestion.extra.length > 0 && (
                  <select
                    aria-label="Chọn band mục tiêu khác"
                    value={
                      bandSuggestion.extra.includes(effectiveTargetBand)
                        ? String(effectiveTargetBand)
                        : ''
                    }
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val > 0) {
                        setSelectedTargetBand(val);
                      }
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 outline-none hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                  >
                    <option value="" disabled>
                      Khác...
                    </option>
                    {bandSuggestion.extra.map((band) => (
                      <option key={band} value={String(band)}>
                        Band {band.toFixed(1)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {(() => {
              const isViewingCurrent =
                activeRevisionMode === effectiveMode &&
                (effectiveMode === 'polished' ||
                  activeRevisionTargetBand === effectiveTargetBand);
              const isLoadingCurrent = loadingRevisionMode === effectiveMode;
              return (
                <button
                  type="button"
                  disabled={Boolean(loadingRevisionMode)}
                  onClick={() =>
                    onRequestRevision(
                      effectiveMode,
                      effectiveMode === 'polished' ? undefined : effectiveTargetBand
                    )
                  }
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition cursor-pointer disabled:opacity-60 ${
                    isViewingCurrent
                      ? 'border border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200'
                      : 'bg-emerald-600 text-white shadow-2xs hover:bg-emerald-700'
                  }`}
                >
                  {isLoadingCurrent ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Đang tạo...</span>
                    </>
                  ) : isViewingCurrent ? (
                    <span>Ẩn bản sửa</span>
                  ) : effectiveMode === 'polished' ? (
                    <>
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>Sửa lỗi ngay</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Nâng lên Band {effectiveTargetBand.toFixed(1)}</span>
                    </>
                  )}
                </button>
              );
            })()}
          </div>
        </div>

        {/* Active Revision Diff View */}
        {loadingRevisionMode && (
          <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-8 text-sm font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            Đang tạo bản sửa bài và phân tích khác biệt...
          </div>
        )}

        {!loadingRevisionMode && revisionData && activeRevisionMode && (
          <DiffCompareView
            comparison={revisionData}
            onClose={onCloseRevision}
          />
        )}
      </div>
      )}

      <RelatedTestsCard
        tests={relatedTests}
        hubHref="/writing"
        hubLabel="Xem tất cả đề Writing"
        compact
      />
    </div>
  );
}
