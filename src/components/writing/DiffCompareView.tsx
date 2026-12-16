'use client';

import React, { useMemo, useState } from 'react';
import { Columns2, Eye, EyeOff, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { computeSideBySideDiff } from '@/lib/writing-diff';
import type { RevisionComparison, RevisionMode } from '@/lib/writing.types';

const MODE_META: Record<
  RevisionMode,
  { title: string; subtitle: string }
> = {
  polished: {
    title: 'Bản sửa lỗi diễn đạt',
    subtitle: 'Sửa lỗi ngữ pháp, chính tả và độ chính xác diễn đạt',
  },
  naturalness: {
    title: 'Bản viết lại tự nhiên',
    subtitle: 'Viết lại tự nhiên, mượt mà theo văn phong bản xứ',
  },
  enhanced: {
    title: 'Bản nâng cấp bài viết',
    subtitle: 'Nâng cấp từ vựng học thuật & cấu trúc câu theo band mục tiêu',
  },
};

export interface DiffCompareViewProps {
  comparison: RevisionComparison;
  onClose?: () => void;
}

export function DiffCompareView({ comparison, onClose }: DiffCompareViewProps) {
  const [highlightDiff, setHighlightDiff] = useState(true);
  const [sideBySide, setSideBySide] = useState(false);

  const { originalSegments, revisedSegments } = useMemo(
    () => computeSideBySideDiff(comparison.originalText, comparison.revisedText),
    [comparison.originalText, comparison.revisedText]
  );

  const meta = MODE_META[comparison.mode];
  const targetBandLabel =
    typeof comparison.targetBand === 'number' && comparison.mode !== 'polished'
      ? comparison.targetBand.toFixed(1)
      : null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
      {/* Header + Highlight Differences Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Columns2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              {meta.title}
            </h4>
            {targetBandLabel && (
              <Badge variant="default">Mục tiêu Band {targetBandLabel}</Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {targetBandLabel
              ? `Nâng cấp bài viết phù hợp với mức Band ${targetBandLabel}`
              : meta.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSideBySide((v) => !v)}
            className="hidden xl:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
          >
            <Columns2 className="h-3.5 w-3.5" />
            {sideBySide ? 'Xếp dọc' : '2 cột'}
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={highlightDiff}
            onClick={() => setHighlightDiff((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              highlightDiff
                ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {highlightDiff ? (
              <Eye className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )}
            Tô màu chỗ sửa
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng khung so sánh"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Legend when Highlight is ON */}
      {highlightDiff && (
        <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 bg-slate-50/80 px-4 py-2 text-[11px] font-semibold text-slate-600 dark:border-slate-800/80 dark:bg-slate-950/50 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="rounded bg-red-100 px-1.5 py-0.5 text-red-700 line-through dark:bg-red-950/70 dark:text-red-300">
              Từ bị xóa / thay thế
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
              Từ được thêm / nâng cấp
            </span>
          </span>
        </div>
      )}

      {/* Stacked by default inside split pane to prevent narrow 220px columns; optional 2-column on xl+ */}
      <div
        className={`grid divide-y divide-slate-200 dark:divide-slate-800 ${
          sideBySide ? 'xl:grid-cols-2 xl:divide-x xl:divide-y-0' : 'grid-cols-1'
        }`}
      >
        {/* Original Column */}
        <div className="flex flex-col p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Bài gốc
            </span>
            <Badge variant="secondary">{comparison.originalWordCount} từ</Badge>
          </div>
          <div className="whitespace-pre-wrap text-sm leading-7 text-slate-800 dark:text-slate-200">
            {highlightDiff
              ? originalSegments.map((seg, idx) =>
                  seg.type === 'removed' ? (
                    <del
                      key={idx}
                      className="rounded bg-red-100 px-0.5 text-red-700 decoration-red-500 dark:bg-red-950/70 dark:text-red-300"
                    >
                      {seg.text}
                    </del>
                  ) : (
                    <React.Fragment key={idx}>{seg.text}</React.Fragment>
                  )
                )
              : comparison.originalText}
          </div>
        </div>

        {/* Revised Column */}
        <div className="flex flex-col bg-emerald-50/15 p-4 dark:bg-emerald-950/10">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              Bài đã sửa
            </span>
            <Badge variant="default">{comparison.revisedWordCount} từ</Badge>
          </div>
          <div className="whitespace-pre-wrap text-sm leading-7 text-slate-900 dark:text-slate-100">
            {highlightDiff
              ? revisedSegments.map((seg, idx) =>
                  seg.type === 'added' ? (
                    <ins
                      key={idx}
                      className="rounded bg-emerald-100 px-0.5 font-medium text-emerald-900 no-underline dark:bg-emerald-900/80 dark:text-emerald-100"
                    >
                      {seg.text}
                    </ins>
                  ) : (
                    <React.Fragment key={idx}>{seg.text}</React.Fragment>
                  )
                )
              : comparison.revisedText}
          </div>
        </div>
      </div>
    </div>
  );
}
