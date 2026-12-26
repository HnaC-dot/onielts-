'use client';

import type { UsageCheckResult } from "@/lib/usage-limits";
import { StudyUpgrade } from "@/components/study-upgrade";
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  FileDown,
  Repeat,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  ExplanationMarkdown,
  renderExplanationInline,
} from '@/components/exam/explanation-markdown';
import { RelatedTestsCard, type RelatedExamLink } from '@/components/exam/related-tests-card';
import { TimePacingCard } from '@/components/exam/time-pacing-card';
import { ChallengeInviteButton } from '@/components/exam/challenge-banner';
import { analyzeWritingPacing } from '@/lib/time-analytics';
import { WritingProgressCompareCard } from './WritingProgressCompareCard';
import type { WritingAttemptSnapshot } from '@/lib/writing-rewrite-compare';
import { BandEvolutionSlider } from './BandEvolutionSlider';
import { mergeWritingInlineIssues } from '@/lib/writing-inline-issues';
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
  promptText?: string;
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
  revisionsCache?: Partial<Record<string, RevisionComparison>>;
  loadingRevisionMode: RevisionMode | null;
  onRequestRevision: (mode: RevisionMode, targetBand?: number) => void;
  onSelectCachedRevision?: (mode: RevisionMode, targetBand?: number) => void;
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
    return 'bg-emerald-700 text-white';
  }
  if (score >= 6.0) {
    return 'bg-sky-700 text-white';
  }
  return 'bg-amber-700 text-white';
}

function localizeRepetition(value: string): string {
  const norm = value.trim().toLowerCase();
  if (norm === 'low') return 'Thấp (tốt)';
  if (norm === 'moderate' || norm === 'medium') return 'Trung bình';
  if (norm === 'high') return 'Cao (nên đa dạng từ)';
  return value;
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
  revisionsCache,
  loadingRevisionMode,
  onRequestRevision,
  onSelectCachedRevision,
  onCloseRevision,
  onExportDocx,
  relatedTests,
}: BandScorePanelProps) {
  const [activeCriterionKey, setActiveCriterionKey] = useState<
    CriterionItem['key'] | null
  >(null);
  const [scoreSummaryCollapsed, setScoreSummaryCollapsed] = useState(false);

  const inlineIssues = useMemo(
    () => mergeWritingInlineIssues(submittedEssay, taskResult.inlineIssues),
    [submittedEssay, taskResult.inlineIssues]
  );

  // Use the actual highlighted issue count whenever inlineIssues is populated by the grader,
  // preventing the KPI metric and the highlighted essay badge from ever contradicting each other.
  const displayedIssueCount = Array.isArray(taskResult.inlineIssues)
    ? inlineIssues.length
    : Math.max(inlineIssues.length, taskResult.summaryMetrics.grammarMistakes);

  const essayWordCount = useMemo(() => countWords(submittedEssay), [submittedEssay]);
  const isTaskBlank = essayWordCount === 0 && taskResult.overallBand <= 0;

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

  const activeCriterion = useMemo(
    () => criteriaList.find((c) => c.key === activeCriterionKey) ?? null,
    [criteriaList, activeCriterionKey]
  );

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
      <ExplanationMarkdown
        content={criterion.data.comment}
        className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 break-words"
      />

      {criterion.data.strengths && criterion.data.strengths.length > 0 && (
        <div className="rounded-lg bg-emerald-50/60 p-3 dark:bg-emerald-950/30">
          <p className="mb-1 text-xs font-bold text-emerald-800 dark:text-emerald-300">
            Điểm mạnh
          </p>
          <ul className="space-y-1.5 text-xs leading-relaxed text-emerald-950 dark:text-emerald-200">
            {criterion.data.strengths.map((s, idx) => (
              <li key={idx} className="flex items-start gap-1.5 break-words">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <span className="min-w-0 break-words">{renderExplanationInline(s)}</span>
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
              <li key={idx} className="flex items-start gap-1.5 break-words">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="min-w-0 break-words">{renderExplanationInline(imp)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  const pacing = useMemo(
    () => analyzeWritingPacing(taskDurations, practicePart),
    [taskDurations, practicePart]
  );

  return (
    <div className="@container/rubric space-y-3.5">
      {/* 1. Compact Reading/Listening-style Score Summary Card */}
      {isTaskBlank ? (
        <Card className="p-4 space-y-2.5 border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Bạn chưa viết bài cho Task {partNumber}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Điểm tổng thể hiện tại ({overallTestBand.toFixed(1)}) chỉ phản ánh Task còn lại đã nộp. Bạn có thể bấm <strong>Sửa bài &amp; Nộp lại</strong> bên dưới để hoàn thành đủ cả 2 Task.
              </p>
            </div>
            <Link
              href="/progress"
              className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary-hover"
            >
              Xem Tiến độ →
            </Link>
          </div>
        </Card>
      ) : (
        <>
          <Card className="space-y-2.5 border-emerald-200/90 bg-gradient-to-r from-emerald-50/70 via-white to-white px-3.5 py-2.5 text-xs shadow-xs dark:border-emerald-900/60 dark:from-emerald-950/35 dark:via-slate-900 dark:to-slate-900">
            <div className="flex flex-col gap-2 @[640px]/rubric:flex-row @[640px]/rubric:items-center @[640px]/rubric:justify-between">
              {/* Left: Compact Band Pill + Inline Metrics */}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                <div className="flex items-center gap-2.5">
                  <div className="inline-flex shrink-0 items-baseline gap-1 rounded-xl bg-primary px-2.5 py-1.5 text-primary-foreground shadow-2xs">
                    <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">
                      T{partNumber}
                    </span>
                    <span className="text-lg font-extrabold leading-none tabular-nums">
                      {taskResult.overallBand.toFixed(1)}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        {isMocked
                          ? `Mô phỏng: ${overallTestBand.toFixed(1)}`
                          : `Band Writing: ${overallTestBand.toFixed(1)}`}
                      </h2>
                      <Badge variant={isMocked ? 'secondary' : 'outline'} className="px-1.5 py-0 text-[10px]">
                        {isMocked ? 'Mô phỏng' : 'AI tham khảo'}
                      </Badge>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      <span>
                        Từ vựng: <strong className="text-slate-900 dark:text-white">{taskResult.summaryMetrics.vocabularyComplexity}</strong>
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-amber-700 dark:text-amber-300 tabular-nums">
                        Lỗi: <strong>{displayedIssueCount}</strong>
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span>
                        Lặp từ: <strong className="text-slate-900 dark:text-white">{localizeRepetition(taskResult.summaryMetrics.vocabularyRepetition)}</strong>
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  aria-expanded={!scoreSummaryCollapsed}
                  onClick={() => setScoreSummaryCollapsed((v) => !v)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
                >
                  <span aria-hidden="true" className="text-[10px]">
                    {scoreSummaryCollapsed ? '▸' : '▾'}
                  </span>
                  {scoreSummaryCollapsed ? '4 tiêu chí' : 'Thu gọn'}
                </button>
              </div>

              {/* Right: Compact Action Buttons matching Reading/Listening */}
              <div className="flex flex-wrap items-center gap-1.5">
                {onStartRewrite && (
                  <button
                    type="button"
                    onClick={onStartRewrite}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 cursor-pointer"
                  >
                    <Repeat className="h-3.5 w-3.5" />
                    {previousAttempt ? 'Sửa tiếp' : 'Sửa & chấm lại'}
                  </button>
                )}
                {testSlug && (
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
                    className="min-h-8 h-auto rounded-lg px-2.5 py-1 text-xs font-bold"
                  />
                )}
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

            {!scoreSummaryCollapsed && (
              <div className="space-y-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                    4 tiêu chí — Task {partNumber}
                    <span className="ml-1.5 font-normal normal-case text-slate-500 dark:text-slate-400">
                      ({practicePart ? `Luyện riêng Task ${practicePart}` : 'T1 1/3 + T2 2/3'})
                    </span>
                  </span>
                  <span>Bấm tiêu chí để xem nhận xét</span>
                </div>

                <div className="grid grid-cols-1 gap-1.5 @[460px]/rubric:grid-cols-2">
                  {criteriaList.map((item) => {
                    const isOpen = activeCriterionKey === item.key;
                    return (
                      <React.Fragment key={item.key}>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          title={`${item.title} (${item.shortCode})`}
                          onClick={() => toggleCriterion(item.key)}
                          className={`flex min-h-9 items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition cursor-pointer ${
                            isOpen
                              ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/30 dark:border-emerald-600 dark:bg-emerald-950/40'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`inline-flex h-6 w-8 shrink-0 items-center justify-center rounded-md text-[11px] font-extrabold tabular-nums ${getScoreTone(
                                item.data.score
                              )}`}
                            >
                              {item.data.score.toFixed(1)}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold leading-snug text-slate-900 dark:text-white break-words">
                                {item.title}{' '}
                                <span className="font-medium text-slate-500 dark:text-slate-400">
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
                        {isOpen && (
                          <div className="@[460px]/rubric:hidden">{renderCriterionDetailBox(item)}</div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                {activeCriterion && (
                  <div className="hidden @[460px]/rubric:block">{renderCriterionDetailBox(activeCriterion)}</div>
                )}

                {pacing && <TimePacingCard report={pacing} isEn={false} />}
              </div>
            )}
          </Card>

          {!scoreSummaryCollapsed && previousAttempt && (
            <WritingProgressCompareCard
              previousAttempt={previousAttempt}
              currentTask={taskResult}
              currentOverallBand={overallTestBand}
              currentEssay={submittedEssay}
              partNumber={partNumber}
            />
          )}
        </>
      )}

      {/* 2 & 3. Unified Interactive Band Evolution Slider + Inline Error Highlights */}
      {!isTaskBlank && (
        <BandEvolutionSlider
          partNumber={partNumber}
          currentBand={taskResult.overallBand}
          submittedEssay={submittedEssay}
          inlineIssues={inlineIssues}
          isPremium={usage ? usage.isPremium : true}
          activeRevisionMode={activeRevisionMode}
          activeRevisionTargetBand={activeRevisionTargetBand}
          revisionData={revisionData}
          revisionsCache={revisionsCache}
          loadingRevisionMode={loadingRevisionMode}
          onRequestRevision={onRequestRevision}
          onSelectCachedRevision={onSelectCachedRevision}
          onCloseRevision={onCloseRevision}
        />
      )}

      {/* 4. Optional Task 1 Reference Chart Description (honest when missing — MASTER-031 / MASTER-102) */}
      {partNumber === 1 && (taskResult.imageDescription || hasTask1Image) && (
        taskResult.imageDescription ? (
          <details className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-xs dark:border-slate-800 dark:bg-slate-900/70">
            <summary className="cursor-pointer font-bold text-slate-700 hover:text-emerald-700 dark:text-slate-200 dark:hover:text-emerald-300">
              Mô tả dữ liệu biểu đồ tham chiếu
            </summary>
            <p className="mt-2 text-sm leading-7 text-slate-800 dark:text-slate-200">
              {taskResult.imageDescription}
            </p>
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              Lưu ý: Onie đối chiếu bài viết dựa trên bản mô tả dữ liệu biểu đồ tham chiếu do hệ thống biên soạn.
            </p>
          </details>
        ) : (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-bold">Lưu ý đối chiếu biểu đồ Task 1</p>
            <p className="mt-1 leading-relaxed">
              Đề bài này hiện chưa có mô tả dữ liệu biểu đồ tham chiếu. Điểm Task Achievement mang tính tham khảo dựa trên nội dung bài viết và chưa đối chiếu trực tiếp số liệu trên hình.
            </p>
          </div>
        )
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
