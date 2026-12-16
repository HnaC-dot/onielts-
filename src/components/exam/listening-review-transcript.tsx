"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Play } from "lucide-react";
import type { QuestionGradeDetail } from "@/lib/test-grader";
import type { ListeningCue, ListeningEvidence } from "@/lib/types";
import { activeListeningCue, groupListeningReviewCues, listeningEvidenceQuestionNumbers, resolveReviewCuePlayback } from "@/lib/listening/playback";
import { Card } from "@/components/ui/card";

function hasActiveTextSelection(): boolean {
  if (typeof window === "undefined") return false;
  const sel = window.getSelection();
  return Boolean(sel && !sel.isCollapsed && sel.toString().trim().length > 0);
}

export function ListeningReviewTranscript({ cues, script, jump, details, playerRef, isEn, focusMode, onListen, className }: {
  cues?: ListeningCue[];
  script?: string;
  jump?: { cueId: string };
  details: QuestionGradeDetail[];
  playerRef: RefObject<HTMLDivElement | null>;
  isEn: boolean;
  focusMode: boolean;
  onListen: (cue: ListeningEvidence) => void;
  className?: string;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [activeCueId, setActiveCueId] = useState<string>();
  const [autoScroll, setAutoScroll] = useState(true);
  const blocks = useMemo(() => groupListeningReviewCues(cues ?? []), [cues]);
  const evidence = useMemo(() => listeningEvidenceQuestionNumbers(details), [details]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !cues?.length) return;
    function sync(event: Event) {
      if (!(event.target instanceof HTMLAudioElement) || !cues) return;
      const index = activeListeningCue(cues, event.target.currentTime);
      setActiveCueId(cues[index]?.id);
    }
    player.addEventListener("timeupdate", sync, true);
    return () => player.removeEventListener("timeupdate", sync, true);
  }, [cues, playerRef]);

  useEffect(() => {
    if (!activeCueId || !autoScroll) return;
    const container = viewport.current;
    const cue = container?.querySelector<HTMLElement>(`[data-review-cue="${CSS.escape(activeCueId)}"]`);
    if (!container || !cue || container.scrollHeight <= container.clientHeight) return;
    const bounds = container.getBoundingClientRect();
    const position = cue.getBoundingClientRect();
    if (position.top < bounds.top || position.bottom > bounds.bottom) {
      container.scrollTop += position.top - bounds.top - container.clientHeight / 3;
    }
  }, [activeCueId, autoScroll]);

  useEffect(() => {
    if (!jump) return;
    const container = viewport.current;
    const cue = container?.querySelector<HTMLElement>(`[data-review-cue="${CSS.escape(jump.cueId)}"]`);
    if (!container || !cue) return;

    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
    if (container.scrollHeight <= container.clientHeight) {
      cue.scrollIntoView({ behavior, block: "center" });
      return;
    }

    const offset = cue.getBoundingClientRect().top - container.getBoundingClientRect().top;
    container.scrollTo({ top: container.scrollTop + offset - container.clientHeight / 3, behavior });
  }, [jump]);

  function renderCue(cue: ListeningCue, inline: boolean) {
    const questionNumbers = evidence.get(cue.id);
    const active = cue.id === activeCueId;
    const jumpTarget = cue.id === jump?.cueId;
    const play = () => onListen(resolveReviewCuePlayback(cue, details));
    const handleSpanClick = () => {
      if (hasActiveTextSelection()) return;
      play();
    };
    const controlClass = `cursor-pointer rounded-sm hover:underline ${active ? "underline decoration-emerald-600 underline-offset-4" : ""}`;
    const content = questionNumbers?.length
      ? <mark className={`box-decoration-clone text-inherit ${jumpTarget
        ? "bg-emerald-300 underline decoration-emerald-700 underline-offset-4 dark:bg-emerald-800"
        : "bg-emerald-100 dark:bg-emerald-900/70"}`}>{cue.text}</mark>
      : cue.text;

    if (inline) {
      return (
        <span
          key={cue.id}
          data-review-cue={cue.id}
          data-jump-target={jumpTarget || undefined}
          data-answer-evidence={questionNumbers?.length ? "true" : undefined}
          className={active ? "rounded-sm bg-emerald-50/80 dark:bg-emerald-950/50" : undefined}
        >
          <button
            type="button"
            onClick={play}
            aria-label={isEn ? "Play this line" : "Nghe đoạn này"}
            title={isEn ? "Play this line" : "Nghe đoạn này"}
            className="me-1 inline-flex h-5 w-5 align-middle items-center justify-center rounded-full border border-slate-200 bg-white text-emerald-700 transition hover:border-emerald-500 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
          >
            <Play className="h-2.5 w-2.5 fill-current" aria-hidden />
          </button>
          <span
            role="button"
            tabIndex={0}
            aria-current={active ? "true" : undefined}
            className={`select-text ${controlClass}`}
            onClick={handleSpanClick}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                play();
              }
            }}
          >
            {content}
          </span>
          {questionNumbers?.map((number) => (
            <span
              key={number}
              aria-label={isEn ? `Evidence for question ${number}` : `Dẫn chứng câu ${number}`}
              className="ms-1 inline-block rounded border border-emerald-300 px-1 text-[10px] font-bold leading-4 text-emerald-800 dark:border-emerald-800 dark:text-emerald-200"
            >
              {number}
            </span>
          ))}{" "}
        </span>
      );
    }

    return (
      <div
        key={cue.id}
        data-review-cue={cue.id}
        data-jump-target={jumpTarget || undefined}
        data-answer-evidence={questionNumbers?.length ? "true" : undefined}
        aria-current={active ? "true" : undefined}
        className={`flex items-start gap-2 rounded-lg px-1.5 py-1.5 leading-7 ${active ? "bg-emerald-50/70 dark:bg-emerald-950/40" : ""}`}
      >
        <button
          type="button"
          onClick={play}
          aria-label={isEn ? `Play line from ${cue.speaker}` : `Nghe câu thoại của ${cue.speaker}`}
          title={isEn ? "Play this line" : "Nghe đoạn này"}
          className="mt-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-emerald-700 transition hover:border-emerald-500 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
        >
          <Play className="h-3 w-3" />
        </button>
        <div className="min-w-0 flex-1 select-text">
          <strong className="me-1 text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
            {cue.speaker} ·
          </strong>
          <span onClick={handleSpanClick} className={controlClass}>
            {content}
          </span>
          {questionNumbers?.map((number) => (
            <span
              key={number}
              aria-label={isEn ? `Evidence for question ${number}` : `Dẫn chứng câu ${number}`}
              className="ms-1 inline-block rounded border border-emerald-300 px-1 text-[10px] font-bold leading-4 text-emerald-800 dark:border-emerald-800 dark:text-emerald-200"
            >
              {number}
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <Card className={`min-w-0 self-start p-4 sm:p-5 lg:sticky ${focusMode ? "lg:top-0" : "lg:top-[11.75rem]"} ${className ?? ""}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-bold">Transcript</h2>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {isEn ? "Select text to translate or tap ▶ to play" : "Bôi đen để dịch · bấm ▶ để nghe"}
          </span>
        </div>
        {Boolean(cues?.length) && (
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={autoScroll} onChange={(event) => setAutoScroll(event.target.checked)} />
            {isEn ? "Auto-scroll" : "Tự cuộn khi nghe"}
          </label>
        )}
      </div>
      <div ref={viewport} data-review-transcript-viewport className="space-y-3 text-sm leading-7 text-slate-800 dark:text-slate-100 lg:max-h-[calc(100dvh-16rem)] lg:overflow-y-auto lg:pr-2">
        {blocks.length ? blocks.map((block) => block.inline ? (
          <p key={block.cues[0].id} data-transcript-paragraph>{block.cues.map((cue) => renderCue(cue, true))}</p>
        ) : (
          <div key={block.cues[0].id} className="border-b border-slate-100 dark:border-slate-800">{renderCue(block.cues[0], false)}</div>
        )) : script ? <p className="whitespace-pre-line select-text">{script}</p>
          : <p className="text-slate-500">{isEn ? "No transcript for this Part." : "Phần này chưa có transcript."}</p>}
      </div>
    </Card>
  );
}
