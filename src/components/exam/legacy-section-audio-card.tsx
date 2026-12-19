"use client";

import React from "react";
import { Headphones, Pause, Play, RotateCcw, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnnotatablePassage } from "./annotatable-passage";
import { formatDuration } from "@/lib/utils";
import type { TestSection } from "@/lib/types";
import type { ExamAnnotationColor, ExamTextAnnotation } from "@/lib/exam-session";
import type { PassageEvidenceSpan } from "@/lib/exam-evidence";
import type { PassageParagraph } from "@/lib/test-groups";

export interface LegacySectionAudioCardProps {
  section: TestSection;
  testTitle: string;
  isListening: boolean;
  isEn: boolean;
  graded: boolean;
  textSizeCls: string;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  mp3Playing: boolean;
  mp3Time: number;
  mp3Duration: number;
  audioRate: number;
  isPlayingTts: boolean;
  activeAudioParagraph: number;
  showScript: boolean;
  audioPassageParagraphs: PassageParagraph[];
  annotations: ExamTextAnnotation[];
  flashedAnnotationId: string | null;
  evidenceHighlight: {
    sectionId: string;
    paragraphIndex: number;
    label: string;
  } | null;
  sectionEvidenceSpans: PassageEvidenceSpan[];
  activeEvidenceQuestion: number | null;
  allowSelectionTranslate: boolean;
  onSetMp3Playing: (playing: boolean) => void;
  onSetMp3Time: (time: number) => void;
  onSetMp3Duration: (duration: number) => void;
  onSetAudioRate: (rate: number) => void;
  onToggleMp3Play: () => void;
  onRestartMp3: () => void;
  onPlayTtsFrom: (idx: number) => void;
  onStopAllAudio: () => void;
  onToggleShowScript: () => void;
  onClickEvidenceBadge: (questionNumber: number, questionId: string) => void;
  onAddAnnotations: (items: ExamTextAnnotation[]) => void;
  onUpdateAnnotation: (
    id: string,
    patch: { color?: ExamAnnotationColor; note?: string | null }
  ) => void;
  onDeleteAnnotation: (id: string) => void;
}

export function LegacySectionAudioCard({
  section,
  testTitle,
  isListening,
  isEn,
  graded,
  textSizeCls,
  audioRef,
  mp3Playing,
  mp3Time,
  mp3Duration,
  audioRate,
  isPlayingTts,
  activeAudioParagraph,
  showScript,
  audioPassageParagraphs,
  annotations,
  flashedAnnotationId,
  evidenceHighlight,
  sectionEvidenceSpans,
  activeEvidenceQuestion,
  allowSelectionTranslate,
  onSetMp3Playing,
  onSetMp3Time,
  onSetMp3Duration,
  onSetAudioRate,
  onToggleMp3Play,
  onRestartMp3,
  onPlayTtsFrom,
  onStopAllAudio,
  onToggleShowScript,
  onClickEvidenceBadge,
  onAddAnnotations,
  onUpdateAnnotation,
  onDeleteAnnotation,
}: LegacySectionAudioCardProps) {
  const renderTranscript = () => (
    <div className="mt-2 rounded-xl bg-white p-3.5 dark:bg-slate-950">
      <AnnotatablePassage
        source={`${testTitle} · ${section.title} · Transcript`}
        sectionId={`${section.id}::transcript`}
        paragraphs={audioPassageParagraphs}
        annotations={annotations}
        textSizeClass={textSizeCls}
        isEn={isEn}
        flashedAnnotationId={flashedAnnotationId}
        highlightedEvidenceParagraphIndex={
          evidenceHighlight?.sectionId === `${section.id}::transcript`
            ? evidenceHighlight.paragraphIndex
            : null
        }
        evidenceBadgeText={
          evidenceHighlight?.sectionId === `${section.id}::transcript`
            ? evidenceHighlight.label
            : null
        }
        evidenceSpans={sectionEvidenceSpans}
        activeEvidenceQuestion={activeEvidenceQuestion}
        onClickEvidenceBadge={onClickEvidenceBadge}
        onAddAnnotations={onAddAnnotations}
        onUpdateAnnotation={onUpdateAnnotation}
        onDeleteAnnotation={onDeleteAnnotation}
        allowTranslate={allowSelectionTranslate}
        showHint={false}
      />
    </div>
  );

  if (section.audioUrl && !isListening) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3 dark:border-emerald-900 dark:bg-emerald-950/30">
        <audio
          ref={audioRef}
          key={section.audioUrl}
          src={section.audioUrl}
          preload="metadata"
          onTimeUpdate={(e) => onSetMp3Time(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => onSetMp3Duration(e.currentTarget.duration || 0)}
          onEnded={() => onSetMp3Playing(false)}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" onClick={onToggleMp3Play}>
              {mp3Playing ? (
                <>
                  <Pause className="h-4 w-4" />
                  {isEn ? "Pause" : "Tạm dừng"}
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  {isEn ? "Play Audio" : "Phát file nghe"}
                </>
              )}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={onRestartMp3}>
              <RotateCcw className="h-3.5 w-3.5" />
              {isEn ? "Restart" : "Nghe lại"}
            </Button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <Headphones className="h-4 w-4 text-emerald-600" />
            <select
              aria-label={isEn ? "Playback speed" : "Tốc độ phát"}
              value={audioRate}
              onChange={(e) => onSetAudioRate(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
            >
              <option value={0.85}>0.85x</option>
              <option value={1.0}>{isEn ? "1.0x (Normal)" : "1.0x (Chuẩn)"}</option>
              <option value={1.15}>1.15x</option>
              <option value={1.25}>1.25x</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="w-10 font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            {formatDuration(Math.floor(mp3Time))}
          </span>
          <input
            type="range"
            aria-label={isEn ? "Seek audio position" : "Tua vị trí băng nghe"}
            min={0}
            max={Math.max(1, mp3Duration)}
            step={0.5}
            value={mp3Time}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (audioRef.current) audioRef.current.currentTime = next;
              onSetMp3Time(next);
            }}
            className="h-2 flex-1 accent-emerald-600 cursor-pointer"
          />
          <span className="w-10 text-right font-mono text-[11px] text-slate-500">
            {formatDuration(Math.floor(mp3Duration))}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1 font-medium text-emerald-800 dark:text-emerald-300">
            <Volume2 className="h-3.5 w-3.5" />
            {isEn
              ? "Real multi-speaker MP3 recording (UK / AU / US voices)"
              : "Băng nghe MP3 thật (đa giọng Anh / Úc / Mỹ)"}
          </span>
          {section.audioScript && (
            <button
              type="button"
              onClick={onToggleShowScript}
              className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
            >
              {showScript
                ? isEn
                  ? "Hide Transcript"
                  : "Ẩn bản ghi (Transcript)"
                : isEn
                ? "Show Transcript"
                : "Xem bản ghi (Transcript)"}
            </button>
          )}
        </div>

        {section.audioScript && (showScript || graded) && renderTranscript()}
      </div>
    );
  }

  if (section.audioScript) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3 dark:border-emerald-900 dark:bg-emerald-950/30">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {!isPlayingTts ? (
              <Button
                type="button"
                size="sm"
                onClick={() => onPlayTtsFrom(activeAudioParagraph)}
              >
                <Play className="h-4 w-4" />
                {isEn ? "Play Audio" : "Phát băng nghe"}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onStopAllAudio}
              >
                <Pause className="h-4 w-4" />
                {isEn ? "Pause" : "Tạm dừng"}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onPlayTtsFrom(0)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {isEn ? "Restart" : "Nghe lại từ đầu"}
            </Button>
          </div>
          <button
            type="button"
            onClick={onToggleShowScript}
            className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
          >
            {showScript
              ? isEn
                ? "Hide Transcript"
                : "Ẩn bản ghi"
              : isEn
              ? "Show Transcript"
              : "Xem bản ghi"}
          </button>
        </div>
        {(showScript || graded) && renderTranscript()}
      </div>
    );
  }

  return null;
}
