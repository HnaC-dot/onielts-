'use client';

import React, { useMemo, useState } from 'react';
import {
  Columns2,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Sparkles,
  Square,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { computeSideBySideDiff } from '@/lib/writing-diff';
import {
  speakTextWithVoice,
  stopBrowserSpeech,
} from '@/lib/speaking-service';
import type {
  SpeechRevisionComparison,
  SpeechRevisionMode,
} from '@/lib/speaking.types';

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

export interface SpeechDiffCompareProps {
  currentBand: number;
  activeMode: SpeechRevisionMode | null;
  activeTargetBand?: number | null;
  comparison: SpeechRevisionComparison | null;
  loadingMode: SpeechRevisionMode | null;
  onRequestMode: (mode: SpeechRevisionMode, targetBand?: number) => void;
  onClose: () => void;
}

export function SpeechDiffCompare({
  currentBand,
  activeMode,
  activeTargetBand = null,
  comparison,
  loadingMode,
  onRequestMode,
  onClose,
}: SpeechDiffCompareProps) {
  const [highlightDiff, setHighlightDiff] = useState(true);
  const [playingVoice, setPlayingVoice] = useState<'female' | null>(null);
  const [downloadingVoice, setDownloadingVoice] = useState<'female' | null>(
    null
  );

  const bandSuggestion = useMemo(
    () => getSuggestedTargetBands(currentBand),
    [currentBand]
  );
  const [selectedMode, setSelectedMode] = useState<SpeechRevisionMode>('naturalness');
  const [selectedTargetBand, setSelectedTargetBand] = useState<number>(
    bandSuggestion.recommended
  );
  const currentRoundedBand = Math.round(currentBand * 2) / 2;
  const effectiveTargetBand =
    selectedTargetBand > currentRoundedBand
      ? selectedTargetBand
      : bandSuggestion.recommended;

  const diff = useMemo(() => {
    if (!comparison) return null;
    return computeSideBySideDiff(comparison.originalText, comparison.revisedText);
  }, [comparison]);

  const handlePlay = () => {
    if (!comparison) return;
    if (playingVoice === 'female') {
      stopBrowserSpeech();
      setPlayingVoice(null);
      return;
    }
    setPlayingVoice('female');
    speakTextWithVoice(comparison.revisedText, 'female', () => {
      setPlayingVoice(null);
    });
  };

  const handleDownload = () => {
    if (!comparison?.femaleAudioUrl) return;
    setDownloadingVoice('female');
    try {
      const a = document.createElement('a');
      a.href = comparison.femaleAudioUrl;
      a.download = `speaking-q${comparison.questionNumber}-${comparison.mode}-female.mp3`;
      a.click();
    } finally {
      setDownloadingVoice(null);
    }
  };

  const actions: {
    mode: SpeechRevisionMode;
    shortLabel: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      mode: 'naturalness',
      shortLabel: 'Naturalness',
      desc: 'Diễn đạt tự nhiên, mượt mà, giữ nguyên ý gốc theo band mục tiêu',
      icon: Sparkles,
    },
    {
      mode: 'enhanced',
      shortLabel: 'Enhance',
      desc: 'Nâng cấp từ vựng nói & cấu trúc câu theo band mục tiêu',
      icon: Zap,
    },
  ];

  const isViewingCurrent =
    activeMode === selectedMode && activeTargetBand === effectiveTargetBand;
  const isLoadingCurrent = loadingMode === selectedMode;
  const comparisonTargetBandLabel =
    typeof comparison?.targetBand === 'number'
      ? comparison.targetBand.toFixed(1)
      : null;

  return (
    <div className="space-y-2.5">
      {/* Compact Revision Toolbar + Manual Target Band Selector */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-white">
            Nâng cấp bài nói
          </h4>

          <div className="flex flex-wrap items-center gap-1">
            {actions.map((action) => {
              const Icon = action.icon;
              const isSelected = selectedMode === action.mode;
              return (
                <button
                  key={action.mode}
                  type="button"
                  title={action.desc}
                  onClick={() => setSelectedMode(action.mode)}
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
          {actions.find((a) => a.mode === selectedMode)?.desc}
        </p>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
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

          <button
            type="button"
            disabled={Boolean(loadingMode)}
            onClick={() => onRequestMode(selectedMode, effectiveTargetBand)}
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
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                <span>Nâng lên Band {effectiveTargetBand.toFixed(1)}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Loading Indicator */}
      {loadingMode && (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-7 text-sm font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          Đang tạo bản nâng cấp bài nói...
        </div>
      )}

      {/* 2-Column Comparison View */}
      {!loadingMode && comparison && diff && activeMode && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <Columns2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                {comparison.mode === 'naturalness'
                  ? 'Improved Naturalness'
                  : 'Enhanced Speech'}
              </span>
              {comparisonTargetBandLabel && (
                <Badge variant="default">Mục tiêu Band {comparisonTargetBandLabel}</Badge>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={highlightDiff}
                onClick={() => setHighlightDiff((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  highlightDiff
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {highlightDiff ? (
                  <Eye className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                Highlight Differences
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng khung so sánh"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid divide-y divide-slate-200 md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-slate-800">
            {/* Left: Original Speech */}
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  Original Speech
                </span>
                <Badge variant="secondary">{comparison.originalWordCount} từ</Badge>
              </div>
              <div className="whitespace-pre-wrap text-sm leading-7 text-slate-800 dark:text-slate-200">
                {highlightDiff
                  ? diff.originalSegments.map((seg, idx) =>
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

            {/* Right: Improved / Enhanced Speech + Audio Playback */}
            <div className="bg-emerald-50/15 p-4 space-y-3 dark:bg-emerald-950/10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  {comparison.mode === 'naturalness'
                    ? 'Improved Speech'
                    : 'Enhanced Speech'}
                </span>
                <Badge variant="default">{comparison.revisedWordCount} từ</Badge>
              </div>

              <div className="whitespace-pre-wrap text-sm leading-7 text-slate-900 dark:text-slate-100">
                {highlightDiff
                  ? diff.revisedSegments.map((seg, idx) =>
                      seg.type === 'added' ? (
                        <ins
                          key={idx}
                          className="rounded bg-emerald-100 px-0.5 font-medium text-emerald-900 no-underline dark:bg-emerald-950/90 dark:text-emerald-200"
                        >
                          {seg.text}
                        </ins>
                      ) : (
                        <React.Fragment key={idx}>{seg.text}</React.Fragment>
                      )
                    )
                  : comparison.revisedText}
              </div>

              {/* Neural Female Audio Playback */}
              <div className="flex flex-wrap gap-1.5 border-t border-emerald-200/60 pt-3 dark:border-emerald-900/50">
                <Button
                  type="button"
                  size="sm"
                  variant={playingVoice === 'female' ? 'default' : 'outline'}
                  onClick={handlePlay}
                >
                  {playingVoice === 'female' ? (
                    <Square className="h-3 w-3 fill-current" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                  {playingVoice === 'female' ? 'Dừng' : 'Nghe giọng nữ'}
                </Button>
                {comparison.femaleAudioUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={downloadingVoice === 'female'}
                    onClick={handleDownload}
                  >
                    {downloadingVoice === 'female' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    Tải audio
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
