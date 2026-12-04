'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  FileDown,
  Image as ImageIcon,
  Loader2,
  Repeat,
  Sparkles,
  Wand2,
  Zap,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DiffCompareView } from './DiffCompareView';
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
  activeRevisionMode: RevisionMode | null;
  revisionData: RevisionComparison | null;
  loadingRevisionMode: RevisionMode | null;
  onRequestRevision: (mode: RevisionMode) => void;
  onCloseRevision: () => void;
  onExportDocx: () => void;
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

export function BandScorePanel({
  partNumber,
  taskResult,
  overallTestBand,
  activeRevisionMode,
  revisionData,
  loadingRevisionMode,
  onRequestRevision,
  onCloseRevision,
  onExportDocx,
}: BandScorePanelProps) {
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({
    taskResponse: true,
    coherenceCohesion: false,
    lexicalResource: false,
    grammaticalRangeAccuracy: false,
  });

  const toggleCriterion = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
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

  const revisionActions: {
    mode: RevisionMode;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      mode: 'polished',
      label: 'Show Polished Writing',
      desc: 'Sửa lỗi ngữ pháp & diễn đạt',
      icon: Wand2,
    },
    {
      mode: 'naturalness',
      label: 'Improve Naturalness',
      desc: 'Viết lại tự nhiên hơn',
      icon: Sparkles,
    },
    {
      mode: 'enhanced',
      label: 'Enhance Answer',
      desc: 'Nâng cấp từ vựng & cấu trúc',
      icon: Zap,
    },
  ];

  return (
    <div className="space-y-5">
      {/* 1. BandScoreCard */}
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
                    Overall Band Score: {overallTestBand.toFixed(1)}
                  </h2>
                  <Badge variant="default">Band +/- 0.5</Badge>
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

      {/* 2. 4 IELTS Criteria Accordion */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Bảng điểm 4 tiêu chí IELTS — Part {partNumber}
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Bấm từng tiêu chí để xem chi tiết
          </span>
        </div>

        <div className="space-y-2">
          {criteriaList.map((item) => {
            const isOpen = Boolean(expandedKeys[item.key]);
            return (
              <div
                key={item.key}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleCriterion(item.key)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`inline-flex h-8 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold tabular-nums ${getScoreTone(
                        item.data.score
                      )}`}
                    >
                      {item.data.score.toFixed(1)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </p>
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Tiêu chí {item.shortCode}
                      </p>
                    </div>
                  </div>

                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isOpen && (
                  <div className="space-y-3 border-t border-slate-100 px-4 py-3.5 text-sm dark:border-slate-800">
                    <p className="leading-relaxed text-slate-700 dark:text-slate-300">
                      {item.data.comment}
                    </p>

                    {item.data.strengths && item.data.strengths.length > 0 && (
                      <div className="rounded-xl bg-emerald-50/60 p-3 dark:bg-emerald-950/30">
                        <p className="mb-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                          Điểm mạnh
                        </p>
                        <ul className="space-y-1 text-xs leading-relaxed text-emerald-950 dark:text-emerald-200">
                          {item.data.strengths.map((s, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                              <span>{s}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {item.data.improvements && item.data.improvements.length > 0 && (
                      <div className="rounded-xl bg-amber-50/70 p-3 dark:bg-amber-950/30">
                        <p className="mb-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                          Gợi ý cải thiện
                        </p>
                        <ul className="space-y-1 text-xs leading-relaxed text-amber-950 dark:text-amber-200">
                          {item.data.improvements.map((imp, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                              <span>{imp}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Brief Image Description (Part 1 Only) */}
      {partNumber === 1 && taskResult.imageDescription && (
        <div className="rounded-2xl border border-sky-200/80 bg-sky-50/50 p-4 dark:border-sky-900/60 dark:bg-sky-950/25">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-sky-800 dark:text-sky-300">
            <ImageIcon className="h-4 w-4" />
            Brief Image Description
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            {taskResult.imageDescription}
          </p>
          <p className="mt-2 text-[11px] italic text-slate-500 dark:text-slate-400">
            Lưu ý: Đây là mô tả dữ liệu biểu đồ mang tính tham khảo mà hệ thống dùng làm căn cứ
            chấm tiêu chí Task Achievement.
          </p>
        </div>
      )}

      {/* 4. Essay Revision & Upgrade Tools */}
      <div className="space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Công cụ sửa &amp; nâng cấp bài viết — Part {partNumber}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Chọn một chế độ để so sánh trực quan 2 cột giữa bài gốc và bản sửa.
          </p>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3">
          {revisionActions.map((action) => {
            const Icon = action.icon;
            const isActive = activeRevisionMode === action.mode;
            const isLoading = loadingRevisionMode === action.mode;
            return (
              <button
                key={action.mode}
                type="button"
                disabled={Boolean(loadingRevisionMode)}
                onClick={() => onRequestRevision(action.mode)}
                className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition cursor-pointer disabled:opacity-60 ${
                  isActive
                    ? 'border-emerald-600 bg-emerald-50/80 ring-1 ring-emerald-500/40 dark:border-emerald-500 dark:bg-emerald-950/50'
                    : 'border-slate-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/30 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${
                      isActive
                        ? 'bg-emerald-600 text-white'
                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                    }`}
                  >
                    {isLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Icon className="h-4 w-4" />
                    )}
                  </span>
                  {isActive && (
                    <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      Đang mở
                    </span>
                  )}
                </div>
                <p className="mt-2.5 text-xs font-bold text-slate-900 dark:text-white">
                  {action.label}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                  {action.desc}
                </p>
              </button>
            );
          })}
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
    </div>
  );
}
