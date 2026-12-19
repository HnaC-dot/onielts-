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
  FileDown,
  Flame,
  Repeat,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { OnieRoastPanel, type OnieRoastPanelHandle } from '@/components/onie-roast-panel';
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
  promptText,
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
  const roastRef = useRef<OnieRoastPanelHandle | null>(null);
  const roastPanelId = `onie-roast-writing-task-${partNumber}`;

  const jumpToRoast = () => {
    roastRef.current?.triggerRoast();
    if (typeof document !== 'undefined') {
      document.getElementById(roastPanelId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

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

  return (
    <div className="@container/rubric space-y-5">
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
              className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary-hover"
            >
              Xem Tiến độ →
            </Link>
          </div>
        </Card>
      ) : scoreSummaryCollapsed ? (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-lg bg-primary px-2.5 py-1 text-xs font-extrabold text-primary-foreground">
              Task {partNumber}: {taskResult.overallBand.toFixed(1)}
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {criteriaList.map((c) => `${c.shortCode} ${c.data.score.toFixed(1)}`).join(' · ')}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/progress"
              className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary-hover"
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
                  <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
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
                      <Badge variant="outline">Điểm AI tham khảo</Badge>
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

                <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                  {!isTaskBlank && submittedEssay.trim().length >= 10 && (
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
                    className="inline-flex h-9 items-center gap-1 rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground hover:bg-primary-hover"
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
              <div className="mt-4 grid grid-cols-1 gap-2.5 @[480px]/rubric:grid-cols-3">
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

            <div className="grid grid-cols-1 gap-2 @[460px]/rubric:grid-cols-2">
              {criteriaList.map((item) => {
                const isOpen = activeCriterionKey === item.key;
                return (
                  <React.Fragment key={item.key}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      title={`${item.title} (${item.shortCode})`}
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
                          <p className="text-xs font-bold leading-snug text-slate-900 dark:text-white break-words">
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
                      <div className="@[460px]/rubric:hidden">{renderCriterionDetailBox(item)}</div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {activeCriterion && (
              <div className="hidden @[460px]/rubric:block">{renderCriterionDetailBox(activeCriterion)}</div>
            )}
          </div>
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

      {/* On-demand Onie Examiner Roast (Writing) */}
      {!isTaskBlank && (
        <OnieRoastPanel
          panelId={roastPanelId}
          actionRef={roastRef}
          skill="writing"
          promptText={promptText || testTitle || `IELTS Writing Task ${partNumber}`}
          answerText={submittedEssay}
          bandScore={taskResult.overallBand}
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
