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
  synthesizeSpeechAudio,
} from '@/lib/speaking-service';
import type {
  SpeechRevisionComparison,
  SpeechRevisionMode,
} from '@/lib/speaking.types';

export interface SpeechDiffCompareProps {
  activeMode: SpeechRevisionMode | null;
  comparison: SpeechRevisionComparison | null;
  loadingMode: SpeechRevisionMode | null;
  onRequestMode: (mode: SpeechRevisionMode) => void;
  onClose: () => void;
}

export function SpeechDiffCompare({
  activeMode,
  comparison,
  loadingMode,
  onRequestMode,
  onClose,
}: SpeechDiffCompareProps) {
  const [highlightDiff, setHighlightDiff] = useState(true);
  const [playingVoice, setPlayingVoice] = useState<'male' | 'female' | null>(null);
  const [downloadingVoice, setDownloadingVoice] = useState<'male' | 'female' | null>(
    null
  );

  const diff = useMemo(() => {
    if (!comparison) return null;
    return computeSideBySideDiff(comparison.originalText, comparison.revisedText);
  }, [comparison]);

  const handlePlay = (voice: 'male' | 'female') => {
    if (!comparison) return;
    if (playingVoice === voice) {
      stopBrowserSpeech();
      setPlayingVoice(null);
      return;
    }
    setPlayingVoice(voice);
    speakTextWithVoice(comparison.revisedText, voice, () => {
      setPlayingVoice(null);
    });
  };

  const handleDownload = async (voice: 'male' | 'female') => {
    if (!comparison || downloadingVoice) return;
    setDownloadingVoice(voice);
    try {
      const presetUrl =
        voice === 'male' ? comparison.maleAudioUrl : comparison.femaleAudioUrl;
      if (presetUrl) {
        const a = document.createElement('a');
        a.href = presetUrl;
        a.download = `speaking-q${comparison.questionNumber}-${comparison.mode}-${voice}.mp3`;
        a.click();
      } else {
        const { audioUrl, filename } = await synthesizeSpeechAudio(
          comparison.revisedText,
          voice
        );
        const a = document.createElement('a');
        a.href = audioUrl;
        a.download = `speaking-q${comparison.questionNumber}-${comparison.mode}-${filename}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(audioUrl), 1000);
      }
    } finally {
      setDownloadingVoice(null);
    }
  };

  const actions: {
    mode: SpeechRevisionMode;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      mode: 'naturalness',
      label: 'Improve Naturalness',
      desc: 'Diễn đạt tự nhiên, mượt mà như người bản xứ',
      icon: Sparkles,
    },
    {
      mode: 'enhanced',
      label: 'Enhance Speech',
      desc: 'Nâng cấp từ vựng & cấu trúc lên Band 8.0+',
      icon: Zap,
    },
  ];

  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
          Công cụ nâng cấp bài nói
        </h4>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          So sánh bài nói gốc với phiên bản tự nhiên hơn hoặc nâng cấp lên Band cao kèm audio mẫu.
        </p>
      </div>

      {/* 2 Action Buttons */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        {actions.map((action) => {
          const Icon = action.icon;
          const isActive = activeMode === action.mode;
          const isLoading = loadingMode === action.mode;
          return (
            <button
              key={action.mode}
              type="button"
              disabled={Boolean(loadingMode)}
              onClick={() => onRequestMode(action.mode)}
              className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition cursor-pointer disabled:opacity-60 ${
                isActive
                  ? 'border-emerald-600 bg-emerald-50/80 ring-1 ring-emerald-500/40 dark:border-emerald-500 dark:bg-emerald-950/50'
                  : 'border-slate-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/30 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700'
              }`}
            >
              <span
                className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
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
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                  {action.label}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                  {action.desc}
                </p>
              </div>
            </button>
          );
        })}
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
            <div className="flex items-center gap-2">
              <Columns2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                {comparison.mode === 'naturalness'
                  ? 'Improved Naturalness'
                  : 'Enhanced Speech (Band 8.0+)'}
              </span>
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

            {/* Right: Improved / Enhanced Speech + 4 Audio Buttons */}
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

              {/* 4 Audio Buttons: Play Male, Play Female, Download Male, Download Female */}
              <div className="flex flex-wrap gap-1.5 border-t border-emerald-200/60 pt-3 dark:border-emerald-900/50">
                <Button
                  type="button"
                  size="sm"
                  variant={playingVoice === 'male' ? 'default' : 'outline'}
                  onClick={() => handlePlay('male')}
                >
                  {playingVoice === 'male' ? (
                    <Square className="h-3 w-3 fill-current" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                  Play Male
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={playingVoice === 'female' ? 'default' : 'outline'}
                  onClick={() => handlePlay('female')}
                >
                  {playingVoice === 'female' ? (
                    <Square className="h-3 w-3 fill-current" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                  Play Female
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={downloadingVoice === 'male'}
                  onClick={() => void handleDownload('male')}
                >
                  {downloadingVoice === 'male' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Download Male
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={downloadingVoice === 'female'}
                  onClick={() => void handleDownload('female')}
                >
                  {downloadingVoice === 'female' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Download Female
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
