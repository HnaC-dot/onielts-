'use client';

import React, { useEffect, useState } from 'react';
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

function getWordInlineStyle(score: number, isSelected: boolean): string {
  const ring = isSelected ? 'ring-2 ring-slate-900 dark:ring-white rounded-md' : '';
  if (score >= 80) {
    return `rounded-md px-0.5 text-slate-800 hover:bg-emerald-50 hover:text-emerald-900 dark:text-slate-200 dark:hover:bg-emerald-950/50 ${ring}`;
  }
  if (score >= 60) {
    return `rounded-md bg-amber-100/80 px-1 py-0.5 text-amber-950 underline decoration-amber-500/80 underline-offset-2 hover:bg-amber-200/80 dark:bg-amber-950/60 dark:text-amber-200 ${ring}`;
  }
  return `rounded-md bg-red-100/90 px-1 py-0.5 text-red-900 underline decoration-red-500 underline-offset-2 hover:bg-red-200/80 dark:bg-red-950/70 dark:text-red-200 ${ring}`;
}

function localizeErrorType(errorType: string): string {
  const norm = errorType.trim().toLowerCase();
  if (norm === 'mispronunciation') return 'Phát âm chưa chuẩn';
  if (norm === 'omission') return 'Bỏ sót từ';
  if (norm === 'insertion') return 'Thêm thừa từ';
  return errorType;
}

export function PronunciationFeedbackCard({
  pronunciation,
}: PronunciationFeedbackCardProps) {
  const [showAccuracyHelp, setShowAccuracyHelp] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [playingVoice, setPlayingVoice] = useState<'female' | null>(null);

  useEffect(() => () => stopBrowserSpeech(), []);

  const selectedToken: WordPronunciationToken | null =
    selectedIdx !== null
      ? pronunciation.actualTranscriptWords[selectedIdx] ?? null
      : null;

  const accuracy = Math.min(100, Math.max(0, Math.round(pronunciation.accuracyPercent)));
  const circumference = 2 * Math.PI * 30;
  const strokeOffset = circumference * (1 - accuracy / 100);
  const wordsNeedingWork = pronunciation.actualTranscriptWords.filter(
    (w) => w.accuracyScore < 80
  ).length;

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
    <Card className="p-3.5 sm:p-4 space-y-3">
      {/* Compact Header: Accuracy Ring + Fluency/Prosody + Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
            <svg className="h-12 w-12 -rotate-90" viewBox="0 0 72 72">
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
            <span className="absolute text-xs font-extrabold tabular-nums text-slate-900 dark:text-white">
              {accuracy}%
            </span>
          </div>

          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                Độ chuẩn phát âm (tham khảo)
              </h3>
              <button
                type="button"
                onClick={() => setShowAccuracyHelp((v) => !v)}
                aria-label="Giải thích điểm phát âm"
                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              {typeof pronunciation.fluencyScore === 'number' && (
                <span>
                  Trôi chảy: <strong className="text-slate-900 dark:text-white">{pronunciation.fluencyScore}%</strong>
                </span>
              )}
              {typeof pronunciation.prosodyScore === 'number' && (
                <>
                  <span>·</span>
                  <span>
                    Ngữ điệu: <strong className="text-slate-900 dark:text-white">{pronunciation.prosodyScore}%</strong>
                  </span>
                </>
              )}
              {wordsNeedingWork > 0 && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                    {wordsNeedingWork} từ cần chú ý
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Minimal 2-signal Legend (good words stay clean plain text) */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            Cần sửa 60–79%
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-red-700 dark:bg-red-950/60 dark:text-red-300">
            <span className="h-2 w-2 rounded-full bg-red-500" />
            Sai &lt; 60%
          </span>
        </div>
      </div>

      {/* Accuracy Tooltip Popover */}
      {showAccuracyHelp && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <p>
            <strong>Độ chuẩn phát âm (%)</strong> đánh giá âm vị, trọng âm và âm cuối. Các từ đọc rõ (≥ 80%) được hiển thị bình thường để dễ đọc; chỉ những từ dưới 80% được tô vàng/đỏ. Bấm vào bất kỳ từ nào để xem IPA và nghe đọc mẫu.
          </p>
          <button
            type="button"
            onClick={() => setShowAccuracyHelp(false)}
            aria-label="Đóng giải thích"
            className="rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Actual Audio Transcript — clean flowing prose, highlight ONLY words < 80% */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Nội dung bạn đã nói (bấm từ để xem IPA)
            </span>
          </div>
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
            {playingVoice === 'female' ? 'Dừng' : 'Nghe bản chuẩn hóa'}
          </Button>
        </div>

        {/* Selected Word Detail placed RIGHT ABOVE the transcript so it's immediately visible on mobile */}
        {selectedToken && (
          <div
            role="region"
            aria-label={`Chi tiết phát âm từ ${selectedToken.word}`}
            className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 shadow-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-bold text-slate-900 dark:text-white">
                  {selectedToken.word}
                </span>
                {selectedToken.ipa && (
                  <span className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-semibold text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-400">
                    {selectedToken.ipa}
                  </span>
                )}
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    selectedToken.accuracyScore >= 80
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : selectedToken.accuracyScore >= 60
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200'
                  }`}
                >
                  {selectedToken.accuracyScore}/100
                </span>
                {selectedToken.errorType && selectedToken.errorType !== 'none' && (
                  <Badge variant="secondary">
                    {localizeErrorType(selectedToken.errorType)}
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => speakTextWithVoice(selectedToken.word, 'female')}
                  aria-label={`Nghe phát âm chuẩn của từ ${selectedToken.word}`}
                  title="Nghe phát âm chuẩn"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-400 cursor-pointer"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIdx(null)}
                  aria-label="Đóng chi tiết từ"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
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

        <div className="rounded-xl border border-slate-200 bg-white p-4 text-[15px] leading-8 dark:border-slate-800 dark:bg-slate-950/40">
          {pronunciation.actualTranscriptWords.map((token, idx) => (
            <React.Fragment key={`${token.word}-${idx}`}>
              <button
                type="button"
                onClick={() => setSelectedIdx(selectedIdx === idx ? null : idx)}
                className={`inline font-normal transition cursor-pointer ${getWordInlineStyle(
                  token.accuracyScore,
                  selectedIdx === idx
                )}`}
              >
                {token.word}
              </button>{' '}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Collapsible Polished Transcript so the page isn't cluttered by duplicate text blocks */}
      <details className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
        <summary className="cursor-pointer font-semibold text-slate-700 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-300">
          Xem bản chép lời đã chuẩn hóa dấu câu
        </summary>
        <p className="mt-2 text-sm leading-7 text-slate-800 dark:text-slate-200">
          {pronunciation.polishedTranscript}
        </p>
      </details>
    </Card>
  );
}
