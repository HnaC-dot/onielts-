'use client';

import type { UsageCheckResult } from "@/lib/usage-limits";
import { StudyUpgrade } from "@/components/study-upgrade";
import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crown,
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
import { TimePacingCard } from '@/components/exam/time-pacing-card';
import { ChallengeInviteButton } from '@/components/exam/challenge-banner';
import { analyzeWritingPacing } from '@/lib/time-analytics';
import { WritingProgressCompareCard } from './WritingProgressCompareCard';
import type { WritingAttemptSnapshot } from '@/lib/writing-rewrite-compare';
import { DiffCompareView } from './DiffCompareView';
import {
  mergeWritingInlineIssues,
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
  practicePart?: 1 | 2 | null;
  testSlug?: string;
  testTitle?: string;
  taskResult: TaskGradingResult;
  overallTestBand: number;
  taskDurations?: { task1Seconds: number; task2Seconds: number };
  previousAttempt?: WritingAttemptSnapshot | null;
  onStartRewrite?: () => void;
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

function localizeRepetition(value: string): string {
  const norm = value.trim().toLowerCase();
  if (norm === 'low') return 'Thấp (tốt)';
  if (norm === 'moderate' || norm === 'medium') return 'Trung bình';
  if (norm === 'high') return 'Cao (nên đa dạng từ)';
  return value;
}

function getSuggestedTargetBands(currentBand: number): {
  primary: number[];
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
  if (rounded === 8.0) {
    return { primary: [8.5, 9.0], recommended: 8.5, extra: [] };
  }
  return { primary: [9.0], recommended: 9.0, extra: [] };
}

export function BandScorePanel({
  partNumber,
  practicePart = null,
  testSlug,
  testTitle,
  taskResult,
  overallTestBand,
  taskDurations,
  previousAttempt = null,
  onStartRewrite,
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
    () => mergeWritingInlineIssues(submittedEssay, taskResult.inlineIssues),
    [submittedEssay, taskResult.inlineIssues]
  );

  // Use the actual highlighted issue count whenever inlineIssues is populated by the grader,
  // preventing the KPI metric and the highlighted essay badge from ever contradicting each other.
  const displayedIssueCount = Array.isArray(taskResult.inlineIssues)
    ? inlineIssues.length
    : Math.max(inlineIssues.length, taskResult.summaryMetrics.grammarMistakes);

  const selectedIssue: WritingInlineIssue | null = useMemo(() => {
    if (!selectedIssueKey) return null;
    return (
      inlineIssues.find((issue) => `${issue.start}:${issue.end}` === selectedIssueKey) ??
      null
    );
  }, [inlineIssues, selectedIssueKey]);

  const essayWordCount = useMemo(() => countWords(submittedEssay), [submittedEssay]);
  const isTaskBlank = essayWordCount === 0 && taskResult.overallBand <= 0;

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

  const criteriaList = useMemo<CriterionItem[]>(
    () => [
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
    ],
    [partNumber, taskResult.criteria]
  );

  const hasEssay = essayWordCount >= 10;
  const isBand8Plus = taskResult.overallBand >= 8.0;
  const isBand9 = Math.round(taskResult.overallBand * 2) / 2 >= 9.0;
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
  const effectiveTargetBand = isBand9
    ? 9.0
    : selectedTargetBand > currentRoundedBand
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
          shortLabel: 'Sửa lỗi',
          label: 'Xem bản sửa lỗi',
          desc: 'Sửa lỗi ngữ pháp & diễn đạt, giữ nguyên ý gốc',
          icon: Wand2,
        },
        {
          mode: 'naturalness',
          shortLabel: 'Viết tự nhiên',
          label: 'Viết lại tự nhiên hơn',
          desc: 'Viết lại tự nhiên, mượt mà theo band mục tiêu',
          icon: Sparkles,
        },
        {
          mode: 'enhanced',
          shortLabel: 'Nâng cấp',
          label: 'Nâng cấp bài viết',
          desc: 'Nâng cấp từ vựng & cấu trúc câu theo band mục tiêu',
          icon: Zap,
        },
      ];

  const renderCriterionDetailBox = (criterion: CriterionItem) => (
    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-slate-900 dark:text-white">
          {criterion.title} ({criterion.data.score.toFixed(1)})
        </p>
        <button
          type="button"
          onClick={() => setActiveCriterionKey(null)}
          className="text-xs font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer"
        >
          Thu gọn
        </button>
      </div>
      <p className="text-xs sm:text-[13px] leading-relaxed text-slate-700 dark:text-slate-300">
        {criterion.data.comment}
      </p>

      {criterion.data.strengths && criterion.data.strengths.length > 0 && (
        <div className="rounded-lg bg-emerald-50/60 p-3 dark:bg-emerald-950/30">
          <p className="mb-1 text-xs font-bold text-emerald-800 dark:text-emerald-300">
            Điểm mạnh
          </p>
          <ul className="space-y-1.5 text-xs leading-relaxed text-emerald-950 dark:text-emerald-200">
            {criterion.data.strengths.map((s, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {criterion.data.improvements && criterion.data.improvements.length > 0 && (
        <div className="rounded-lg bg-amber-50/70 p-3 dark:bg-amber-950/30">
          <p className="mb-1 text-xs font-bold text-amber-800 dark:text-amber-300">
            Gợi ý cải thiện
          </p>
          <ul className="space-y-1.5 text-xs leading-relaxed text-amber-950 dark:text-amber-200">
            {criterion.data.improvements.map((imp, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{imp}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* 1. BandScoreCard + 4 IELTS Criteria FIRST (score immediately visible on submit) */}
      {isTaskBlank ? (
        <Card className="p-5 space-y-3 border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Bạn chưa viết bài cho Task {partNumber}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Điểm tổng thể hiện tại ({overallTestBand.toFixed(1)}) chỉ phản ánh Task còn lại đã nộp. Bạn có thể bấm <strong>Sửa bài &amp; Nộp lại</strong> bên dưới để hoàn thành đủ cả 2 Task.
              </p>
            </div>
            <Link
              href="/progress"
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              Xem Tiến độ →
            </Link>
          </div>
        </Card>
      ) : scoreSummaryCollapsed ? (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-extrabold text-white">
              Task {partNumber}: {taskResult.overallBand.toFixed(1)}
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {criteriaList.map((c) => `${c.shortCode} ${c.data.score.toFixed(1)}`).join(' · ')}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/progress"
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              Tiến độ →
            </Link>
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
                      Task {partNumber}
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
                          : `Band Writing tổng: ${overallTestBand.toFixed(1)}`}
                      </h2>
                      <Badge variant={isMocked ? 'secondary' : 'default'}>
                        {isMocked ? 'Chế độ mô phỏng' : 'Onie AI · 4 tiêu chí'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Task {partNumber}:{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {taskResult.overallBand.toFixed(1)}
                      </strong>{' '}
                      ·{' '}
                      {practicePart
                        ? `Chế độ luyện riêng Task ${practicePart}.`
                        : 'Trọng số chuẩn: Task 1 (1/3) + Task 2 (2/3).'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onStartRewrite && !isTaskBlank && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={onStartRewrite}
                      className="shrink-0 border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                    >
                      <Repeat className="h-3.5 w-3.5" />
                      {previousAttempt ? 'Sửa & chấm tiếp' : 'Sửa lại & chấm lần 2'}
                    </Button>
                  )}
                  <Link
                    href="/progress"
                    className="inline-flex h-9 items-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    Xem Tiến độ →
                  </Link>
                  {testSlug && !isTaskBlank && (
                    <ChallengeInviteButton
                      pathname={`/writing/${testSlug}`}
                      testTitle={testTitle || `IELTS Writing (${testSlug})`}
                      bandScore={overallTestBand}
                      durationSeconds={
                        taskDurations
                          ? taskDurations.task1Seconds + taskDurations.task2Seconds
                          : null
                      }
                      isEn={false}
                    />
                  )}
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
                  <button
                    type="button"
                    onClick={() => setScoreSummaryCollapsed(true)}
                    className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                  >
                    Thu gọn
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* 3 Quick Metrics */}
              <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <BookMarked className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Độ đa dạng từ vựng
                  </div>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                    {taskResult.summaryMetrics.vocabularyComplexity}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
                    Lỗi ngữ pháp &amp; diễn đạt
                  </div>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                    {displayedIssueCount} lỗi phát hiện
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <Repeat className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    Mức độ lặp từ
                  </div>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                    {localizeRepetition(taskResult.summaryMetrics.vocabularyRepetition)}
                  </p>
                </div>
              </div>
            </div>
          </Card>

          {previousAttempt && (
            <WritingProgressCompareCard
              previousAttempt={previousAttempt}
              currentTask={taskResult}
              currentOverallBand={overallTestBand}
              currentEssay={submittedEssay}
              partNumber={partNumber}
            />
          )}

          {(() => {
            const pacing = analyzeWritingPacing(taskDurations, practicePart);
            return pacing ? <TimePacingCard report={pacing} isEn={false} /> : null;
          })()}

          {/* Compact 2x2 IELTS Criteria Grid (opens directly under item on mobile, below grid on sm+) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                Bảng điểm 4 tiêu chí — Task {partNumber}
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Bấm tiêu chí để xem nhận xét
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {criteriaList.map((item) => {
                const isOpen = activeCriterionKey === item.key;
                return (
                  <React.Fragment key={item.key}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleCriterion(item.key)}
                      className={`flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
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
                            <span className="font-medium text-slate-500 dark:text-slate-400">
                              ({item.shortCode})
                            </span>
                          </p>
                        </div>
                      </div>

                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                          isOpen ? 'rotate-180 text-emerald-600' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="sm:hidden">{renderCriterionDetailBox(item)}</div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {activeCriterion && (
              <div className="hidden sm:block">{renderCriterionDetailBox(activeCriterion)}</div>
            )}
          </div>
        </>
      )}

      {/* 2. Task Answer Card with Quick Surface Highlights */}
      {!isTaskBlank && (
        <div className="relative rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-bold text-slate-900 dark:text-white">
                Bài viết Task {partNumber} của bạn
              </span>
              <span>·</span>
              <span>{essayWordCount} từ</span>
              {inlineIssues.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-950/70 dark:text-rose-300">
                  {inlineIssues.length} lỗi phát hiện (bấm vùng tô hồng)
                </span>
              )}
            </div>
          </div>

          {selectedIssue && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-xs text-rose-950 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-100">
              <div className="space-y-0.5">
                <p className="font-bold">
                  &ldquo;{selectedIssue.text}&rdquo; → {selectedIssue.suggestion}
                </p>
                <p className="text-xs text-rose-800 dark:text-rose-300">
                  {selectedIssue.reason}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIssueKey(null)}
                className="rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/60 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          )}

          <div className="whitespace-pre-wrap text-[15px] leading-8 text-slate-900 dark:text-slate-100">
            {renderHighlightedAnswer()}
          </div>
        </div>
      )}

      {/* 3. Unified Essay Revision & Target Band Selector */}
      {hasEssay && (
      <div ref={revisionSectionRef} className="space-y-2.5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-white">
                {isBand8Plus
                  ? `Tinh chỉnh từ vựng C1–C2 — Task ${partNumber}`
                  : `Sửa & nâng cấp bài viết — Task ${partNumber}`}
              </h3>
              {usage && !usage.isPremium && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                  <Crown className="h-3 w-3" />
                  Premium
                </span>
              )}
            </div>

            {/* Mode Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {revisionActions.map((action) => {
                const Icon = action.icon;
                const isSelected = effectiveMode === action.mode;
                return (
                  <button
                    key={action.mode}
                    type="button"
                    title={action.desc}
                    onClick={() => setSelectedRevisionMode(action.mode)}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{action.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {revisionActions.find((a) => a.mode === effectiveMode)?.desc}
          </p>

          {/* Target Band Selector + Explicit AI Call Button */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            {effectiveMode === 'polished' ? (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Sửa trực tiếp lỗi ngữ pháp &amp; diễn đạt trên bài gốc.
              </span>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Mục tiêu:
                </span>
                {bandSuggestion.primary.map((band) => {
                  const isSelected = effectiveTargetBand === band;
                  const isRecommended = band === bandSuggestion.recommended && !isBand9;
                  return (
                    <button
                      key={band}
                      type="button"
                      onClick={() => setSelectedTargetBand(band)}
                      className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold tabular-nums transition cursor-pointer ${
                        isSelected
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <span>Band {band.toFixed(1)}</span>
                      {isRecommended && (
                        <span
                          className={`text-[10px] font-semibold ${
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
                    className="min-h-9 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 outline-none hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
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
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold transition cursor-pointer disabled:opacity-60 ${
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
                  ) : isBand9 ? (
                    <>
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Tinh chỉnh Band 9.0</span>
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

      {/* 4. Optional Task 1 Reference Chart Description (collapsible so it never buries the score) */}
      {partNumber === 1 && (taskResult.imageDescription || hasTask1Image) && (
        <details className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-xs dark:border-slate-800 dark:bg-slate-900/70">
          <summary className="cursor-pointer font-bold text-slate-700 hover:text-emerald-700 dark:text-slate-200 dark:hover:text-emerald-300">
            Mô tả biểu đồ tham chiếu (Onie đọc từ ảnh)
          </summary>
          <p className="mt-2 text-sm leading-7 text-slate-800 dark:text-slate-200">
            {taskResult.imageDescription ||
              'Hệ thống dùng dữ liệu trực quan từ biểu đồ/bảng Task 1 làm căn cứ chấm tiêu chí Task Achievement.'}
          </p>
          <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            Lưu ý: Với biểu đồ phức tạp, mô tả tự động trên có thể chênh lệch nhẹ so với chi tiết nhỏ trên hình.
          </p>
        </details>
      )}

      <StudyUpgrade skill="writing" usage={usage} />

      <RelatedTestsCard
        tests={relatedTests}
        hubHref="/writing"
        hubLabel="Xem tất cả đề Writing"
        compact
      />
    </div>
  );
}
