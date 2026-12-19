'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Columns2,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  Zap,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { copyTextToClipboard } from '@/lib/clipboard';
import { computeInlineTrackChanges, countWords } from '@/lib/writing-diff';
import type { WritingInlineIssue } from '@/lib/writing-inline-issues';
import {
  buildBandEvolutionStops,
  getRevisionCacheKey,
  summarizeRevisionDelta,
  type BandEvolutionStop,
} from '@/lib/writing-band-slider';
import type { RevisionComparison, RevisionMode } from '@/lib/writing.types';
import { DiffCompareView } from './DiffCompareView';

export interface BandEvolutionSliderProps {
  partNumber: 1 | 2;
  currentBand: number;
  submittedEssay: string;
  inlineIssues: WritingInlineIssue[];
  isPremium?: boolean;
  activeRevisionMode: RevisionMode | null;
  activeRevisionTargetBand?: number | null;
  revisionData: RevisionComparison | null;
  revisionsCache?: Partial<Record<string, RevisionComparison>>;
  loadingRevisionMode: RevisionMode | null;
  onRequestRevision: (mode: RevisionMode, targetBand?: number) => void;
  onSelectCachedRevision?: (mode: RevisionMode, targetBand?: number) => void;
  onCloseRevision: () => void;
}

const CUSTOM_BAND_OPTIONS = [5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0];

function getStopIcon(kind: BandEvolutionStop['kind']) {
  if (kind === 'polished') return Wand2;
  if (kind === 'naturalness') return Sparkles;
  if (kind === 'enhanced') return Zap;
  return SlidersHorizontal;
}

export function BandEvolutionSlider({
  partNumber,
  currentBand,
  submittedEssay,
  inlineIssues,
  isPremium = true,
  activeRevisionMode,
  activeRevisionTargetBand = null,
  revisionData,
  revisionsCache = {},
  loadingRevisionMode,
  onRequestRevision,
  onSelectCachedRevision,
  onCloseRevision,
}: BandEvolutionSliderProps) {
  const stops = useMemo(() => buildBandEvolutionStops(currentBand), [currentBand]);
  const [sliderIndex, setSliderIndex] = useState<number>(0);
  const [selectedIssueKey, setSelectedIssueKey] = useState<string | null>(null);
  const [highlightDiff, setHighlightDiff] = useState<boolean>(true);
  const [sideBySide, setSideBySide] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [customTargetBand, setCustomTargetBand] = useState<number | null>(null);

  const essayWordCount = useMemo(() => countWords(submittedEssay), [submittedEssay]);
  const hasEssay = essayWordCount >= 10;

  const clampedIndex = Math.max(0, Math.min(stops.length - 1, sliderIndex));
  const activeStop = stops[clampedIndex] ?? stops[0];

  const resolveCachedComparison = (stop: BandEvolutionStop): RevisionComparison | null => {
    if (stop.kind === 'original') return null;
    const bandForStop =
      stop.kind === 'enhanced' && customTargetBand && customTargetBand > currentBand
        ? customTargetBand
        : stop.requestTargetBand;
    const key = getRevisionCacheKey(partNumber, stop.kind, bandForStop);
    if (revisionsCache[key]) return revisionsCache[key];

    if (
      revisionData &&
      activeRevisionMode === stop.kind &&
      (stop.kind === 'polished' ||
        activeRevisionTargetBand === bandForStop ||
        bandForStop === undefined)
    ) {
      return revisionData;
    }
    return null;
  };

  const activeComparison = resolveCachedComparison(activeStop);
  const cachedStopCount = stops.filter(
    (s) => s.kind !== 'original' && Boolean(resolveCachedComparison(s))
  ).length;

  const activeStopBand =
    activeStop.kind === 'enhanced' && customTargetBand && customTargetBand > currentBand
      ? customTargetBand
      : activeStop.band;

  const activeDelta = useMemo(() => {
    if (!activeComparison) return null;
    return summarizeRevisionDelta(activeComparison.originalText, activeComparison.revisedText);
  }, [activeComparison]);

  const trackChangeSegments = useMemo(() => {
    if (!activeComparison) return null;
    return computeInlineTrackChanges(
      activeComparison.originalText,
      activeComparison.revisedText
    );
  }, [activeComparison]);

  const selectedIssue: WritingInlineIssue | null = useMemo(() => {
    if (!selectedIssueKey) return null;
    return (
      inlineIssues.find((issue) => `${issue.start}:${issue.end}` === selectedIssueKey) ?? null
    );
  }, [inlineIssues, selectedIssueKey]);

  const handleSelectStop = (nextIdx: number) => {
    const safeIdx = Math.max(0, Math.min(stops.length - 1, nextIdx));
    setSliderIndex(safeIdx);
    const stop = stops[safeIdx];
    if (!stop || stop.kind === 'original') {
      onCloseRevision();
      return;
    }
    const cached = resolveCachedComparison(stop);
    const band =
      stop.kind === 'enhanced' && customTargetBand && customTargetBand > currentBand
        ? customTargetBand
        : stop.requestTargetBand;
    if (cached && onSelectCachedRevision) {
      onSelectCachedRevision(stop.kind, band);
    }
  };

  const handleTriggerGenerate = (stop: BandEvolutionStop, overrideBand?: number) => {
    if (stop.kind === 'original' || loadingRevisionMode) return;
    const band =
      stop.kind === 'polished'
        ? undefined
        : overrideBand ??
          (stop.kind === 'enhanced' && customTargetBand && customTargetBand > currentBand
            ? customTargetBand
            : stop.requestTargetBand);
    onRequestRevision(stop.kind, band);
  };

  const handleCopyRevised = async () => {
    if (!activeComparison) return;
    const ok = await copyTextToClipboard(activeComparison.revisedText);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const renderHighlightedOriginal = () => {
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

  const fillPercent =
    stops.length > 1 ? Math.round((clampedIndex / (stops.length - 1)) * 100) : 0;
  const isCurrentStopLoading =
    activeStop.kind !== 'original' && loadingRevisionMode === activeStop.kind;

  return (
    <div className="@container/slider space-y-3">
      {/* Interactive Band Evolution Slider Card */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        {/* Slider Control Header */}
        {hasEssay && (
          <div className="border-b border-slate-200 bg-gradient-to-br from-emerald-50/60 via-white to-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-2xs">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-900 dark:text-white">
                      Thanh trượt nâng Band — Task {partNumber}
                    </h3>
                    {!isPremium && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                        <Crown className="h-3 w-3" />
                        Premium
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Kéo thanh trượt để xem chính bài viết của bạn tiến hóa qua từng nấc Band
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <Badge variant={activeStop.kind === 'original' ? 'secondary' : 'default'}>
                  Band {activeStopBand.toFixed(1)} · {activeStop.shortLabel}
                </Badge>
                {cachedStopCount >= 1 && (
                  <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-100/80 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    {cachedStopCount + 1}/{stops.length} nấc sẵn sàng
                  </span>
                )}
              </div>
            </div>

            {/* Tactile Range Input with Emerald Progress Track */}
            <div className="mt-4 px-1">
              <div className="relative flex items-center">
                <div className="pointer-events-none absolute inset-x-0 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-200"
                    style={{ width: `${fillPercent}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={stops.length - 1}
                  step={1}
                  value={clampedIndex}
                  aria-label={`Thanh trượt nâng Band Task ${partNumber}`}
                  aria-valuetext={`${activeStop.shortLabel} — Band ${activeStopBand.toFixed(1)}`}
                  onChange={(e) => handleSelectStop(Number(e.target.value))}
                  className="relative z-10 h-6 w-full cursor-pointer appearance-none bg-transparent accent-emerald-600 focus:outline-none"
                />
              </div>

              {/* Clickable Milestone Pills */}
              <div
                className={`mt-2 grid gap-2 ${
                  stops.length === 2 ? 'grid-cols-2' : 'grid-cols-2 @[520px]/slider:grid-cols-4'
                }`}
              >
                {stops.map((stop) => {
                  const isActive = stop.index === clampedIndex;
                  const isCached =
                    stop.kind === 'original' || Boolean(resolveCachedComparison(stop));
                  const Icon = getStopIcon(stop.kind);
                  const displayBand =
                    stop.kind === 'enhanced' && customTargetBand && customTargetBand > currentBand
                      ? customTargetBand
                      : stop.band;

                  return (
                    <button
                      key={stop.id}
                      type="button"
                      onClick={() => handleSelectStop(stop.index)}
                      aria-pressed={isActive}
                      className={`group flex flex-col items-start rounded-xl border p-2.5 text-left transition cursor-pointer ${
                        isActive
                          ? 'border-emerald-600 bg-emerald-50/90 shadow-2xs ring-1 ring-emerald-500/30 dark:border-emerald-500 dark:bg-emerald-950/60'
                          : 'border-slate-200 bg-white hover:border-emerald-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-emerald-700'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-extrabold tabular-nums ${
                            isActive
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          <Icon className="h-3 w-3 shrink-0" />
                          Band {displayBand.toFixed(1)}
                        </span>
                        {isCached ? (
                          <span
                            title="Đã tải — chuyển tức thì"
                            className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white"
                          >
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        ) : !isPremium ? (
                          <Crown className="h-3.5 w-3.5 text-amber-500" />
                        ) : (
                          <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-700" />
                        )}
                      </div>
                      <span className="mt-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {stop.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Active Stage Viewport */}
        <div className="p-4 sm:p-5">
          {/* STOP 0: Original Essay with Clickable Inline Error Highlights */}
          {activeStop.kind === 'original' && (
            <>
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
                {hasEssay && stops.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleSelectStop(1)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Xem nấc Band {stops[1].band.toFixed(1)} →
                  </button>
                )}
              </div>

              {selectedIssue && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-xs text-rose-950 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-100">
                  <div className="min-w-0 space-y-0.5 break-words">
                    <p className="font-bold break-words">
                      &ldquo;{selectedIssue.text}&rdquo; → {selectedIssue.suggestion}
                    </p>
                    <p className="text-xs text-rose-800 dark:text-rose-300 break-words">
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

              <div className="whitespace-pre-wrap break-words text-[15px] leading-8 text-slate-900 dark:text-slate-100">
                {renderHighlightedOriginal()}
              </div>
            </>
          )}

          {/* STOP 1..3: LOADING */}
          {activeStop.kind !== 'original' && isCurrentStopLoading && (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Onie đang nâng bài viết lên Band {activeStopBand.toFixed(1)}...
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeStop.description}
                </p>
              </div>
            </div>
          )}

          {/* STOP 1..3: UNCACHED CTA (prevents accidental quota burn while scrubbing) */}
          {activeStop.kind !== 'original' && !isCurrentStopLoading && !activeComparison && (
            <div className="rounded-xl border border-dashed border-emerald-300/80 bg-emerald-50/40 p-5 text-center space-y-3 dark:border-emerald-800/70 dark:bg-emerald-950/20">
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {activeStop.title}
                </p>
                <p className="mx-auto max-w-lg text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {activeStop.description}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={Boolean(loadingRevisionMode)}
                  onClick={() => handleTriggerGenerate(activeStop)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-2xs transition hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {activeStop.kind === 'polished'
                    ? 'Tạo bản Sạch lỗi ngay'
                    : `Tạo phiên bản Band ${activeStopBand.toFixed(1)} ngay`}
                </button>

                {activeStop.kind === 'enhanced' && (
                  <select
                    aria-label="Chọn Band mục tiêu khác"
                    value={customTargetBand ? String(customTargetBand) : ''}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val > 0) {
                        setCustomTargetBand(val);
                      }
                    }}
                    className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                  >
                    <option value="">Đổi Band mục tiêu...</option>
                    {CUSTOM_BAND_OPTIONS.filter((b) => b > currentBand || b === 9.0).map(
                      (band) => (
                        <option key={band} value={String(band)}>
                          Band {band.toFixed(1)}
                        </option>
                      )
                    )}
                  </select>
                )}
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Sau khi tạo, bạn có thể kéo thanh trượt qua lại giữa các nấc tức thì mà không tốn thêm lượt.
              </p>
            </div>
          )}

          {/* STOP 1..3: CACHED LIVE MORPH VIEW */}
          {activeStop.kind !== 'original' && !isCurrentStopLoading && activeComparison && (
            <div className="space-y-3">
              {/* Live Delta Summary + View Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    {activeStop.title}
                  </span>
                  {activeDelta && (
                    <>
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                        Đã nâng {activeDelta.changedChunks} cụm
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {activeComparison.revisedWordCount} từ (
                        {activeDelta.wordDelta >= 0 ? `+${activeDelta.wordDelta}` : activeDelta.wordDelta})
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={highlightDiff}
                    onClick={() => setHighlightDiff((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                      highlightDiff
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {highlightDiff ? (
                      <Eye className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5" />
                    )}
                    Tô chỗ sửa
                  </button>
                  <button
                    type="button"
                    onClick={() => setSideBySide((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                      sideBySide
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    <Columns2 className="h-3.5 w-3.5" />
                    {sideBySide ? 'Xem gộp' : 'So sánh gốc'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyRevised}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Đã chép
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Chép bài
                      </>
                    )}
                  </button>
                </div>
              </div>

              {sideBySide ? (
                <DiffCompareView
                  comparison={activeComparison}
                  onClose={() => setSideBySide(false)}
                />
              ) : (
                <div className="space-y-2.5">
                  {highlightDiff && (
                    <div className="flex flex-wrap items-center gap-2.5 rounded-lg bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-950/60 dark:text-slate-400">
                      <span className="rounded bg-rose-100/90 px-1.5 py-0.5 text-rose-700 line-through dark:bg-rose-950/70 dark:text-rose-300">
                        Từ gốc được thay
                      </span>
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                        Nâng cấp ở Band {activeStopBand.toFixed(1)}
                      </span>
                      <span>· Tắt &ldquo;Tô chỗ sửa&rdquo; để xem bản sạch</span>
                    </div>
                  )}
                  <div className="whitespace-pre-wrap text-[15px] leading-8 text-slate-900 dark:text-slate-100">
                    {highlightDiff && trackChangeSegments
                      ? trackChangeSegments.map((seg, idx) =>
                          seg.type === 'removed' ? (
                            <del
                              key={idx}
                              className="box-decoration-clone mr-1 rounded bg-rose-100/90 px-1 py-0.5 text-rose-700 line-through decoration-rose-500/80 dark:bg-rose-950/70 dark:text-rose-300"
                            >
                              {seg.text}
                            </del>
                          ) : seg.type === 'added' ? (
                            <ins
                              key={idx}
                              className="box-decoration-clone rounded bg-emerald-100 px-1 py-0.5 font-medium text-emerald-900 no-underline dark:bg-emerald-950/80 dark:text-emerald-200"
                            >
                              {seg.text}
                            </ins>
                          ) : (
                            <React.Fragment key={idx}>{seg.text}</React.Fragment>
                          )
                        )
                      : activeComparison.revisedText}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
