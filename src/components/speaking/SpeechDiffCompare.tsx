'use client';

import React, { useEffect, useMemo, useState } from 'react';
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
  Square,
  Volume2,
  Wand2,
  Zap,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { copyTextToClipboard } from '@/lib/clipboard';
import {
  computeInlineTrackChanges,
  computeSideBySideDiff,
  countWords,
} from '@/lib/writing-diff';
import {
  buildSpeechEvolutionStops,
  getSpeechRevisionCacheKey,
  summarizeRevisionDelta,
  type SpeechEvolutionStop,
} from '@/lib/writing-band-slider';
import {
  speakTextWithVoice,
  stopBrowserSpeech,
} from '@/lib/speaking-service';
import type {
  SpeechRevisionComparison,
  SpeechRevisionMode,
} from '@/lib/speaking.types';

const CUSTOM_BAND_OPTIONS = [5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0];

function getSpeechStopIcon(kind: SpeechEvolutionStop['kind']) {
  if (kind === 'polished') return Wand2;
  if (kind === 'naturalness') return Sparkles;
  if (kind === 'enhanced') return Zap;
  return SlidersHorizontal;
}

export interface SpeechDiffCompareProps {
  questionNumber?: number;
  currentBand: number;
  originalTranscript?: string;
  polishedTranscript?: string;
  activeMode: SpeechRevisionMode | null;
  activeTargetBand?: number | null;
  comparison: SpeechRevisionComparison | null;
  revisionsCache?: Partial<Record<string, SpeechRevisionComparison>>;
  loadingMode: SpeechRevisionMode | null;
  isFreeUser?: boolean;
  onRequestMode: (mode: SpeechRevisionMode, targetBand?: number) => void;
  onSelectCachedMode?: (mode: SpeechRevisionMode, targetBand?: number) => void;
  onClose: () => void;
}

export function SpeechDiffCompare({
  questionNumber = 1,
  currentBand,
  originalTranscript = '',
  polishedTranscript = '',
  activeMode,
  activeTargetBand = null,
  comparison,
  revisionsCache = {},
  loadingMode,
  isFreeUser = false,
  onRequestMode,
  onSelectCachedMode,
  onClose,
}: SpeechDiffCompareProps) {
  const cleanOriginal = originalTranscript.trim() || comparison?.originalText?.trim() || '';
  const cleanPolished = polishedTranscript.trim();
  const hasPolished =
    cleanPolished.length > 0 &&
    cleanPolished.toLowerCase() !== cleanOriginal.toLowerCase();

  const stops = useMemo(
    () => buildSpeechEvolutionStops(currentBand, hasPolished),
    [currentBand, hasPolished]
  );

  const [sliderIndex, setSliderIndex] = useState<number>(0);
  const [highlightDiff, setHighlightDiff] = useState<boolean>(true);
  const [sideBySide, setSideBySide] = useState<boolean>(false);
  const [playingVoice, setPlayingVoice] = useState<'female' | 'male' | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [customTargetBand, setCustomTargetBand] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      stopBrowserSpeech();
    };
  }, []);

  const clampedIndex = Math.max(0, Math.min(stops.length - 1, sliderIndex));
  const activeStop = stops[clampedIndex] ?? stops[0];

  const resolveStopComparison = (
    stop: SpeechEvolutionStop
  ): SpeechRevisionComparison | null => {
    if (stop.kind === 'original') return null;
    if (stop.kind === 'polished') {
      if (!cleanPolished) return null;
      return {
        questionNumber,
        mode: 'naturalness',
        targetBand: stop.band,
        originalText: cleanOriginal,
        revisedText: cleanPolished,
        originalWordCount: countWords(cleanOriginal),
        revisedWordCount: countWords(cleanPolished),
        maleAudioUrl: null,
        femaleAudioUrl: null,
      };
    }

    const bandForStop =
      stop.kind === 'enhanced' && customTargetBand && customTargetBand > currentBand
        ? customTargetBand
        : stop.requestTargetBand;
    const key = getSpeechRevisionCacheKey(questionNumber, stop.kind, bandForStop);
    if (revisionsCache[key]) return revisionsCache[key] ?? null;

    if (
      comparison &&
      activeMode === stop.kind &&
      (activeTargetBand === bandForStop || bandForStop === undefined)
    ) {
      return comparison;
    }
    return null;
  };

  const activeComparison = resolveStopComparison(activeStop);
  const readyStopCount = stops.filter(
    (s) => s.kind === 'original' || Boolean(resolveStopComparison(s))
  ).length;

  const activeStopBand =
    activeStop.kind === 'enhanced' && customTargetBand && customTargetBand > currentBand
      ? customTargetBand
      : activeStop.band;

  const diff = useMemo(() => {
    if (!activeComparison) return null;
    return computeSideBySideDiff(
      activeComparison.originalText,
      activeComparison.revisedText,
      { ignoreCaseAndPunctuation: true }
    );
  }, [activeComparison]);

  const trackChangeSegments = useMemo(() => {
    if (!activeComparison) return null;
    return computeInlineTrackChanges(
      activeComparison.originalText,
      activeComparison.revisedText,
      { ignoreCaseAndPunctuation: true }
    );
  }, [activeComparison]);

  const activeDelta = useMemo(() => {
    if (!activeComparison) return null;
    return summarizeRevisionDelta(
      activeComparison.originalText,
      activeComparison.revisedText,
      { ignoreCaseAndPunctuation: true }
    );
  }, [activeComparison]);

  const stopAudio = () => {
    stopBrowserSpeech();
    setPlayingVoice(null);
  };

  const handleSelectStop = (nextIdx: number) => {
    stopAudio();
    const safeIdx = Math.max(0, Math.min(stops.length - 1, nextIdx));
    setSliderIndex(safeIdx);
    const stop = stops[safeIdx];
    if (!stop || stop.kind === 'original' || stop.kind === 'polished') {
      onClose();
      return;
    }
    const cached = resolveStopComparison(stop);
    const band =
      stop.kind === 'enhanced' && customTargetBand && customTargetBand > currentBand
        ? customTargetBand
        : stop.requestTargetBand;
    if (cached && onSelectCachedMode) {
      onSelectCachedMode(stop.kind, band);
    }
  };

  const handleTriggerGenerate = (stop: SpeechEvolutionStop) => {
    if (stop.kind === 'original' || stop.kind === 'polished' || loadingMode) return;
    const band =
      stop.kind === 'enhanced' && customTargetBand && customTargetBand > currentBand
        ? customTargetBand
        : stop.requestTargetBand;
    onRequestMode(stop.kind, band);
  };

  const handlePlayVoice = (text: string, voice: 'female' | 'male') => {
    if (!text.trim()) return;
    if (playingVoice === voice) {
      stopAudio();
      return;
    }
    stopBrowserSpeech();
    setPlayingVoice(voice);
    speakTextWithVoice(text, voice, () => {
      setPlayingVoice(null);
    });
  };

  const handleCopyText = async (text: string) => {
    if (!text.trim()) return;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const fillPercent =
    stops.length > 1 ? Math.round((clampedIndex / (stops.length - 1)) * 100) : 0;
  const isCurrentStopLoading =
    (activeStop.kind === 'naturalness' || activeStop.kind === 'enhanced') &&
    loadingMode === activeStop.kind;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
      {/* Interactive Speaking Band Evolution Header */}
      <div className="border-b border-slate-200 bg-gradient-to-br from-emerald-50/60 via-white to-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-2xs">
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-900 dark:text-white">
                  Thanh trượt nâng Band bài nói
                </h4>
                {isFreeUser && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                    <Crown className="h-3 w-3" />
                    Nấc 2–3 Premium
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Kéo qua từng nấc Band và nghe giọng bản xứ đọc chính câu trả lời của bạn để nhại theo
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <Badge variant={activeStop.kind === 'original' ? 'secondary' : 'default'}>
              Band {activeStopBand.toFixed(1)} · {activeStop.shortLabel}
            </Badge>
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-100/80 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              {readyStopCount}/{stops.length} nấc sẵn sàng
            </span>
          </div>
        </div>

        {/* Range Slider */}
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
              aria-label="Thanh trượt nâng Band bài nói Speaking"
              aria-valuetext={`${activeStop.shortLabel} — Band ${activeStopBand.toFixed(1)}`}
              onChange={(e) => handleSelectStop(Number(e.target.value))}
              className="relative z-10 h-6 w-full cursor-pointer appearance-none bg-transparent accent-emerald-600 focus:outline-none"
            />
          </div>

          {/* Clickable Milestone Pills */}
          <div
            className={`mt-2 grid gap-2 ${
              stops.length === 2
                ? 'grid-cols-2'
                : stops.length === 3
                ? 'grid-cols-3'
                : 'grid-cols-2 sm:grid-cols-4'
            }`}
          >
            {stops.map((stop) => {
              const isActive = stop.index === clampedIndex;
              const isReady =
                stop.kind === 'original' || Boolean(resolveStopComparison(stop));
              const isLockedForFree =
                isFreeUser && (stop.kind === 'naturalness' || stop.kind === 'enhanced') && !isReady;
              const Icon = getSpeechStopIcon(stop.kind);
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
                  className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition cursor-pointer ${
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
                    {isReady ? (
                      <span
                        title="Đã sẵn sàng — chuyển tức thì"
                        className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white"
                      >
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    ) : isLockedForFree ? (
                      <Crown className="h-3.5 w-3.5 text-amber-500" />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-700" />
                    )}
                  </div>
                  <span className="mt-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {stop.shortLabel}
                    {stop.kind === 'polished' && (
                      <span className="ml-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        · Free
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Active Stage Viewport */}
      <div className="p-4 sm:p-5">
        {/* STOP 0: Original Spoken Transcript */}
        {activeStop.kind === 'original' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-bold text-slate-900 dark:text-white">
                  Bài bạn vừa nói
                </span>
                <span>·</span>
                <span>{countWords(cleanOriginal)} từ</span>
              </div>
              {stops.length > 1 && (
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

            <p className="whitespace-pre-wrap text-sm leading-7 text-slate-800 dark:text-slate-200">
              {cleanOriginal || (
                <span className="italic text-slate-400">
                  Chưa có transcript bài nói cho câu hỏi này.
                </span>
              )}
            </p>
          </div>
        )}

        {/* LOADING STATE */}
        {activeStop.kind !== 'original' && isCurrentStopLoading && (
          <div className="flex flex-col items-center justify-center gap-3 py-9 text-center">
            <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Onie đang nâng cấp bài nói lên Band {activeStopBand.toFixed(1)}...
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeStop.description}
              </p>
            </div>
          </div>
        )}

        {/* UNCACHED STOP CTA */}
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
                disabled={Boolean(loadingMode)}
                onClick={() => handleTriggerGenerate(activeStop)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-2xs transition hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Tạo bài nói Band {activeStopBand.toFixed(1)} ngay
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
              Sau khi tạo, bạn có thể kéo thanh trượt qua lại &amp; bấm nghe giọng bản xứ đọc mẫu tức thì.
            </p>
          </div>
        )}

        {/* READY STOP: Live Diff Morph + Female/Male TTS Playback + Side-by-Side Toggle */}
        {activeStop.kind !== 'original' && !isCurrentStopLoading && activeComparison && diff && (
          <div className="space-y-3">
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
                  onClick={() => void handleCopyText(activeComparison.revisedText)}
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
                      Chép
                    </>
                  )}
                </button>
              </div>
            </div>

            {sideBySide ? (
              <div className="grid divide-y divide-slate-200 rounded-xl border border-slate-200 lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-slate-800 dark:border-slate-800 overflow-hidden">
                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                      Bài nói gốc
                    </span>
                    <Badge variant="secondary">{activeComparison.originalWordCount} từ</Badge>
                  </div>
                  <div className="whitespace-pre-wrap text-sm leading-7 text-slate-800 dark:text-slate-200">
                    {highlightDiff
                      ? diff.originalSegments.map((seg, idx) =>
                          seg.type === 'removed' ? (
                            <del
                              key={idx}
                              className="box-decoration-clone rounded bg-red-100 px-1 py-0.5 text-red-700 decoration-red-500 dark:bg-red-950/70 dark:text-red-300"
                            >
                              {seg.text}
                            </del>
                          ) : (
                            <React.Fragment key={idx}>{seg.text}</React.Fragment>
                          )
                        )
                      : activeComparison.originalText}
                  </div>
                </div>
                <div className="bg-emerald-50/15 p-4 space-y-2 dark:bg-emerald-950/10">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                      Band {activeStopBand.toFixed(1)} · {activeStop.shortLabel}
                    </span>
                    <Badge variant="default">{activeComparison.revisedWordCount} từ</Badge>
                  </div>
                  <div className="whitespace-pre-wrap text-sm leading-7 text-slate-900 dark:text-slate-100">
                    {highlightDiff
                      ? diff.revisedSegments.map((seg, idx) =>
                          seg.type === 'added' ? (
                            <ins
                              key={idx}
                              className="box-decoration-clone rounded bg-emerald-100 px-1 py-0.5 font-medium text-emerald-900 no-underline dark:bg-emerald-900/70 dark:text-emerald-100"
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
              </div>
            ) : (
              <div className="space-y-2">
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
                <div className="whitespace-pre-wrap text-sm leading-7 text-slate-900 dark:text-slate-100">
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

            {/* Native Audio Shadowing Playback (Female & Male voices) */}
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <Button
                type="button"
                size="sm"
                variant={playingVoice === 'female' ? 'default' : 'outline'}
                onClick={() => handlePlayVoice(activeComparison.revisedText, 'female')}
              >
                {playingVoice === 'female' ? (
                  <Square className="h-3 w-3 fill-current" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
                {playingVoice === 'female' ? 'Dừng đọc' : 'Nghe giọng Nữ'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={playingVoice === 'male' ? 'default' : 'outline'}
                onClick={() => handlePlayVoice(activeComparison.revisedText, 'male')}
              >
                {playingVoice === 'male' ? (
                  <Square className="h-3 w-3 fill-current" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
                {playingVoice === 'male' ? 'Dừng đọc' : 'Nghe giọng Nam'}
              </Button>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Nghe và nói nhại theo (Shadowing) để nhớ luôn cách diễn đạt Band {activeStopBand.toFixed(1)}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
