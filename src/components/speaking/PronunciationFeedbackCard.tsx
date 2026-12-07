'use client';

import React, { useState } from 'react';
import {
  HelpCircle,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  speakTextWithVoice,
  stopBrowserSpeech,
} from '@/lib/speaking-service';
import type {
  SpeakingQuestionGradingResult,
  WordPronunciationToken,
} from '@/lib/speaking.types';

export interface PronunciationFeedbackCardProps {
  pronunciation: SpeakingQuestionGradingResult['pronunciation'];
}

function getWordChipStyle(score: number, isSelected: boolean): string {
  const ring = isSelected ? 'ring-2 ring-slate-900 dark:ring-white' : '';
  if (score >= 80) {
    return `border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-200 ${ring}`;
  }
  if (score >= 60) {
    return `border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-200 ${ring}`;
  }
  return `border-red-200 bg-red-50 text-red-800 hover:bg-red-100 dark:border-red-800/80 dark:bg-red-950/60 dark:text-red-200 ${ring}`;
}

export function PronunciationFeedbackCard({
  pronunciation,
}: PronunciationFeedbackCardProps) {
  const [showAccuracyHelp, setShowAccuracyHelp] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [playingVoice, setPlayingVoice] = useState<'female' | null>(null);

  const selectedToken: WordPronunciationToken | null =
    selectedIdx !== null
      ? pronunciation.actualTranscriptWords[selectedIdx] ?? null
      : null;

  const accuracy = Math.min(100, Math.max(0, Math.round(pronunciation.accuracyPercent)));
  const circumference = 2 * Math.PI * 30;
  const strokeOffset = circumference * (1 - accuracy / 100);

  const handlePlayPolished = () => {
    if (playingVoice === 'female') {
      stopBrowserSpeech();
      setPlayingVoice(null);
      return;
    }
    setPlayingVoice('female');
    speakTextWithVoice(pronunciation.polishedTranscript, 'female', () => {
      setPlayingVoice(null);
    });
  };

  return (
    <Card className="p-5 space-y-5">
      {/* Header + Accuracy Ring + Tooltip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div className="flex items-center gap-4">
          <div className="relative flex h-18 w-18 shrink-0 items-center justify-center">
            <svg className="h-18 w-18 -rotate-90" viewBox="0 0 72 72">
              <circle
                cx="36"
                cy="36"
                r="30"
                fill="none"
                stroke="currentColor"
                strokeWidth="6"
                className="text-slate-100 dark:text-slate-800"
              />
              <circle
                cx="36"
                cy="36"
                r="30"
                fill="none"
                stroke="currentColor"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeOffset}
                className={
                  accuracy >= 80
                    ? 'text-emerald-600'
                    : accuracy >= 60
                    ? 'text-amber-500'
                    : 'text-red-500'
                }
              />
            </svg>
            <span className="absolute text-sm font-extrabold tabular-nums text-slate-900 dark:text-white">
              {accuracy}%
            </span>
          </div>

          <div>
            <div className="relative flex items-center gap-1.5">
              <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                Pronunciation Accuracy
              </h3>
              <button
                type="button"
                onClick={() => setShowAccuracyHelp((v) => !v)}
                aria-label="Giải thích điểm Accuracy"
                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {pronunciation.engine === 'azure'
                ? 'Chấm âm vị, độ trôi chảy và ngữ điệu thật bằng Azure AI Speech.'
                : 'Độ rõ âm vị, trọng âm và mức độ dễ hiểu với người bản xứ.'}
            </p>
            {pronunciation.engine === 'azure' && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                <span className="rounded-md bg-sky-50 px-2 py-0.5 text-sky-800 border border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800">
                  Accuracy {accuracy}%
                </span>
                {typeof pronunciation.fluencyScore === 'number' && (
                  <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800">
                    Fluency {pronunciation.fluencyScore}%
                  </span>
                )}
                {typeof pronunciation.prosodyScore === 'number' && (
                  <span className="rounded-md bg-violet-50 px-2 py-0.5 text-violet-800 border border-violet-200 dark:bg-violet-950/60 dark:text-violet-200 dark:border-violet-800">
                    Prosody {pronunciation.prosodyScore}%
                  </span>
                )}
              </div>
            )}
            <div className="mt-2 h-1.5 w-44 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full ${
                  accuracy >= 80
                    ? 'bg-emerald-600'
                    : accuracy >= 60
                    ? 'bg-amber-500'
                    : 'bg-red-500'
                }`}
                style={{ width: `${accuracy}%` }}
              />
            </div>
          </div>
        </div>

        {/* Color Legend */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            Tốt ≥ 80%
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            Cần cải thiện 60–79%
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-red-700 dark:bg-red-950/60 dark:text-red-300">
            <span className="h-2 w-2 rounded-full bg-red-500" />
            Sai &lt; 60%
          </span>
        </div>
      </div>

      {/* Accuracy Tooltip Popover */}
      {showAccuracyHelp && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs leading-relaxed text-sky-950 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
          <p>
            <strong>Pronunciation Accuracy (%)</strong> đánh giá mức độ chính xác của từng âm vị
            (phoneme), trọng âm từ và âm cuối so với phát âm chuẩn tiếng Anh. Bạn có thể bấm trực
            tiếp vào từng từ bên dưới để xem phiên âm IPA và gợi ý sửa phát âm chi tiết.
          </p>
          <button
            type="button"
            onClick={() => setShowAccuracyHelp(false)}
            aria-label="Đóng giải thích"
            className="rounded p-0.5 text-sky-700 hover:bg-sky-100 dark:text-sky-300 dark:hover:bg-sky-900 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Polished Transcript + Male / Female TTS Buttons */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            Polished Transcript
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={playingVoice === 'female' ? 'default' : 'outline'}
              onClick={handlePlayPolished}
            >
              {playingVoice === 'female' ? (
                <Square className="h-3 w-3 fill-current" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
              {playingVoice === 'female' ? 'Dừng' : 'Nghe giọng nữ'}
            </Button>
          </div>
        </div>
        <p className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm leading-7 text-slate-800 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
          {pronunciation.polishedTranscript}
        </p>
      </div>

      {/* Actual Audio Transcript with Clickable Word Tokens */}
      <div className="space-y-2.5">
        <div>
          <span className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            Actual Audio Transcript (What native speakers are likely to hear)
          </span>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Bấm vào từng từ để xem điểm phát âm, phiên âm IPA và góp ý sửa lỗi.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
          {pronunciation.actualTranscriptWords.map((token, idx) => (
            <button
              key={`${token.word}-${idx}`}
              type="button"
              onClick={() => setSelectedIdx(selectedIdx === idx ? null : idx)}
              className={`rounded-lg border px-2 py-1 text-sm font-medium transition cursor-pointer ${getWordChipStyle(
                token.accuracyScore,
                selectedIdx === idx
              )}`}
            >
              {token.word}
            </button>
          ))}
        </div>

        {/* Selected Word Pronunciation Popover */}
        {selectedToken && (
          <div
            role="region"
            aria-label={`Chi tiết phát âm từ ${selectedToken.word}`}
            className="rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-bold text-slate-900 dark:text-white">
                  {selectedToken.word}
                </span>
                {selectedToken.ipa && (
                  <span className="rounded-lg bg-white px-2 py-0.5 font-mono text-xs font-semibold text-emerald-700 border border-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-400">
                    {selectedToken.ipa}
                  </span>
                )}
                <Badge
                  variant={
                    selectedToken.accuracyScore >= 80
                      ? 'default'
                      : selectedToken.accuracyScore >= 60
                      ? 'amber'
                      : 'outline'
                  }
                >
                  Điểm: {selectedToken.accuracyScore}/100
                </Badge>
                {selectedToken.errorType && selectedToken.errorType !== 'none' && (
                  <Badge variant="secondary">{selectedToken.errorType}</Badge>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => speakTextWithVoice(selectedToken.word, 'female')}
                  aria-label={`Nghe phát âm chuẩn của từ ${selectedToken.word}`}
                  title="Nghe phát âm chuẩn"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-400 cursor-pointer"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIdx(null)}
                  aria-label="Đóng chi tiết từ"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {selectedToken.feedback && (
              <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {selectedToken.feedback}
              </p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
