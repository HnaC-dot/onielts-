"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Play } from "lucide-react";
import type { QuestionGradeDetail } from "@/lib/test-grader";
import type { ListeningCue, ListeningEvidence } from "@/lib/types";
import {
  activeListeningCue,
  groupListeningReviewCues,
  listeningEvidenceQuestionNumbers,
  parseListeningScriptTurns,
  resolveReviewCuePlayback,
  type ListeningReviewBlock,
  type ListeningReviewCueItem,
} from "@/lib/listening/playback";
import { Card } from "@/components/ui/card";

const SPEAKER_BADGE_STYLES = [
  "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300",
  "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/80 dark:bg-sky-950/60 dark:text-sky-300",
  "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800/80 dark:bg-violet-950/60 dark:text-violet-300",
  "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-300",
] as const;

const NEUTRAL_SPEAKER_STYLE =
  "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300";

function hasActiveTextSelection(): boolean {
  if (typeof window === "undefined") return false;
  const sel = window.getSelection();
  return Boolean(sel && !sel.isCollapsed && sel.toString().trim().length > 0);
}

export function ListeningReviewTranscript({
  cues,
  script,
  jump,
  details,
  playerRef,
  isEn,
  focusMode,
  fontSize = "base",
  activeQuestionNumber = null,
  onSelectQuestion,
  onListen,
  className,
}: {
  cues?: ListeningCue[];
  script?: string;
  jump?: { cueId: string };
  details: QuestionGradeDetail[];
  playerRef: RefObject<HTMLDivElement | null>;
  isEn: boolean;
  focusMode: boolean;
  fontSize?: "sm" | "base" | "lg";
  activeQuestionNumber?: number | null;
  onSelectQuestion?: (questionNumber: number, questionId: string) => void;
  onListen: (cue: ListeningEvidence) => void;
  className?: string;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [activeCueId, setActiveCueId] = useState<string>();
  const [autoScroll, setAutoScroll] = useState(true);
  const blocks = useMemo(() => groupListeningReviewCues(cues ?? []), [cues]);
  const scriptTurns = useMemo(
    () => (!blocks.length && script ? parseListeningScriptTurns(script) : null),
    [blocks.length, script]
  );
  const evidence = useMemo(() => listeningEvidenceQuestionNumbers(details), [details]);
  const detailByNumber = useMemo(
    () => new Map(details.map((d) => [d.number, d])),
    [details]
  );

  const isDialogueTranscript = useMemo(
    () => blocks.some((b) => !b.inline) || Boolean(scriptTurns?.length),
    [blocks, scriptTurns]
  );

  const speakerStyles = useMemo(() => {
    const map = new Map<string, string>();
    const names = blocks.length
      ? blocks.filter((b) => !b.inline && !b.isInstruction && b.speaker).map((b) => b.speaker)
      : (scriptTurns ?? []).filter((t) => !t.isInstruction && t.speaker).map((t) => t.speaker);
    let colorIdx = 0;
    for (const raw of names) {
      const key = raw.trim().toLowerCase();
      if (!key || map.has(key)) continue;
      map.set(key, SPEAKER_BADGE_STYLES[colorIdx % SPEAKER_BADGE_STYLES.length]);
      colorIdx++;
    }
    return map;
  }, [blocks, scriptTurns]);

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
    const cue = container?.querySelector<HTMLElement>(
      `[data-review-cue="${CSS.escape(activeCueId)}"]`
    );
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
    const cue = container?.querySelector<HTMLElement>(
      `[data-review-cue="${CSS.escape(jump.cueId)}"]`
    );
    if (!container || !cue) return;

    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "instant"
      : "smooth";
    if (container.scrollHeight <= container.clientHeight) {
      cue.scrollIntoView({ behavior, block: "center" });
      return;
    }

    const offset = cue.getBoundingClientRect().top - container.getBoundingClientRect().top;
    container.scrollTo({
      top: container.scrollTop + offset - container.clientHeight / 3,
      behavior,
    });
  }, [jump]);

  function getCueMeta(item: ListeningReviewCueItem) {
    const { cue } = item;
    const questionNumbers = evidence.get(cue.id);
    const active = cue.id === activeCueId;
    const jumpTarget = cue.id === jump?.cueId;
    const play = () => onListen(resolveReviewCuePlayback(cue, details));
    const handleSpanClick = () => {
      if (hasActiveTextSelection()) return;
      play();
    };
    const hasEvidence = Boolean(questionNumbers?.length);
    const hasWrongQuestion = Boolean(
      questionNumbers?.some((num) => detailByNumber.get(num)?.isCorrect === false)
    );
    const isCueHighlightedActive =
      jumpTarget ||
      Boolean(
        activeQuestionNumber !== null &&
          questionNumbers?.includes(activeQuestionNumber)
      );

    const controlClass = `cursor-pointer rounded-sm transition-colors ${
      active
        ? "font-medium text-slate-950 dark:text-white"
        : "hover:bg-slate-100/80 dark:hover:bg-slate-800/60"
    }`;
    const markClass = isCueHighlightedActive
      ? hasWrongQuestion
        ? "rounded-xs bg-red-200/85 px-0.5 text-slate-950 dark:bg-red-800/70 dark:text-white"
        : "rounded-xs bg-emerald-200/95 px-0.5 text-slate-950 dark:bg-emerald-800/75 dark:text-white"
      : hasWrongQuestion
      ? "rounded-xs bg-red-100/70 px-0.5 text-slate-950 dark:bg-red-950/50 dark:text-red-50"
      : "rounded-xs bg-emerald-100/75 px-0.5 text-slate-950 dark:bg-emerald-900/50 dark:text-emerald-50";

    const content = hasEvidence ? (
      <mark className={`box-decoration-clone ${markClass}`}>{item.text}</mark>
    ) : (
      item.text
    );

    const badges = hasEvidence
      ? questionNumbers?.map((number) => {
          const detail = detailByNumber.get(number);
          const isWrong = detail?.isCorrect === false;
          const isCorrect = detail?.isCorrect === true;
          const isBadgeActive =
            activeQuestionNumber === number ||
            (jumpTarget && activeQuestionNumber === null);
          const badgeCls = isBadgeActive
            ? isWrong
              ? "border-red-700 bg-red-600 text-white shadow-xs dark:border-red-400 dark:bg-red-500 dark:text-white"
              : "border-emerald-700 bg-emerald-600 text-white shadow-xs dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950"
            : isWrong
            ? "border-red-300 bg-red-50/95 text-red-700 hover:border-red-500 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300"
            : isCorrect
            ? "border-emerald-300 bg-emerald-50/95 text-emerald-800 hover:border-emerald-500 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
            : "border-slate-300 bg-white text-slate-700 hover:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200";

          return (
            <button
              key={number}
              type="button"
              data-evidence-badge={number}
              data-evidence-status={isWrong ? "wrong" : isCorrect ? "correct" : "neutral"}
              onClick={(event) => {
                event.stopPropagation();
                if (detail && onSelectQuestion) {
                  onSelectQuestion(number, detail.questionId);
                } else {
                  play();
                }
              }}
              title={isEn ? `Jump to Question ${number}` : `Đi tới Câu ${number}`}
              aria-label={isEn ? `Evidence for question ${number}` : `Dẫn chứng câu ${number}`}
              className={`ms-1 inline-flex h-[1.15rem] min-w-[1.15rem] select-none items-center justify-center rounded-md border px-1 align-baseline text-[10px] font-bold leading-none transition cursor-pointer ${badgeCls}`}
            >
              {number}
            </button>
          );
        })
      : null;

    return {
      cue,
      active,
      jumpTarget,
      hasEvidence,
      play,
      handleSpanClick,
      controlClass,
      content,
      badges,
    };
  }

  function renderInlineMonologueCue(item: ListeningReviewCueItem) {
    const meta = getCueMeta(item);
    return (
      <span
        key={meta.cue.id}
        data-review-cue={meta.cue.id}
        data-jump-target={meta.jumpTarget || undefined}
        data-answer-evidence={meta.hasEvidence ? "true" : undefined}
        className={meta.active ? "rounded-sm bg-emerald-50/80 dark:bg-emerald-950/50" : undefined}
      >
        <button
          type="button"
          onClick={meta.play}
          aria-label={isEn ? "Play this line" : "Nghe đoạn này"}
          title={isEn ? "Play this line" : "Nghe đoạn này"}
          className="me-1 inline-flex h-5 w-5 select-none align-middle items-center justify-center rounded-full border border-slate-200 bg-white text-emerald-700 transition hover:border-emerald-500 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
        >
          <Play className="h-2.5 w-2.5 fill-current" aria-hidden />
        </button>
        <span
          role="button"
          tabIndex={0}
          aria-current={meta.active ? "true" : undefined}
          className={`select-text ${meta.controlClass}`}
          onClick={meta.handleSpanClick}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              meta.play();
            }
          }}
        >
          {meta.content}
        </span>
        {meta.badges}{" "}
      </span>
    );
  }

  function renderDialogueTurn(block: ListeningReviewBlock) {
    const firstItem = block.items[0];
    if (!firstItem) return null;
    const isTurnActive = block.items.some((item) => item.cue.id === activeCueId);
    const playTurn = () => onListen(resolveReviewCuePlayback(firstItem.cue, details));
    const speakerLabel = block.speaker.trim();
    const speakerStyle =
      speakerStyles.get(speakerLabel.toLowerCase()) ?? NEUTRAL_SPEAKER_STYLE;

    if (block.isInstruction) {
      return (
        <div
          key={firstItem.cue.id}
          data-transcript-instruction="true"
          className={`${
            block.hasPauseBefore
              ? "mt-3 border-t border-dashed border-slate-200 pt-3 dark:border-slate-800"
              : ""
          } flex items-start gap-2 rounded-lg px-2 py-1 text-[13px] italic text-slate-500 dark:text-slate-400 ${
            isTurnActive ? "bg-slate-100/80 dark:bg-slate-800/50" : ""
          }`}
        >
          <button
            type="button"
            onClick={playTurn}
            aria-label={isEn ? "Play instruction" : "Nghe đoạn hướng dẫn"}
            title={isEn ? "Play this line" : "Nghe đoạn này"}
            className="mt-1 inline-flex h-5 w-5 shrink-0 select-none items-center justify-center rounded-full border border-slate-200/90 bg-white/80 text-slate-500 transition hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 cursor-pointer"
          >
            <Play className="h-2.5 w-2.5 fill-current" aria-hidden />
          </button>
          <div className="min-w-0 flex-1 select-text leading-6">
            {block.items.map((item, idx) => {
              const meta = getCueMeta(item);
              return (
                <span
                  key={meta.cue.id}
                  data-review-cue={meta.cue.id}
                  data-jump-target={meta.jumpTarget || undefined}
                  data-answer-evidence={meta.hasEvidence ? "true" : undefined}
                >
                  {idx > 0 ? " " : null}
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={meta.handleSpanClick}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        meta.play();
                      }
                    }}
                    className={`cursor-pointer rounded-sm transition-colors hover:text-slate-700 dark:hover:text-slate-200 ${
                      meta.active ? "font-medium text-slate-800 dark:text-slate-100" : ""
                    }`}
                  >
                    {meta.content}
                  </span>
                  {meta.badges}
                </span>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div
        key={firstItem.cue.id}
        data-transcript-turn="true"
        data-speaker={speakerLabel || undefined}
        className={`${
          block.hasPauseBefore
            ? "mt-3 border-t border-dashed border-slate-200 pt-3 dark:border-slate-800"
            : ""
        } flex items-start gap-2.5 rounded-xl px-2 py-1.5 transition-colors ${
          isTurnActive
            ? "bg-emerald-50/70 dark:bg-emerald-950/35"
            : "hover:bg-slate-50/80 dark:hover:bg-slate-900/40"
        }`}
      >
        <button
          type="button"
          onClick={playTurn}
          aria-label={
            speakerLabel
              ? isEn
                ? `Play line from ${speakerLabel}`
                : `Nghe câu thoại của ${speakerLabel}`
              : isEn
              ? "Play this line"
              : "Nghe đoạn này"
          }
          title={isEn ? "Play this turn" : "Nghe lượt thoại này"}
          className={`mt-1 inline-flex h-6 w-6 shrink-0 select-none items-center justify-center rounded-full border transition cursor-pointer ${
            isTurnActive
              ? "border-emerald-600 bg-emerald-600 text-white shadow-xs"
              : "border-slate-200 bg-white text-emerald-700 hover:border-emerald-500 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300"
          }`}
        >
          <Play className="h-2.5 w-2.5 fill-current translate-x-[0.5px]" aria-hidden />
        </button>

        <div className="min-w-0 flex-1 select-text leading-7">
          {speakerLabel && (
            <span
              className={`me-2 inline-flex select-none items-center rounded-md border px-1.5 py-0.5 align-baseline text-[10.5px] font-bold uppercase tracking-wide leading-tight ${speakerStyle}`}
            >
              {speakerLabel}
            </span>
          )}
          {block.items.map((item, idx) => {
            const meta = getCueMeta(item);
            return (
              <span
                key={meta.cue.id}
                data-review-cue={meta.cue.id}
                data-jump-target={meta.jumpTarget || undefined}
                data-answer-evidence={meta.hasEvidence ? "true" : undefined}
                className={
                  meta.active && block.items.length > 1
                    ? "rounded-sm bg-emerald-100/70 dark:bg-emerald-900/45"
                    : undefined
                }
              >
                {idx > 0 ? " " : null}
                <span
                  role="button"
                  tabIndex={0}
                  aria-current={meta.active ? "true" : undefined}
                  title={block.items.length > 1 ? (isEn ? "Play this sentence" : "Nghe câu này") : undefined}
                  onClick={meta.handleSpanClick}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      meta.play();
                    }
                  }}
                  className={meta.controlClass}
                >
                  {meta.content}
                </span>
                {meta.badges}
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <Card
      data-focus-mode={focusMode ? "true" : undefined}
      className={`flex min-w-0 flex-col p-3.5 sm:p-4 lg:h-full lg:overflow-hidden ${className ?? ""}`}
    >
      <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold sm:text-base">Transcript</h2>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {isEn
              ? "Select text to translate or tap ▶ to play"
              : "Bôi đen để dịch · bấm ▶ để nghe"}
          </span>
        </div>
        {Boolean(cues?.length) && (
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(event) => setAutoScroll(event.target.checked)}
            />
            {isEn ? "Auto-scroll" : "Tự cuộn khi nghe"}
          </label>
        )}
      </div>
      <div
        ref={viewport}
        data-review-transcript-viewport
        className={`${
          isDialogueTranscript ? "space-y-1.5" : "space-y-3"
        } min-h-0 flex-1 overflow-y-auto pr-1.5 ${
          fontSize === "sm"
            ? "text-xs leading-6"
            : fontSize === "lg"
            ? "text-base leading-8"
            : "text-sm leading-7"
        } text-slate-800 dark:text-slate-100 max-lg:max-h-[62dvh]`}
      >
        {blocks.length ? (
          blocks.map((block) =>
            block.inline ? (
              <p key={block.cues[0].id} data-transcript-paragraph>
                {block.items.map((item) => renderInlineMonologueCue(item))}
              </p>
            ) : (
              renderDialogueTurn(block)
            )
          )
        ) : scriptTurns?.length ? (
          scriptTurns.map((turn, idx) => {
            if (turn.isInstruction) {
              return (
                <p
                  key={idx}
                  data-transcript-instruction="true"
                  className="px-2 py-1 text-[13px] italic text-slate-500 dark:text-slate-400 select-text"
                >
                  {turn.text}
                </p>
              );
            }
            const speakerStyle =
              speakerStyles.get(turn.speaker.toLowerCase()) ?? NEUTRAL_SPEAKER_STYLE;
            return (
              <div
                key={idx}
                data-transcript-turn="true"
                data-speaker={turn.speaker || undefined}
                className="rounded-xl px-2 py-1.5 leading-7 select-text"
              >
                {turn.speaker && (
                  <span
                    className={`me-2 inline-flex select-none items-center rounded-md border px-1.5 py-0.5 align-baseline text-[10.5px] font-bold uppercase tracking-wide leading-tight ${speakerStyle}`}
                  >
                    {turn.speaker}
                  </span>
                )}
                <span>{turn.text}</span>
              </div>
            );
          })
        ) : script ? (
          <p className="whitespace-pre-line select-text">{script}</p>
        ) : (
          <p className="text-slate-500">
            {isEn ? "No transcript for this Part." : "Phần này chưa có transcript."}
          </p>
        )}
      </div>
    </Card>
  );
}
