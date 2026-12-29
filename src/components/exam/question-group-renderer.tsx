"use client";

import React, { useCallback, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import {
  AlertTriangle,
  ArrowDown,
  Check,
  ChevronRight,
  Flag,
  GripVertical,
  Info,
  X,
} from "lucide-react";
import type {
  QuestionGroup,
  QuestionGroupDiagram,
  QuestionGroupDiagramHotspot,
  QuestionGroupOption,
  QuestionType,
  QuestionWordLimit,
  TestQuestion,
} from "@/lib/types";
import type { GradedTestResult, QuestionGradeDetail } from "@/lib/test-grader";
import {
  condenseReviewExplanation,
  parseStructuredExplanation,
} from "@/lib/exam-evidence";
import { resolveGroupAllowReuse } from "@/lib/exam-navigation";
import {
  cleanMatchingPrompt,
  cleanReadingBankText,
  cleanShortAnswerPrompt,
  instructionWithoutReuseNote,
  normalizeInstructionSpacing,
} from "@/lib/reading-display";
import { getReviewExplanation } from "@/lib/review-explanation";
import { getQuestionTypeLabel } from "@/lib/progress-shared";
import {
  checkWordLimitSoftWarning,
  formatWordLimitDirective,
  getOptionDisplayParts,
  hasDiagramSource,
  parseOptionToBankItem,
  parseTemplateSegments,
  parseWordLimitFromText,
  promptToBlankTemplate,
  resolveGroupDisplayContent,
  stripLegacyPromptPrefix,
} from "@/lib/test-groups";
import { Card } from "../ui/card";
import { Badge } from "../ui/badge";
import { DiagramViewer } from "./diagram-viewer";
import { ExplanationMarkdown, renderExplanationInline } from "./explanation-markdown";

export interface QuestionGroupRendererProps {
  group: QuestionGroup;
  diagram?: QuestionGroupDiagram;
  questions: TestQuestion[];
  answers: Record<string, string>;
  flagged: Record<string, boolean>;
  graded: GradedTestResult | null;
  disabled?: boolean;
  fontSize?: "sm" | "base" | "lg";
  isEn: boolean;
  onAnswerChange: (questionId: string, value: string) => void;
  onAnswersPatch: (patch: Record<string, string>) => void;
  onToggleFlag: (questionId: string) => void;
  onListenEvidence?: (detail: QuestionGradeDetail, evidence: NonNullable<QuestionGradeDetail["evidence"]>[number]) => void;
  onJumpToTranscript?: (detail: QuestionGradeDetail) => void;
  onLocateEvidence?: (detail: QuestionGradeDetail) => void;
  onOpenExplanation?: (detail: QuestionGradeDetail) => void;
  canLocateEvidence?: boolean;
  activeQuestionId?: string | null;
  activeEvidenceQuestion?: number | null;
  matchedEvidenceQuestionIds?: ReadonlySet<string>;
  /** When true (Reading/Listening Pen Mode), gap-fill text inputs render as Scribble-immune display pills until tapped by finger/mouse */
  penMode?: boolean;
  /** Controlled active gap-fill slot key currently mounted as a live <input> in Pen Mode */
  penEditingSlotKey?: string | null;
  /** Synchronously open a gap-fill blank for typing (must run inside a finger/mouse click gesture for iPadOS keyboard) */
  onOpenPenGapEdit?: (slotKey: string, questionId: string) => void;
  /** Close/dismiss the currently open gap-fill <input> in Pen Mode */
  onClosePenGapEdit?: (slotKey?: string, options?: { clearActiveQuestion?: boolean }) => void;
}

function renderFormattedText(text: string): React.ReactNode {
  if (!text) return null;
  const nodes: React.ReactNode[] = [];
  const regex =
    /\\\*|\*\*((?:\\\*|[^*\n]|\*(?!\*))+?)\*\*|\*(?!\*)((?:\\\*|[^*\n]|\*\*[^*\n]+?\*\*)+?)\*(?!\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (match[0] === "\\*") {
      nodes.push("*");
    } else if (match[1] !== undefined) {
      nodes.push(
        <strong key={key++} className="font-bold text-slate-900 dark:text-white">
          {renderFormattedText(match[1])}
        </strong>
      );
    } else if (match[2] !== undefined) {
      nodes.push(
        <em key={key++} className="italic">
          {renderFormattedText(match[2])}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function hasOptionTextSelection(target?: HTMLElement) {
  const selection = window.getSelection();
  const anchor = selection?.anchorNode?.parentElement;
  return Boolean(selection && !selection.isCollapsed &&
    anchor?.closest("[data-annotation-choice], [data-annotation-bank-text]") &&
    (!target || target.contains(anchor)));
}

function normalizeTokenId(raw: string): string {
  const trimmed = raw.trim();
  const m = trimmed.match(/^([A-Za-z]{1,4}|[ivxlcdmIVXLCDM]{1,5})[.):-]\s+/);
  return m ? m[1].trim() : trimmed;
}

function normalizeJudgementLabel(value: string): string {
  return getOptionDisplayParts(value, 0).label.replace(/\s+/g, " ").toUpperCase();
}

function getSelectedLettersForMultiGroup(
  questions: TestQuestion[],
  answers: Record<string, string>
): string[] {
  const unique = new Set<string>();
  const addChoiceLetter = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    unique.add(normalizeTokenId(trimmed).toUpperCase());
  };

  if (questions.length > 1) {
    for (const q of questions) {
      addChoiceLetter(answers[q.id] ?? "");
    }
    return [...unique];
  }
  const single = questions[0];
  if (!single) return [];
  const raw = (answers[single.id] ?? "").trim();
  if (!raw) return [];
  const parts = /^[A-Za-z][.):-]\s+\S/.test(raw)
    ? raw.split(/,\s*(?=[A-Z][.):-]\s+\S)/)
    : raw.split(",");
  for (const part of parts) {
    addChoiceLetter(part);
  }
  return [...unique];
}

export function QuestionGroupRenderer({
  group,
  diagram = group.diagram,
  questions,
  answers,
  flagged,
  graded,
  disabled = false,
  isEn,
  onAnswerChange,
  onAnswersPatch,
  onToggleFlag,
  onLocateEvidence,
  onJumpToTranscript,
  onListenEvidence,
  onOpenExplanation,
  canLocateEvidence = false,
  activeQuestionId = null,
  activeEvidenceQuestion = null,
  matchedEvidenceQuestionIds,
  fontSize = "base",
  penMode = false,
  penEditingSlotKey,
  onOpenPenGapEdit,
  onClosePenGapEdit,
}: QuestionGroupRendererProps) {
  const [activeDiagramQuestion, setActiveDiagramQuestion] = useState<string | null>(null);
  const [armedOptionId, setArmedOptionId] = useState<string | null>(null);
  const [dragOverQuestionId, setDragOverQuestionId] = useState<string | null>(null);
  const [explainLangOverride, setExplainLangOverride] = useState<"vi" | "en" | null>(null);
  const [localPenEditingSlotKey, setLocalPenEditingSlotKey] = useState<string | null>(null);

  // Responsive typography scale bound to A- / A / A+ toolbar control (#05)
  const bodySizeCls =
    fontSize === "sm"
      ? "text-xs leading-6"
      : fontSize === "lg"
      ? "text-base leading-8"
      : "text-sm leading-7";
  const listSizeCls =
    fontSize === "sm"
      ? "text-xs leading-7"
      : fontSize === "lg"
      ? "text-base leading-9"
      : "text-sm leading-8";
  const optionSizeCls =
    fontSize === "sm"
      ? "text-xs"
      : fontSize === "lg"
      ? "text-sm sm:text-base"
      : "text-xs sm:text-sm";
  const inlineInputSizeCls =
    fontSize === "sm"
      ? "h-10 lg:h-8 text-base lg:text-xs"
      : fontSize === "lg"
      ? "h-11 lg:h-10 text-base lg:text-base"
      : "h-10 lg:h-9 text-base lg:text-sm";
  const tableSizeCls =
    fontSize === "sm"
      ? "text-xs"
      : fontSize === "lg"
      ? "text-sm sm:text-base"
      : "text-xs sm:text-sm";

  const questionByNumber = useMemo(
    () => new Map(questions.map((q) => [q.number, q])),
    [questions]
  );

  const detailById = useMemo(() => {
    const map = new Map<string, QuestionGradeDetail>();
    for (const d of graded?.details ?? []) {
      map.set(d.questionId, d);
    }
    return map;
  }, [graded]);

  const isGraded = Boolean(graded);
  const isLocked = isGraded || disabled;
  const isPenGapPillMode = Boolean(penMode && !isLocked);
  const resolvedPenEditingSlotKey =
    penEditingSlotKey !== undefined ? penEditingSlotKey : localPenEditingSlotKey;

  const handlePenPillPointerDown = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.dataset.lastPointerType = e.pointerType;
  }, []);

  const openPenGapSlot = useCallback(
    (slotKey: string, questionId: string, triggerEl?: HTMLButtonElement | null) => {
      if (isLocked) return;
      if (triggerEl?.dataset.lastPointerType === "pen") {
        delete triggerEl.dataset.lastPointerType;
        return;
      }
      if (triggerEl) {
        delete triggerEl.dataset.lastPointerType;
      }
      if (onOpenPenGapEdit) {
        onOpenPenGapEdit(slotKey, questionId);
        return;
      }
      flushSync(() => {
        setLocalPenEditingSlotKey(slotKey);
      });
      const escaped =
        typeof CSS !== "undefined" && typeof CSS.escape === "function"
          ? CSS.escape(slotKey)
          : slotKey;
      const input = document.querySelector<HTMLInputElement>(`[data-pen-gap-input="${escaped}"]`);
      if (input && !input.disabled) {
        input.focus();
        const len = input.value.length;
        try {
          input.setSelectionRange(len, len);
        } catch {
          // Ignore on unsupported input types
        }
      }
    },
    [isLocked, onOpenPenGapEdit],
  );

  const closePenGapSlot = useCallback(
    (slotKey?: string, options?: { clearActiveQuestion?: boolean }) => {
      if (onClosePenGapEdit) {
        onClosePenGapEdit(slotKey, options);
        return;
      }
      setLocalPenEditingSlotKey((prev) => (!slotKey || prev === slotKey ? null : prev));
    },
    [onClosePenGapEdit],
  );
  const rangeLabel =
    group.questionRange.start === group.questionRange.end
      ? isEn
        ? `Question ${group.questionRange.start}`
        : `Câu ${group.questionRange.start}`
      : isEn
      ? `Questions ${group.questionRange.start}–${group.questionRange.end}`
      : `Câu hỏi ${group.questionRange.start}–${group.questionRange.end}`;

  const wordLimitBadge = formatWordLimitDirective(
    group.wordLimit,
    isEn ? "en" : "vi"
  );

  // Derive bank items for bank-backed question types
  const bankItems: QuestionGroupOption[] = useMemo(() => {
    if (group.answerBank && group.answerBank.length > 0) {
      return group.answerBank.map((item) => ({ ...item, text: cleanReadingBankText(item.text) }));
    }
    const firstOpts = questions[0]?.options ?? [];
    if (firstOpts.length > 0) {
      return firstOpts.map((opt, idx) => {
        const item = parseOptionToBankItem(opt, idx);
        return { ...item, text: cleanReadingBankText(item.text) };
      });
    }
    return [];
  }, [group.answerBank, questions]);

  const bankById = useMemo(
    () => new Map(bankItems.map((item) => [item.id, item])),
    [bankItems]
  );

  // Track which bank IDs are already assigned across this group's questions
  const usedBankMap = useMemo(() => {
    const map = new Map<string, string>(); // optionId -> first questionId
    for (const q of questions) {
      const val = (answers[q.id] ?? "").trim();
      if (val) {
        const token = normalizeTokenId(val);
        if (!map.has(token)) {
          map.set(token, q.id);
        }
      }
    }
    return map;
  }, [answers, questions]);

  const effectiveAllowReuse = useMemo(
    () => resolveGroupAllowReuse(group, questions.length, bankItems.length),
    [group, questions.length, bankItems.length],
  );
  const isSingleUseBank = !effectiveAllowReuse;

  const assignBankOptionToQuestion = (qId: string, optionId: string) => {
    if (isLocked) return;
    const cleanId = optionId.trim();
    if (!bankById.has(cleanId)) return;
    const assignedQuestionId = usedBankMap.get(cleanId);
    if (isSingleUseBank && assignedQuestionId && assignedQuestionId !== qId) return;

    onAnswersPatch({ [qId]: cleanId });
    setArmedOptionId(null);
    setDragOverQuestionId(null);
  };

  const renderFlagButton = (q: TestQuestion) => {
    if (isGraded) return null;
    const isFlagged = Boolean(flagged[q.id]);
    return (
      <button
        type="button"
        disabled={disabled}
        aria-disabled={disabled || undefined}
        onClick={() => {
          if (disabled) return;
          onToggleFlag(q.id);
        }}
        aria-pressed={isFlagged}
        aria-label={
          isEn
            ? `Flag question ${q.number} for review`
            : `Đánh dấu câu ${q.number} để xem lại`
        }
        title={
          disabled
            ? isEn
              ? "Loading saved draft..."
              : "Đang tải bản nháp..."
            : isEn
            ? "Flag for review"
            : "Đánh dấu xem lại"
        }
        className={`inline-flex h-11 w-11 lg:h-8 lg:w-8 shrink-0 items-center justify-center rounded-lg transition focus-visible:outline-2 focus-visible:outline-emerald-600 ${
          disabled
            ? "cursor-not-allowed opacity-45"
            : "cursor-pointer"
        } ${
          isFlagged
            ? "bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300"
            : "text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        }`}
      >
        <Flag className="h-3.5 w-3.5" />
      </button>
    );
  };

  const formatAcceptedAnswer = (detail: QuestionGradeDetail) => {
    if (bankById.size > 0 && detail.acceptedAnswers.length === 1) {
      const token = normalizeTokenId(detail.acceptedAnswers[0]);
      const opt = bankById.get(token);
      if (opt && opt.text !== opt.id) {
        return `${opt.id}. ${opt.text}`;
      }
    }
    return detail.acceptedAnswers.join(" / ");
  };

  const renderQuestionNumberBadge = (q: TestQuestion, allowJump = true) => {
    const detail = detailById.get(q.id);
    const content = diagramNumber(q, false);
    const isActive = activeEvidenceQuestion === q.number;

    if (!detail) {
      return (
        <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-slate-100 px-1.5 text-[11px] font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
          {content}
        </span>
      );
    }

    const canJumpListening = Boolean(allowJump && onJumpToTranscript && detail.evidence?.length);
    const canJumpReading = Boolean(allowJump && !detail.sectionId && onLocateEvidence && canLocateEvidence);
    const isClickable = canJumpListening || canJumpReading;

    const statusCls = detail.isCorrect
      ? "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 dark:border-emerald-500 dark:bg-emerald-600"
      : "border-red-800 bg-red-800 text-white hover:bg-red-900 dark:border-red-700 dark:bg-red-800";
    const activeCls = isActive
      ? "ring-2 ring-emerald-500 ring-offset-1 dark:ring-offset-slate-900"
      : "";

    if (isClickable) {
      const label = canJumpListening
        ? isEn
          ? `Play evidence for question ${q.number}`
          : `Nghe dẫn chứng câu ${q.number}`
        : isEn
        ? `View evidence in passage · Question ${q.number}${detail.sectionRef ? ` (${detail.sectionRef})` : ""}`
        : `Xem đoạn chứa đáp án · Câu ${q.number}${detail.sectionRef ? ` (${detail.sectionRef})` : ""}`;

      return (
        <button
          type="button"
          data-question-badge={q.number}
          onClick={(e) => {
            e.stopPropagation();
            if (canJumpListening && onJumpToTranscript) {
              onJumpToTranscript(detail);
            } else if (onLocateEvidence) {
              onLocateEvidence(detail);
            }
          }}
          aria-label={label}
          title={label}
          className={`inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md border px-1.5 text-[11px] font-bold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-600 ${statusCls} ${activeCls}`}
        >
          {content}
        </button>
      );
    }

    return (
      <span
        className={`inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md border px-1.5 text-[11px] font-bold ${statusCls} ${activeCls}`}
      >
        {content}
      </span>
    );
  };

  const renderExplanationText = (detail: QuestionGradeDetail) => {
    const hasBilingual = Boolean(detail.explanation_vi?.trim() && detail.explanation_en?.trim());
    const explainEn = explainLangOverride ? explainLangOverride === "en" : isEn;
    const activeLang = explainEn && detail.explanation_en?.trim() ? "en" : "vi";
    const langToggle = hasBilingual ? (
      <div
        role="group"
        aria-label={isEn ? "Explanation language" : "Ngôn ngữ giải thích"}
        className="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5 text-[10px] font-bold dark:border-slate-700 dark:bg-slate-900"
      >
        <button
          type="button"
          aria-pressed={activeLang === "vi"}
          onClick={(e) => {
            e.stopPropagation();
            setExplainLangOverride("vi");
          }}
          className={`rounded px-1.5 py-0.5 transition cursor-pointer ${
            activeLang === "vi"
              ? "bg-emerald-600 text-white"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          }`}
        >
          VI
        </button>
        <button
          type="button"
          aria-pressed={activeLang === "en"}
          onClick={(e) => {
            e.stopPropagation();
            setExplainLangOverride("en");
          }}
          className={`rounded px-1.5 py-0.5 transition cursor-pointer ${
            activeLang === "en"
              ? "bg-emerald-600 text-white"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          }`}
        >
          EN
        </button>
      </div>
    ) : null;

    if (detail.sectionId) {
      const listeningExplanation = getReviewExplanation(detail.explanation_vi, detail.explanation_en, explainEn);
      return <div className="space-y-1">
        <p data-annotatable><strong>{isEn ? "Your answer" : "Bạn trả lời"}</strong> · {detail.userAnswer || (isEn ? "Unanswered" : "Bỏ trống")}</p>
        <p data-annotatable><strong>{isEn ? "Correct answer" : "Đáp án"}</strong> · {detail.acceptedAnswers.join(" / ")}</p>
        {listeningExplanation && (
          <div lang={activeLang} className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-slate-900 dark:text-white">
                {activeLang === "en" ? "Explanation" : "Giải thích"}
              </p>
              {langToggle}
            </div>
            <ExplanationMarkdown content={listeningExplanation} />
          </div>
        )}
        {detail.evidence?.map(e => <div key={e.transcriptId}>
          <p data-annotatable>{e.text}</p>
          {onListenEvidence && <button type="button" className="font-semibold underline cursor-pointer" onClick={() => onListenEvidence(detail, e)}>{isEn ? "Listen to Evidence" : "Nghe dẫn chứng"}</button>}
        </div>)}
        {detail.distractors?.map((option, i) => {
          const distractorText = getReviewExplanation(option.explanation_vi, option.explanation_en, explainEn);
          const distractorLang = explainEn && option.explanation_en?.trim() ? "en" : "vi";
          return (
            <div key={i}>
              <span data-annotatable>
                <strong>{option.value}</strong>
                {distractorText ? <> · <span lang={distractorLang}>{renderExplanationInline(distractorText)}</span></> : null}
              </span>
            </div>
          );
        })}
      </div>;
    }
    const rawExplanation = getReviewExplanation(detail.explanation_vi, detail.explanation_en, explainEn);
    const hasInlineMatch = Boolean(matchedEvidenceQuestionIds?.has(detail.questionId));
    const explanation = rawExplanation
      ? condenseReviewExplanation(rawExplanation, hasInlineMatch)
      : "";
    if (!explanation) return null;

    const structured = parseStructuredExplanation(explanation);
    const locateButton = onLocateEvidence ? (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onLocateEvidence(detail);
        }}
        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-emerald-900/70 cursor-pointer"
      >
        {isEn ? "Locate in passage" : "Xem trong bài đọc"}
      </button>
    ) : null;

    if (structured.quote) {
      return (
        <div className="space-y-1.5" data-annotatable>
          <div className="rounded-md border border-emerald-200/80 bg-emerald-50/70 px-2.5 py-1.5 text-slate-800 dark:border-emerald-900/80 dark:bg-emerald-950/40 dark:text-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <strong className="text-emerald-800 dark:text-emerald-300">
                {isEn
                  ? structured.paragraphLabel
                    ? `Evidence (${structured.paragraphLabel}):`
                    : "Evidence in passage:"
                  : structured.paragraphLabel
                  ? `Dẫn chứng (${structured.paragraphLabel}):`
                  : "Dẫn chứng trong bài:"}
              </strong>
              <div className="flex items-center gap-1.5">
                {langToggle}
                {locateButton}
              </div>
            </div>
            <p className="mt-0.5 italic text-slate-700 dark:text-slate-200">
              “{renderExplanationInline(structured.quote)}”
            </p>
          </div>
          {structured.reasoning && (
            <div lang={activeLang} className="space-y-1 text-slate-700 dark:text-slate-300">
              <p className="font-semibold text-slate-900 dark:text-white">
                {activeLang === "en" ? "Explanation:" : "Giải thích (VI):"}
              </p>
              <ExplanationMarkdown content={structured.reasoning} />
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-2">
        <div lang={activeLang} className="space-y-1 text-slate-700 dark:text-slate-300">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-slate-900 dark:text-white">
              {activeLang === "en" ? "Explanation:" : "Giải thích (VI):"}
            </p>
            {langToggle}
          </div>
          <ExplanationMarkdown content={explanation} />
        </div>
        {locateButton && <div>{locateButton}</div>}
      </div>
    );
  };

  const renderExplainPill = (detail: QuestionGradeDetail, inlineMode = false) => {
    const hasListeningBody = Boolean(detail.sectionId);
    const rawExplanation = getReviewExplanation(detail.explanation_vi, detail.explanation_en, isEn);
    if (!hasListeningBody && !rawExplanation && !detail.sectionRef) return null;

    if (onOpenExplanation) {
      return (
        <button
          type="button"
          data-no-annotation
          onClick={(e) => {
            e.stopPropagation();
            onOpenExplanation(detail);
          }}
          className={`inline-flex select-none items-center gap-0.5 rounded-md border border-sky-200/90 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold italic text-sky-800 transition hover:bg-sky-100 cursor-pointer dark:border-sky-800/80 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-sky-900/60 ${
            inlineMode ? "align-middle" : ""
          }`}
        >
          <span>{isEn ? "Explain more" : "Giải thích"}</span>
          <ChevronRight className="h-3 w-3 shrink-0" />
        </button>
      );
    }

    return (
      <details
        className={`group/explain ${
          inlineMode
            ? "inline-block align-middle open:basis-full open:mt-1.5"
            : "inline-block open:basis-full open:w-full"
        }`}
      >
        <summary
          data-no-annotation
          className="inline-flex list-none select-none items-center gap-0.5 rounded-md border border-sky-200/90 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold italic text-sky-800 transition hover:bg-sky-100 cursor-pointer dark:border-sky-800/80 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-sky-900/60 [&::-webkit-details-marker]:hidden"
        >
          <span>{isEn ? "Explain more" : "Giải thích"}</span>
          <ChevronRight className="h-3 w-3 shrink-0 transition-transform group-open/explain:rotate-90" />
        </summary>
        <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50/90 px-3 py-2 text-xs leading-relaxed text-slate-700 space-y-1.5 dark:border-slate-800 dark:bg-slate-950/80 dark:text-slate-300">
          {detail.sectionRef && !onLocateEvidence && (
            <p data-annotatable className="text-emerald-800 dark:text-emerald-300">
              <strong>{isEn ? "Evidence:" : "Đoạn chứa đáp án:"}</strong>{" "}
              {detail.sectionRef}
            </p>
          )}
          {renderExplanationText(detail)}
        </div>
      </details>
    );
  };

  const renderCompactInlineReview = (q: TestQuestion, showNumber = false) => {
    const detail = detailById.get(q.id);
    if (!detail) return null;
    return (
      <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
        {showNumber && renderQuestionNumberBadge(q)}
        {detail.isCorrect ? (
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
            <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.75]" />
            {isEn ? "Correct" : "Chính xác"}
          </span>
        ) : (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <X className="h-3.5 w-3.5 shrink-0 stroke-[2.75] text-red-700 dark:text-red-400" />
            <span className="font-bold italic text-slate-900 dark:text-white">
              {isEn ? "Answer:" : "Đáp án:"}{" "}
              <span data-annotatable className="select-text">
                {formatAcceptedAnswer(detail)}
              </span>
            </span>
          </span>
        )}
        {detail.wordLimitExceeded && (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-300">
            <AlertTriangle className="h-3 w-3" />
            {isEn ? "Word limit exceeded" : "Vượt giới hạn số từ"}
          </span>
        )}
        {renderExplainPill(detail, false)}
      </div>
    );
  };

  // =========================================================================
  // INLINE BLANK (TEXT INPUT) FOR COMPLETION TYPES
  // =========================================================================
  const renderInlineTextBlank = (q: TestQuestion) => {
    const val = answers[q.id] ?? "";
    const detail = detailById.get(q.id);
    const effectiveLimit: QuestionWordLimit | undefined =
      parseWordLimitFromText(q.prompt) ?? group.wordLimit;
    const warning = checkWordLimitSoftWarning(val, effectiveLimit, isEn);

    const borderCls = detail
      ? detail.isCorrect
        ? "border-emerald-500 bg-emerald-50/70 text-emerald-950 dark:border-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-100"
        : "border-slate-300 bg-white text-red-900 dark:border-slate-700 dark:bg-slate-950 dark:text-red-200"
      : warning.exceeded
      ? "border-amber-500 bg-amber-50/60 text-slate-900 ring-2 ring-amber-400/30 dark:border-amber-500 dark:bg-amber-950/40 dark:text-white"
      : "border-slate-300 bg-white text-slate-900 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white";

    const isActive = activeQuestionId === q.id;
    const slotKey = q.id;
    const isPenEditingThis = isPenGapPillMode && resolvedPenEditingSlotKey === slotKey;
    const ariaLabel = isEn ? `Answer for question ${q.number}` : `Đáp án câu ${q.number}`;
    const placeholderText = isLocked ? "" : isEn ? "Type answer" : "Nhập đáp án";

    return (
      <span
        id={`question-card-${q.id}`}
        data-active-question={isActive ? "true" : undefined}
        data-pen-ignore-text="true"
        className={`ml-1 mr-0.5 my-0.5 inline-flex flex-wrap items-center gap-1.5 align-middle normal-case tracking-normal rounded-lg transition ${
          isActive
            ? "bg-emerald-50/80 ring-2 ring-offset-2 ring-emerald-500/75 dark:bg-emerald-950/50 dark:ring-emerald-400/75 dark:ring-offset-slate-900"
            : ""
        }`}
      >
        <span className="inline-flex flex-nowrap items-center gap-1.5">
          {renderQuestionNumberBadge(q)}
          {detail && (
            detail.isCorrect ? (
              <Check
                aria-label={isEn ? "Correct" : "Chính xác"}
                className="h-3.5 w-3.5 shrink-0 stroke-[2.75] text-emerald-600 dark:text-emerald-400"
              />
            ) : (
              <X
                aria-label={isEn ? "Incorrect" : "Chưa đúng"}
                className="h-3.5 w-3.5 shrink-0 stroke-[2.75] text-red-700 dark:text-red-400"
              />
            )
          )}
          {isPenGapPillMode && !isPenEditingThis ? (
            <button
              type="button"
              data-pen-gap-trigger="true"
              data-pen-gap-slot={slotKey}
              aria-label={ariaLabel}
              onPointerDown={handlePenPillPointerDown}
              onClick={(e) => openPenGapSlot(slotKey, q.id, e.currentTarget)}
              className={`inline-flex w-36 sm:w-40 max-w-full items-center rounded-lg border px-2.5 text-left font-semibold transition focus:outline-none focus-visible:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-500/20 cursor-pointer ${inlineInputSizeCls} ${borderCls}`}
            >
              <span
                className={`block w-full truncate ${
                  val ? "" : "font-normal text-slate-400 dark:text-slate-500"
                }`}
              >
                {val || placeholderText}
              </span>
            </button>
          ) : isPenEditingThis ? (
            <span
              data-pen-gap-editor="true"
              className="relative inline-flex w-36 sm:w-40 max-w-full items-center"
            >
              <input
                type="text"
                data-pen-gap-input={slotKey}
                disabled={isLocked}
                value={val}
                enterKeyHint="done"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                onChange={(e) => onAnswerChange(q.id, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === "Escape") {
                    e.preventDefault();
                    closePenGapSlot(slotKey, { clearActiveQuestion: true });
                  }
                }}
                onBlur={(e) => {
                  const nextTarget = e.relatedTarget;
                  if (
                    nextTarget instanceof Element &&
                    nextTarget.closest('[data-pen-gap-editor="true"]')
                  ) {
                    return;
                  }
                  closePenGapSlot(slotKey);
                }}
                aria-label={ariaLabel}
                aria-invalid={warning.exceeded || (detail ? !detail.isCorrect : undefined)}
                placeholder={placeholderText}
                className={`w-full rounded-lg border pl-2.5 pr-8 font-semibold transition focus:outline-none ${inlineInputSizeCls} ${borderCls}`}
              />
              <button
                type="button"
                tabIndex={-1}
                aria-label={isEn ? "Done typing" : "Xong"}
                title={isEn ? "Done typing" : "Xong"}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => closePenGapSlot(slotKey, { clearActiveQuestion: true })}
                className="absolute right-1 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md bg-emerald-600 text-white transition hover:bg-emerald-700 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5 stroke-[2.75]" />
              </button>
            </span>
          ) : (
            <input
              type="text"
              disabled={isLocked}
              value={val}
              onChange={(e) => onAnswerChange(q.id, e.target.value)}
              aria-label={ariaLabel}
              aria-invalid={warning.exceeded || (detail ? !detail.isCorrect : undefined)}
              placeholder={placeholderText}
              className={`w-36 sm:w-40 max-w-full rounded-lg border px-2.5 font-semibold transition focus:outline-none ${inlineInputSizeCls} ${borderCls}`}
            />
          )}
        </span>
        {!isLocked && warning.wordCount > 0 && effectiveLimit?.maxWords ? (
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
              warning.exceeded
                ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
            }`}
            title={warning.message}
          >
            {warning.exceeded && <AlertTriangle className="h-3 w-3" />}
            {warning.wordCount}/{effectiveLimit.maxWords}
            {effectiveLimit.allowNumber ? "+" : ""}
          </span>
        ) : null}
        {!isLocked && warning.exceeded && warning.message ? (
          <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
            {warning.message}
          </span>
        ) : null}
        {detail?.wordLimitExceeded ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-300">
            <AlertTriangle className="h-3 w-3" />
            {isEn ? "Word limit exceeded" : "Vượt giới hạn số từ"}
          </span>
        ) : null}
        {detail && !detail.isCorrect ? (
          <span className="text-xs font-bold italic text-slate-900 dark:text-white">
            {isEn ? "Answer:" : "Đáp án:"}{" "}
            <span data-annotatable className="select-text">
              {formatAcceptedAnswer(detail)}
            </span>
          </span>
        ) : null}
        {detail ? renderExplainPill(detail, true) : null}
      </span>
    );
  };

  // =========================================================================
  // INLINE DROP / CLICK-TO-PLACE BLANK FOR WORD BANK & SENTENCE ENDINGS
  // =========================================================================
  const renderInlineBankBlank = (q: TestQuestion) => {
    const rawVal = (answers[q.id] ?? "").trim();
    const tokenId = rawVal ? normalizeTokenId(rawVal) : "";
    const placedOpt = tokenId ? bankById.get(tokenId) : undefined;
    const detail = detailById.get(q.id);
    const hasExternalBadge = Boolean(detail);
    const isDropTarget = dragOverQuestionId === q.id;
    const isArmed = Boolean(armedOptionId) && !isLocked;

    const slotCls = detail
      ? detail.isCorrect
        ? "border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-200"
        : "border-red-300 bg-red-50/50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
      : isDropTarget
      ? "border-emerald-500 bg-emerald-50/90 ring-2 ring-emerald-500/40 dark:bg-emerald-950/60"
      : isArmed
      ? "border-emerald-500 border-dashed bg-emerald-50/40 hover:bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/30"
      : tokenId
      ? "border-emerald-500/80 bg-emerald-50/60 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100"
      : "border-dashed border-slate-300 bg-slate-50/80 text-slate-500 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-400";

    const isActive = activeQuestionId === q.id;
    return (
      <span
        id={`question-card-${q.id}`}
        data-active-question={isActive ? "true" : undefined}
        data-pen-ignore-text="true"
        onDragOver={(e) => {
          if (isLocked) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          if (dragOverQuestionId !== q.id) setDragOverQuestionId(q.id);
        }}
        onDragLeave={() => {
          if (dragOverQuestionId === q.id) setDragOverQuestionId(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (isLocked) return;
          const droppedId = e.dataTransfer.getData("text/plain") || armedOptionId;
          if (droppedId) {
            assignBankOptionToQuestion(q.id, droppedId);
          }
          setDragOverQuestionId(null);
        }}
        className={`mx-1 my-0.5 inline-flex flex-wrap items-center gap-1.5 align-middle normal-case tracking-normal rounded-lg transition ${
          isActive
            ? "bg-emerald-50/80 ring-2 ring-offset-2 ring-emerald-500/75 dark:bg-emerald-950/50 dark:ring-emerald-400/75 dark:ring-offset-slate-900"
            : ""
        }`}
      >
        {hasExternalBadge && renderQuestionNumberBadge(q)}
        {detail && (
          detail.isCorrect ? (
            <Check
              aria-label={isEn ? "Correct" : "Chính xác"}
              className="h-3.5 w-3.5 shrink-0 stroke-[2.75] text-emerald-600 dark:text-emerald-400"
            />
          ) : (
            <X
              aria-label={isEn ? "Incorrect" : "Chưa đúng"}
              className="h-3.5 w-3.5 shrink-0 stroke-[2.75] text-red-700 dark:text-red-400"
            />
          )
        )}
        <button
          type="button"
          data-bank-slot={q.id}
          disabled={isLocked}
          onClick={() => {
            if (isLocked) return;
            if (armedOptionId) {
              assignBankOptionToQuestion(q.id, armedOptionId);
            } else if (tokenId) {
              onAnswerChange(q.id, "");
            }
          }}
          onKeyDown={(e) => {
            if (isLocked) return;
            if ((e.key === "Backspace" || e.key === "Delete") && tokenId) {
              e.preventDefault();
              onAnswerChange(q.id, "");
            } else if (e.key === "Escape" && armedOptionId) {
              e.preventDefault();
              setArmedOptionId(null);
            }
          }}
          aria-label={
            tokenId
              ? isEn
                ? `Question ${q.number}, selected ${placedOpt ? `${placedOpt.id}. ${placedOpt.text}` : tokenId}. Press Delete or click to clear.`
                : `Câu ${q.number}, đã điền ${placedOpt ? `${placedOpt.id}. ${placedOpt.text}` : tokenId}. Nhấn Delete hoặc bấm để bỏ.`
              : isEn
              ? `Blank for question ${q.number}. Drop an option or select an option below then click here.`
              : `Ô trống câu ${q.number}. Kéo đáp án vào đây hoặc chọn đáp án bên dưới rồi bấm.`
          }
          className={`inline-flex ${
            isGraded
              ? "min-h-[34px]"
              : disabled
              ? "min-h-[44px] cursor-not-allowed opacity-60"
              : "min-h-[44px] cursor-pointer"
          } items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-emerald-600 ${slotCls}`}
        >
          {!hasExternalBadge && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-slate-300 bg-white px-1 text-[11px] font-bold text-slate-800 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100">
              {diagramNumber(q, false)}
            </span>
          )}
          {tokenId ? (
            <span className="max-w-[260px] truncate text-left">
              <strong className="mr-1 text-emerald-700 dark:text-emerald-400">
                {placedOpt?.id ?? tokenId}.
              </strong>
              {placedOpt && placedOpt.text !== placedOpt.id ? placedOpt.text : ""}
            </span>
          ) : (
            <span className="italic opacity-75">
              {isGraded
                ? isEn
                  ? "(blank)"
                  : "(bỏ trống)"
                : isArmed
                ? isEn
                  ? `Place ${armedOptionId}`
                  : `Điền ${armedOptionId}`
                : isEn
                ? "Drop or select"
                : "Kéo / chọn đáp án"}
            </span>
          )}
        </button>
        {!isLocked && tokenId && (
          <button
            type="button"
            onClick={() => onAnswerChange(q.id, "")}
            aria-label={
              isEn
                ? `Remove answer from question ${q.number}`
                : `Xóa đáp án khỏi câu ${q.number}`
            }
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        {detail && !detail.isCorrect ? (
          <span className="text-xs font-bold italic text-slate-900 dark:text-white">
            {isEn ? "Answer:" : "Đáp án:"}{" "}
            <span data-annotatable className="select-text">
              {formatAcceptedAnswer(detail)}
            </span>
          </span>
        ) : null}
        {detail ? renderExplainPill(detail, true) : null}
      </span>
    );
  };

  // =========================================================================
  // TEMPLATE RENDERER ({{n}} -> inline text input OR inline bank drop-zone)
  // =========================================================================
  const renderTemplateText = (
    text: string,
    mode: "input" | "bank"
  ): React.ReactNode => {
    const segments = parseTemplateSegments(text);
    const consumedLeadingPunct = new Map<number, string>();
    const output: React.ReactNode[] = [];

    for (let idx = 0; idx < segments.length; idx++) {
      const seg = segments[idx];
      if (seg.type === "text") {
        const trimmed = consumedLeadingPunct.get(idx) ?? seg.value;
        if (!trimmed) continue;
        output.push(
          <span key={idx} data-annotatable>
            {renderFormattedText(trimmed)}
          </span>
        );
        continue;
      }

      // Glue immediately trailing punctuation (e.g. ".", ",", ";", ":") to the blank
      // so punctuation never wraps orphaned onto a new line or floats after a gap.
      let trailingPunct = "";
      const nextSeg = segments[idx + 1];
      if (nextSeg && nextSeg.type === "text") {
        const punctMatch = nextSeg.value.match(/^([.,;:!?)}\]]+)/);
        if (punctMatch) {
          trailingPunct = punctMatch[1];
          consumedLeadingPunct.set(idx + 1, nextSeg.value.slice(trailingPunct.length));
        }
      }

      const q = questionByNumber.get(seg.number);
      const blankNode = !q ? (
        <span className="mx-1 inline-flex rounded bg-slate-100 px-1.5 py-0.5 text-xs font-mono text-slate-500 dark:bg-slate-800">
          [{seg.number}]
        </span>
      ) : mode === "bank" ? (
        renderInlineBankBlank(q)
      ) : (
        renderInlineTextBlank(q)
      );

      output.push(
        trailingPunct ? (
          <span key={idx} className="inline-flex flex-nowrap items-baseline whitespace-nowrap">
            {blankNode}
            <span className="select-none">{trailingPunct}</span>
          </span>
        ) : (
          <React.Fragment key={idx}>{blankNode}</React.Fragment>
        )
      );
    }

    return output;
  };

  // =========================================================================
  // INTERACTIVE ANSWER BANK TRAY (Summary Word Bank & Matching Sentence Endings)
  // =========================================================================
  const renderBankTray = (layout: "chips" | "stacked") => {
    if (bankItems.length === 0) return null;
    return (
      <div
        data-pen-anchor={`grp:${group.id}:bank`}
        className="mt-4 rounded-xl border border-slate-200 bg-slate-50/90 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-950/70"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <p className="text-xs italic text-slate-600 dark:text-slate-400">
              {isEn
                ? "Drag an option into a blank, or select an option and then click a blank."
                : "Kéo đáp án vào ô trống, hoặc bấm chọn đáp án bên dưới rồi bấm vào ô trống."}
            </p>
            {effectiveAllowReuse && (
              <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                {isEn
                  ? "NB You may use any option more than once."
                  : "Lưu ý (NB): Bạn có thể dùng một lựa chọn nhiều hơn một lần."}
              </p>
            )}
          </div>
          {armedOptionId && !isLocked && (
            <div
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
            >
              <span>
                {isEn
                  ? `Selected ${armedOptionId} — tap a blank`
                  : `Đang chọn ${armedOptionId} — bấm ô trống để điền`}
              </span>
              <button
                type="button"
                onClick={() => setArmedOptionId(null)}
                className="rounded p-0.5 hover:bg-emerald-200 dark:hover:bg-emerald-900 cursor-pointer"
                aria-label={isEn ? "Cancel selection" : "Hủy chọn"}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <div
          className={
            layout === "stacked"
              ? "flex flex-col gap-2"
              : "flex flex-wrap gap-2"
          }
          role="listbox"
          aria-label={isEn ? "Answer choices bank" : "Ngân hàng đáp án"}
        >
          {bankItems.map((opt) => {
            const usedByQId = usedBankMap.get(opt.id);
            const isDimmed = isSingleUseBank && Boolean(usedByQId);
            const isArmed = armedOptionId === opt.id;
            const disabled = isLocked || isDimmed;

            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={isArmed}
                aria-disabled={disabled}
                disabled={disabled}
                draggable={!disabled}
                onDragStart={(e) => {
                  if (disabled || hasOptionTextSelection(e.currentTarget)) {
                    e.preventDefault();
                    return;
                  }
                  e.dataTransfer.setData("text/plain", opt.id);
                  e.dataTransfer.effectAllowed = "move";
                  setArmedOptionId(opt.id);
                }}
                onDragEnd={() => setDragOverQuestionId(null)}
                onClick={(event) => {
                  if (disabled || hasOptionTextSelection(event.currentTarget)) return;
                  setArmedOptionId((prev) => (prev === opt.id ? null : opt.id));
                }}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-emerald-600 ${
                  layout === "stacked" ? "w-full" : ""
                } ${
                  isDimmed
                    ? "border-slate-200 bg-slate-100/80 text-slate-400 line-through opacity-50 cursor-not-allowed dark:border-slate-800 dark:bg-slate-900 dark:text-slate-600"
                    : isArmed
                    ? "border-emerald-600 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-500/30 dark:border-emerald-500 dark:bg-emerald-950/70 dark:text-emerald-100 cursor-pointer"
                    : "border-slate-200 bg-white text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-emerald-600 cursor-grab active:cursor-grabbing"
                }`}
              >
                {!disabled && (
                  <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                )}
                <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 px-1.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {opt.id}
                </span>
                <span data-annotatable data-annotation-bank-text className="select-text leading-snug">
                  {opt.text !== opt.id ? renderFormattedText(opt.text) : opt.id}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  // =========================================================================
  // RENDER BODY BY QUESTION TYPE
  // =========================================================================
  const renderGroupBody = () => {
    const type: QuestionType = group.type;

    // 1. TFNG / YNNG / MCQ (Single Choice) / CHOICE-BASED MAP LABELLING
    const isChoiceMapLabelling =
      type === "map_labelling" &&
      (bankItems.length > 0 ||
        questions.some((q) => Boolean(q.options && q.options.length > 0)));
    if (
      type === "tfng" ||
      type === "ynng" ||
      type === "mcq" ||
      isChoiceMapLabelling
    ) {
      return (
        <div className="space-y-5">
          {questions.map((q) => {
            const val = answers[q.id] ?? "";
            const detail = detailById.get(q.id);
            const cleanedPrompt =
              type === "map_labelling"
                ? stripLegacyPromptPrefix(q.prompt)
                : q.prompt;
            const judgementLabels =
              type === "tfng" ? ["TRUE", "FALSE", "NOT GIVEN"] :
              type === "ynng" ? ["YES", "NO", "NOT GIVEN"] : undefined;
            const storedOptions = q.options ?? [];
            const opts = judgementLabels
              ? judgementLabels.map((label) =>
                  storedOptions.find((option) => normalizeJudgementLabel(option) === label
                  ) ?? label
                )
              : storedOptions.length > 0
                ? storedOptions
                : bankItems.map((b) => b.text !== b.id ? `${b.id}. ${b.text}` : b.id);

            const isActive = activeQuestionId === q.id;
            return (
              <fieldset
                key={q.id}
                id={`question-card-${q.id}`}
                data-active-question={isActive ? "true" : undefined}
                className={`rounded-xl border p-4 transition ${
                  detail
                    ? detail.isCorrect
                      ? "border-emerald-300 bg-emerald-50/30 dark:border-emerald-800 dark:bg-emerald-950/20"
                      : "border-red-300 bg-red-50/30 dark:border-red-900 dark:bg-red-950/20"
                    : "border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900/60"
                } ${
                  isActive
                    ? "ring-2 ring-emerald-500/75 border-emerald-500/80 dark:ring-emerald-400/75 dark:border-emerald-500/80"
                    : ""
                }`}
              >
                <div data-pen-anchor={`q:${q.id}:body`}>
                <div className="flex items-start justify-between gap-3">
                  <legend className={`flex items-start gap-2.5 font-medium text-slate-900 dark:text-white ${bodySizeCls}`}>
                    <span className="mt-0.5 inline-flex shrink-0">
                      {renderQuestionNumberBadge(q)}
                    </span>
                    <span data-annotatable>{renderFormattedText(cleanedPrompt)}</span>
                  </legend>
                  {renderFlagButton(q)}
                </div>

                <div
                  role="radiogroup"
                  aria-label={isEn ? `Choices for question ${q.number}` : `Lựa chọn câu ${q.number}`}
                  className="mt-3 space-y-2 pl-0 sm:pl-8"
                >
                  {opts.map((rawOpt, optIdx) => {
                    const parts = getOptionDisplayParts(rawOpt, optIdx);
                    const isSelected = judgementLabels
                      ? normalizeJudgementLabel(val) === judgementLabels[optIdx]
                      : val === parts.value;
                    const isCorrectOption = Boolean(
                      detail &&
                        detail.acceptedAnswers.some((acc) => {
                          if (judgementLabels) {
                            return normalizeJudgementLabel(acc) === judgementLabels[optIdx];
                          }
                          const normAcc = acc.trim().toLowerCase();
                          return (
                            normAcc === parts.value.trim().toLowerCase() ||
                            normAcc === parts.letter.trim().toLowerCase() ||
                            normAcc === parts.label.trim().toLowerCase()
                          );
                        })
                    );
                    const isWrongSelected = Boolean(detail && isSelected && !detail.isCorrect);
                    const isCorrectSelected = Boolean(detail && isSelected && detail.isCorrect);
                    const isMissedCorrect = Boolean(detail && !isSelected && !detail.isCorrect && isCorrectOption);
                    return (
                      <button
                        key={rawOpt}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        disabled={isLocked}
                        title={
                          !isLocked && isSelected
                            ? isEn
                              ? "Click again to clear"
                              : "Bấm lại để bỏ chọn"
                            : undefined
                        }
                        onClick={() => {
                          if (isLocked || hasOptionTextSelection()) return;
                          onAnswerChange(q.id, isSelected ? "" : parts.value);
                        }}
                        className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl border px-3.5 py-2 text-left font-medium transition focus-visible:outline-2 focus-visible:outline-emerald-600 ${optionSizeCls} ${
                          isGraded
                            ? "cursor-default"
                            : disabled
                            ? "cursor-not-allowed opacity-60"
                            : "cursor-pointer"
                        } ${
                          isWrongSelected
                            ? "border-red-500 bg-red-50 text-red-950 dark:border-red-500/80 dark:bg-red-950/50 dark:text-red-100"
                            : isMissedCorrect
                            ? "border-dashed border-emerald-500 bg-emerald-50/70 text-emerald-950 dark:border-emerald-500/80 dark:bg-emerald-950/40 dark:text-emerald-100"
                            : isCorrectSelected || (!detail && isSelected)
                            ? "border-emerald-600 bg-emerald-50 text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-100"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 disabled:hover:border-slate-200 disabled:hover:bg-white dark:border-slate-700/80 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-slate-600"
                        }`}
                      >
                        {!judgementLabels && (
                          <span
                            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                              isWrongSelected
                                ? "bg-red-600 text-white"
                                : isCorrectSelected || isMissedCorrect || (!detail && isSelected)
                                ? "bg-emerald-600 text-white"
                                : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                          >
                            {parts.letter}
                          </span>
                        )}
                        <span
                          aria-hidden="true"
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                            isWrongSelected
                              ? "border-red-600 dark:border-red-400"
                              : isCorrectSelected || isMissedCorrect || (!detail && isSelected)
                              ? "border-emerald-600 dark:border-emerald-400"
                              : "border-slate-300 dark:border-slate-600"
                          }`}
                        >
                          {isSelected && (
                            <span
                              className={`h-2 w-2 rounded-full ${
                                isWrongSelected
                                  ? "bg-red-600 dark:bg-red-400"
                                  : "bg-emerald-600 dark:bg-emerald-400"
                              }`}
                            />
                          )}
                        </span>
                        <span data-annotatable data-annotation-choice className="flex-1 select-text leading-snug">
                          {renderFormattedText(cleanReadingBankText(parts.label))}
                        </span>
                        {isMissedCorrect && (
                          <span className="shrink-0 rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {isEn ? "Key" : "Đáp án"}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                </div>

                {renderCompactInlineReview(q)}
              </fieldset>
            );
          })}
        </div>
      );
    }

    // 2. MCQ MULTI ("Choose TWO / THREE letters", 1 group occupying multiple question numbers)
    if (type === "mcq_multi") {
      const maxSelections = Math.max(
        1,
        group.maxSelections ?? (questions.length > 1 ? questions.length : 2)
      );
      const selectedValues = getSelectedLettersForMultiGroup(questions, answers);
      const atLimit = selectedValues.length >= maxSelections;
      const stem = group.sharedPrompt || questions[0]?.prompt || "";
      const opts =
        group.answerBank && group.answerBank.length > 0
          ? group.answerBank.map((b) =>
              b.text !== b.id ? `${b.id}. ${b.text}` : b.id
            )
          : questions[0]?.options ?? [];

      const toggleOption = (optLetter: string) => {
        if (isLocked) return;
        const normalizedLetter = optLetter.trim().toUpperCase();
        const already = selectedValues.includes(normalizedLetter);
        if (!already && atLimit) return;

        const nextSelected = already
          ? selectedValues.filter((v) => v !== normalizedLetter)
          : [...selectedValues, normalizedLetter];

        if (questions.length > 1) {
          const patch: Record<string, string> = {};
          questions.forEach((q, idx) => {
            patch[q.id] = nextSelected[idx] ?? "";
          });
          onAnswersPatch(patch);
        } else if (questions[0]) {
          onAnswerChange(questions[0].id, nextSelected.join(", "));
        }
      };

      const isMultiGroupActive = Boolean(
        activeQuestionId && questions.some((q) => q.id === activeQuestionId),
      );
      return (
        <div
          id={questions[0] ? `question-card-${questions[0].id}` : undefined}
          data-question-group-card="true"
          data-question-ids={questions.map((q) => q.id).join(",")}
          data-active-question={isMultiGroupActive ? "true" : undefined}
          className={`space-y-4 rounded-xl transition ${
            isMultiGroupActive
              ? "p-2 -m-2 bg-emerald-50/40 ring-2 ring-emerald-500/75 dark:bg-emerald-950/25 dark:ring-emerald-400/75"
              : ""
          }`}
        >
          {/* Hidden scroll anchors for extra numbers in the multi-choice group */}
          {questions.slice(1).map((q) => (
            <span
              key={q.id}
              id={`question-card-${q.id}`}
              data-focus-target={questions[0] ? `question-card-${questions[0].id}` : undefined}
              className="sr-only"
            />
          ))}

          <div data-pen-anchor={`grp:${group.id}:body`} className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <div className="flex shrink-0 items-center gap-1 pt-0.5">
                {questions.map((q) => (
                  <React.Fragment key={q.id}>{renderQuestionNumberBadge(q)}</React.Fragment>
                ))}
              </div>
              <p className={`font-medium text-slate-900 dark:text-white ${bodySizeCls}`} data-annotatable>
                {renderFormattedText(stem)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={atLimit ? "default" : "secondary"}>
                {isEn
                  ? `${selectedValues.length}/${maxSelections} selected`
                  : `Đã chọn ${selectedValues.length}/${maxSelections}`}
              </Badge>
              {questions[0] && renderFlagButton(questions[0])}
            </div>
          </div>

          <div
            role="group"
            aria-label={
              isEn
                ? `Choose ${maxSelections} options for ${rangeLabel}`
                : `Chọn ${maxSelections} đáp án cho ${rangeLabel}`
            }
            className="space-y-2"
          >
            {(() => {
              const expectedLetters = new Set<string>();
              if (isGraded) {
                for (const q of questions) {
                  const d = detailById.get(q.id);
                  for (const acc of d?.acceptedAnswers ?? []) {
                    for (const tok of acc.split(/[,|&/]+|\band\b/i)) {
                      const letter = normalizeTokenId(tok).toUpperCase();
                      if (letter) expectedLetters.add(letter);
                    }
                  }
                }
              }

              return opts.map((rawOpt, optIdx) => {
                const parts = getOptionDisplayParts(rawOpt, optIdx);
                const optLetter = parts.letter.toUpperCase();
                const isSelected = selectedValues.includes(optLetter);
                const isDisabled = isLocked || (!isSelected && atLimit);
                const isExpectedKey = isGraded && expectedLetters.has(optLetter);

                let btnCls =
                  "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 cursor-pointer";
                if (isGraded) {
                  if (isSelected && isExpectedKey) {
                    btnCls =
                      "border-emerald-600 bg-emerald-50 text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-100";
                  } else if (isSelected && !isExpectedKey) {
                    btnCls =
                      "border-red-500 bg-red-50 text-red-950 dark:border-red-500 dark:bg-red-950/50 dark:text-red-100";
                  } else if (!isSelected && isExpectedKey) {
                    btnCls =
                      "border-emerald-400 border-dashed bg-emerald-50/40 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/25 dark:text-emerald-200";
                  } else {
                    btnCls =
                      "border-slate-200 bg-slate-50 text-slate-400 opacity-65 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500";
                  }
                } else if (isSelected) {
                  btnCls =
                    "border-emerald-600 bg-emerald-50 text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-100 cursor-pointer";
                } else if (isDisabled) {
                  btnCls =
                    "border-slate-200 bg-slate-50 text-slate-400 opacity-60 cursor-not-allowed dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500";
                }

                return (
                  <button
                    key={rawOpt}
                    type="button"
                    role="checkbox"
                    aria-checked={isSelected}
                    aria-disabled={isDisabled}
                    disabled={isDisabled}
                    onClick={() => { if (!hasOptionTextSelection()) toggleOption(optLetter); }}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl border px-3.5 py-2 text-left font-medium transition focus-visible:outline-2 focus-visible:outline-emerald-600 ${optionSizeCls} ${btnCls}`}
                  >
                    <span
                      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                        isGraded && isSelected && !isExpectedKey
                          ? "bg-red-500 text-white"
                          : isSelected || isExpectedKey
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {parts.letter}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        isGraded && isSelected && !isExpectedKey
                          ? "border-red-500 bg-red-500 text-white"
                          : isSelected
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-slate-300 dark:border-slate-600"
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3" />}
                    </span>
                    <span data-annotatable data-annotation-choice className="flex-1 select-text leading-snug">
                      {renderFormattedText(cleanReadingBankText(parts.label))}
                    </span>
                    {isGraded && isExpectedKey && (
                      <span
                        data-pen-ignore-text="true"
                        className="shrink-0 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                      >
                        {isEn ? "Key" : "Đáp án"}
                      </span>
                    )}
                  </button>
                );
              });
            })()}
          </div>
          </div>

          {!isLocked && atLimit && (
            <p
              role="status"
              aria-live="polite"
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400"
            >
              {isEn
                ? `You have selected all ${maxSelections} answers. Uncheck one to pick a different option.`
                : `Bạn đã chọn đủ ${maxSelections} đáp án. Bỏ chọn 1 ô nếu muốn đổi sang phương án khác.`}
            </p>
          )}

          {graded && (
            <div className="space-y-1 pt-1">
              {questions.map((q) => (
                <React.Fragment key={q.id}>{renderCompactInlineReview(q, true)}</React.Fragment>
              ))}
            </div>
          )}
        </div>
      );
    }

    // 3. MATCHING INFORMATION (A–G) & MATCHING FEATURES (A–D) — RADIO MATRIX TABLE
    if (type === "matching_info" || type === "matching_features") {
      const columns =
        bankItems.length > 0
          ? bankItems
          : ["A", "B", "C", "D"].map((id) => ({ id, text: id }));
      const hasDescriptiveFeatures = columns.some((c) => c.text !== c.id);
      const allowReuse = effectiveAllowReuse;

      return (
        <div className="space-y-4">
          {allowReuse ? (
            <p data-annotatable className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs italic font-medium text-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
              <Info className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              {isEn
                ? "NB You may use any letter more than once."
                : "Lưu ý (NB): Bạn có thể dùng một chữ cái nhiều hơn một lần."}
            </p>
          ) : (
            <p data-annotatable className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs italic font-medium text-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
              <Info className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              {isEn
                ? "Each letter may be used once only. Click a selected option again to clear it."
                : "Mỗi chữ cái chỉ dùng một lần. Bấm lại ô đã chọn để bỏ chọn."}
            </p>
          )}

          {hasDescriptiveFeatures && (
            <div
              data-pen-anchor={`grp:${group.id}:list`}
              className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 dark:border-slate-800 dark:bg-slate-950/70"
            >
              <p data-annotatable className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                {group.sharedContent?.listTitle ||
                  group.title ||
                  (isEn ? "List of Options" : "Danh sách đối tượng")}
              </p>
              <ul className="mt-2.5 space-y-1.5 text-xs text-slate-800 dark:text-slate-200">
                {columns.map((item) => (
                  <li key={item.id} className="flex items-start gap-2">
                    <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded bg-emerald-100 px-1 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      {item.id}
                    </span>
                    <span data-annotatable className="leading-relaxed">{renderFormattedText(item.text)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="mb-1.5 text-[11px] font-medium text-slate-500 sm:hidden dark:text-slate-400">
            {isEn ? "← Swipe horizontally to view all columns →" : "← Vuốt ngang bảng để xem đầy đủ các cột →"}
          </p>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
                  <th
                    scope="col"
                    className="min-w-[175px] px-2.5 py-2 font-bold text-slate-700 sm:px-3 dark:text-slate-200"
                  >
                    {isEn ? "Statement" : "Nội dung câu hỏi"}
                  </th>
                  {columns.map((col) => (
                    <th
                      key={col.id}
                      scope="col"
                      className="w-9 px-1 py-2 text-center font-bold text-slate-800 xl:w-10 dark:text-slate-100"
                    >
                      {col.id}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-950/40">
                {questions.map((q) => {
                  const val = normalizeTokenId(answers[q.id] ?? "");
                  const detail = detailById.get(q.id);
                  const isActiveRow = activeQuestionId === q.id;
                  return (
                    <tr
                      key={q.id}
                      id={`question-card-${q.id}`}
                      data-active-question={isActiveRow ? "true" : undefined}
                      data-pen-anchor={`q:${q.id}:row`}
                      className={`${
                        detail
                          ? detail.isCorrect
                            ? "bg-emerald-50/40 dark:bg-emerald-950/20"
                            : "bg-red-50/40 dark:bg-red-950/20"
                          : isActiveRow
                          ? "bg-emerald-50/75 dark:bg-emerald-950/40"
                          : "hover:bg-slate-50/70 dark:hover:bg-slate-900/50"
                      } ${
                        isActiveRow
                          ? "ring-2 ring-inset ring-emerald-500/75 dark:ring-emerald-400/75"
                          : ""
                      }`}
                    >
                      <td className="px-2.5 py-2 align-middle sm:px-3 sm:py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 text-xs font-medium leading-relaxed text-slate-900 dark:text-slate-100">
                            <span className="mt-0.5 inline-flex shrink-0">
                              {renderQuestionNumberBadge(q)}
                            </span>
                            <span data-annotatable data-annotation-choice>
                              {renderFormattedText(cleanMatchingPrompt(q.prompt, group.type, group.instruction))}
                            </span>
                          </div>
                          {renderFlagButton(q)}
                        </div>
                        {renderCompactInlineReview(q)}
                      </td>
                      {columns.map((col) => {
                        const isSelected = val === col.id;
                        const usedByOtherQuestion = !allowReuse
                          ? questions.find(
                              (other) =>
                                other.id !== q.id &&
                                normalizeTokenId(answers[other.id] ?? "") === col.id,
                            )
                          : undefined;
                        const isUsedElsewhere = Boolean(usedByOtherQuestion);
                        const isCellDisabled = isLocked || isUsedElsewhere;
                        const isCorrectCol = Boolean(
                          detail &&
                            detail.acceptedAnswers.some(
                              (acc) => acc.trim().toLowerCase() === col.id.trim().toLowerCase()
                            )
                        );
                        const isWrongSelected = Boolean(detail && isSelected && !detail.isCorrect);
                        const isMissedCorrect = Boolean(detail && !isSelected && !detail.isCorrect && isCorrectCol);
                        return (
                          <td
                            key={col.id}
                            className="border-l border-slate-100 p-0 text-center align-middle dark:border-slate-800/80"
                          >
                            <button
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              aria-disabled={isCellDisabled || undefined}
                              aria-label={
                                isUsedElsewhere && usedByOtherQuestion
                                  ? isEn
                                    ? `Question ${q.number}, option ${col.id} (used in question ${usedByOtherQuestion.number})`
                                    : `Câu ${q.number}, chọn ${col.id} (đã dùng ở câu ${usedByOtherQuestion.number})`
                                  : isEn
                                  ? `Question ${q.number}, option ${col.id}`
                                  : `Câu ${q.number}, chọn ${col.id}`
                              }
                              title={
                                !isLocked && isUsedElsewhere && usedByOtherQuestion
                                  ? isEn
                                    ? `Already used in Q${usedByOtherQuestion.number}`
                                    : `Đã dùng ở câu ${usedByOtherQuestion.number}`
                                  : !isLocked && isSelected
                                  ? isEn
                                    ? "Click again to clear"
                                    : "Bấm lại để bỏ chọn"
                                  : undefined
                              }
                              disabled={isCellDisabled}
                              onClick={() => {
                                if (isCellDisabled) return;
                                if (isSelected) {
                                  onAnswerChange(q.id, "");
                                  return;
                                }
                                onAnswerChange(q.id, col.id);
                              }}
                              className={`flex h-11 w-full min-w-[44px] items-center justify-center transition focus-visible:outline-2 focus-visible:outline-emerald-600 ${
                                isGraded
                                  ? "cursor-default"
                                  : disabled || isUsedElsewhere
                                  ? "cursor-not-allowed bg-slate-50/75 opacity-45 dark:bg-slate-900/60"
                                  : "cursor-pointer"
                              } ${
                                isWrongSelected
                                  ? "bg-red-50/90 dark:bg-red-950/50"
                                  : isMissedCorrect || (isSelected && (!detail || detail.isCorrect))
                                  ? "bg-emerald-50/80 dark:bg-emerald-950/50"
                                  : isUsedElsewhere
                                  ? ""
                                  : "hover:bg-slate-100/70 disabled:hover:bg-transparent dark:hover:bg-slate-800/50"
                              }`}
                            >
                              <span
                                className={`flex h-5 w-5 items-center justify-center rounded-full border-2 transition ${
                                  isWrongSelected
                                    ? "border-red-600 bg-red-600 dark:border-red-400 dark:bg-red-500"
                                    : isSelected && (!detail || detail.isCorrect)
                                    ? "border-emerald-600 bg-emerald-600 dark:border-emerald-400 dark:bg-emerald-500"
                                    : isMissedCorrect
                                    ? "border-dashed border-emerald-600 bg-emerald-100 dark:border-emerald-400 dark:bg-emerald-950"
                                    : isUsedElsewhere
                                    ? "border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
                                    : "border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900"
                                }`}
                              >
                                {isSelected && (
                                  <span className="h-2 w-2 rounded-full bg-white" />
                                )}
                                {isMissedCorrect && (
                                  <span className="h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                                )}
                              </span>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // 4. MATCHING HEADINGS (List of Headings + One-time use selector & drag/click slot)
    if (type === "matching_headings") {
      return (
        <div className="space-y-4">
          {bankItems.length > 0 && (
            <div
              data-pen-anchor={`grp:${group.id}:bank`}
              className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/70"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p data-annotatable className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  {group.title || (isEn ? "List of Headings" : "Danh sách tiêu đề (List of Headings)")}
                </p>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? "Each heading may be used once"
                    : "Mỗi tiêu đề chỉ dùng một lần"}
                </span>
              </div>
              <div className="space-y-1.5">
                {bankItems.map((h) => {
                  const usedByQId = usedBankMap.get(h.id);
                  const isUsed = isSingleUseBank && Boolean(usedByQId);
                  const isArmed = armedOptionId === h.id;
                  const disabled = isLocked || isUsed;

                  return (
                    <button
                      key={h.id}
                      type="button"
                      disabled={disabled}
                      draggable={!disabled}
                      onDragStart={(e) => {
                        if (disabled || hasOptionTextSelection(e.currentTarget)) {
                          e.preventDefault();
                          return;
                        }
                        e.dataTransfer.setData("text/plain", h.id);
                        setArmedOptionId(h.id);
                      }}
                      onClick={(event) => {
                        if (disabled || hasOptionTextSelection(event.currentTarget)) return;
                        setArmedOptionId((prev) => (prev === h.id ? null : h.id));
                      }}
                      className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-left text-xs transition focus-visible:outline-2 focus-visible:outline-emerald-600 ${
                        isUsed
                          ? "border-slate-200 bg-slate-100 text-slate-400 line-through opacity-55 cursor-not-allowed dark:border-slate-800 dark:bg-slate-900 dark:text-slate-600"
                          : isArmed
                          ? "border-emerald-600 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-500/30 dark:border-emerald-500 dark:bg-emerald-950/70 dark:text-emerald-100 cursor-pointer"
                          : "border-slate-200 bg-white text-slate-800 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-grab"
                      }`}
                    >
                      <span className="flex items-start gap-2">
                        <strong className="min-w-6 font-bold text-emerald-700 dark:text-emerald-400">
                          {h.id}.
                        </strong>
                        <span data-annotatable data-annotation-bank-text className="select-text">
                          {h.text !== h.id ? renderFormattedText(h.text) : h.id}
                        </span>
                      </span>
                      {isUsed && (
                        <span
                          data-pen-ignore-text="true"
                          className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold no-underline text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                        >
                          {isEn ? "Used" : "Đã dùng"}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-3">
            {questions.map((q) => {
              const selectedId = normalizeTokenId(answers[q.id] ?? "");
              const detail = detailById.get(q.id);
              const isActive = activeQuestionId === q.id;

              return (
                <div
                  key={q.id}
                  id={`question-card-${q.id}`}
                  data-active-question={isActive ? "true" : undefined}
                  onDragOver={(e) => {
                    if (isLocked) return;
                    e.preventDefault();
                    setDragOverQuestionId(q.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverQuestionId === q.id) setDragOverQuestionId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (isLocked) return;
                    const dropped = e.dataTransfer.getData("text/plain") || armedOptionId;
                    if (dropped) assignBankOptionToQuestion(q.id, dropped);
                  }}
                  onClick={(event) => {
                    if (!isLocked && armedOptionId && !hasOptionTextSelection(event.currentTarget)) {
                      assignBankOptionToQuestion(q.id, armedOptionId);
                    }
                  }}
                  className={`rounded-xl border p-3.5 transition ${
                    detail
                      ? detail.isCorrect
                        ? "border-emerald-300 bg-emerald-50/30 dark:border-emerald-800 dark:bg-emerald-950/20"
                        : "border-red-300 bg-red-50/30 dark:border-red-900 dark:bg-red-950/20"
                      : dragOverQuestionId === q.id || armedOptionId
                      ? "border-emerald-400 border-dashed bg-emerald-50/30 dark:border-emerald-600 dark:bg-emerald-950/20"
                      : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60"
                  } ${
                    isActive
                      ? "ring-2 ring-emerald-500/75 border-emerald-500/80 dark:ring-emerald-400/75 dark:border-emerald-500/80"
                      : ""
                  }`}
                >
                  <div data-pen-anchor={`q:${q.id}:body`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                      {renderQuestionNumberBadge(q)}
                      <span data-annotatable data-annotation-choice>
                        {renderFormattedText(cleanMatchingPrompt(q.prompt, group.type, group.instruction))}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {!isLocked && selectedId && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onAnswerChange(q.id, "");
                          }}
                          aria-label={isEn ? `Clear heading for Q${q.number}` : `Xóa tiêu đề câu ${q.number}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-red-300 hover:text-red-600 dark:border-slate-700 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {renderFlagButton(q)}
                    </div>
                  </div>

                  <div className="mt-2.5">
                    <select
                      disabled={isLocked}
                      value={selectedId}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        const next = e.target.value;
                        if (!next) onAnswerChange(q.id, "");
                        else assignBankOptionToQuestion(q.id, next);
                      }}
                      aria-label={
                        isEn
                          ? `Select heading for question ${q.number}`
                          : `Chọn tiêu đề cho câu ${q.number}`
                      }
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">
                        {isEn ? "— Select a heading —" : "— Chọn tiêu đề phù hợp —"}
                      </option>
                      {bankItems.map((h) => {
                        const usedElsewhere =
                          isSingleUseBank &&
                          usedBankMap.has(h.id) &&
                          usedBankMap.get(h.id) !== q.id;
                        return (
                          <option key={h.id} value={h.id} disabled={usedElsewhere}>
                            {h.id}
                            {usedElsewhere ? (isEn ? " (used)" : " (đã dùng)") : ""}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  </div>
                  {renderCompactInlineReview(q)}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // 5. MATCHING SENTENCE ENDINGS (Stems with inline drop-zone + stacked bank below)
    if (type === "matching_sentence_endings") {
      return (
        <div className="space-y-4">
          <div className="space-y-3">
            {questions.map((q) => {
              const tpl = promptToBlankTemplate(q.prompt, q.number);
              return (
                <div
                  key={q.id}
                  data-pen-anchor={`q:${q.id}:stem`}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-200/80 bg-white p-3.5 text-sm leading-7 text-slate-800 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-100"
                >
                  <div className="flex items-start gap-2">
                    <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" aria-hidden="true" />
                    <div>{renderTemplateText(tpl, "bank")}</div>
                  </div>
                  {renderFlagButton(q)}
                </div>
              );
            })}
          </div>

          {renderBankTray("stacked")}
        </div>
      );
    }

    // 6. SUMMARY COMPLETION WITH WORD BANK (Flowing summary drop-zones + chip bank)
    if (type === "summary_completion" && bankItems.length > 0) {
      const display = resolveGroupDisplayContent(group, questions, isEn);
      const rawGroupTitle = group.title && !/^questions?\s+\d+(?:[-–—]\d+)?$/i.test(group.title.trim()) ? group.title : undefined;
      const summaryTitle = display?.listTitle || rawGroupTitle;
      const summaryText =
        display?.text ||
        questions.map((q) => promptToBlankTemplate(q.prompt, q.number)).join(" ");

      return (
        <div className="space-y-4">
          <div className={`rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 text-slate-800 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-100 ${listSizeCls}`}>
            {summaryTitle && (
              <h4 data-annotatable data-pen-anchor={`grp:${group.id}:summary-title`} className="text-sm font-bold text-slate-900 dark:text-white">
                {renderFormattedText(summaryTitle)}
              </h4>
            )}
            {summaryText.split(/\n\n+/).map((para, pIdx) => (
              <p key={pIdx} data-pen-anchor={`grp:${group.id}:summary-p-${pIdx}`}>{renderTemplateText(para, "bank")}</p>
            ))}
          </div>

          {!isGraded && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
              <span>{isEn ? "Flag:" : "Đánh dấu:"}</span>
              {questions.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  data-compact-flag="true"
                  disabled={disabled}
                  aria-disabled={disabled || undefined}
                  aria-pressed={Boolean(flagged[q.id])}
                  aria-label={
                    isEn
                      ? `Flag question ${q.number} for review`
                      : `Đánh dấu câu ${q.number} để xem lại`
                  }
                  onClick={() => {
                    if (disabled) return;
                    onToggleFlag(q.id);
                  }}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    disabled ? "cursor-not-allowed opacity-45" : "cursor-pointer"
                  } ${
                    flagged[q.id]
                      ? "border-amber-400 bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                      : "border-slate-200 text-slate-500 hover:border-slate-300 dark:border-slate-700"
                  }`}
                >
                  <Flag className="h-2.5 w-2.5" />
                  {diagramNumber(q, false)}
                </button>
              ))}
            </div>
          )}

          {renderBankTray("chips")}
        </div>
      );
    }

    // 7. COMPLETION TYPES WITH INLINE TEXT INPUTS:
    //    table_completion, flowchart_completion, note_completion, summary_completion (typed),
    //    sentence_completion, short_answer
    const display = resolveGroupDisplayContent(group, questions, isEn);
    const completionMode: "bank" | "input" = bankItems.length > 0 ? "bank" : "input";

    const renderCompactFlagRow = () => {
      if (isGraded) return null;
      return (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
          <span>{isEn ? "Flag for review:" : "Đánh dấu xem lại:"}</span>
          {questions.map((q) => (
            <button
              key={q.id}
              type="button"
              data-compact-flag="true"
              disabled={disabled}
              aria-disabled={disabled || undefined}
              onClick={() => {
                if (disabled) return;
                onToggleFlag(q.id);
              }}
              aria-pressed={Boolean(flagged[q.id])}
              aria-label={
                isEn
                  ? `Flag question ${q.number} for review`
                  : `Đánh dấu câu ${q.number} để xem lại`
              }
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold ${
                disabled ? "cursor-not-allowed opacity-45" : "cursor-pointer"
              } ${
                flagged[q.id]
                  ? "border-amber-400 bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                  : "border-slate-200 text-slate-500 hover:border-slate-300 dark:border-slate-700"
              }`}
            >
              <Flag className="h-2.5 w-2.5" />
              {diagramNumber(q, false)}
            </button>
          ))}
        </div>
      );
    };

    if (display?.kind === "table" && display.table) {
      const { title, headers, rows } = display.table;
      const headerHasBlank = headers.some((h) => /\{\{\d+\}\}/.test(h));
      const canStackOnMobile =
        !headerHasBlank &&
        headers.length >= 2 &&
        rows.every((row) => row.length === headers.length);
      // Decide table-vs-stacked card layout by actual pane width (@container/qgroup), not viewport width (#21)
      const wideTable = headers.length >= 4;
      const tableLayoutCls = canStackOnMobile
        ? wideTable
          ? "block @[740px]/qgroup:table"
          : "block @[580px]/qgroup:table"
        : "";
      const theadLayoutCls = canStackOnMobile
        ? wideTable
          ? "block @[740px]/qgroup:table-header-group"
          : "block @[580px]/qgroup:table-header-group"
        : undefined;
      const titleRowLayoutCls = canStackOnMobile
        ? wideTable
          ? "block @[740px]/qgroup:table-row"
          : "block @[580px]/qgroup:table-row"
        : "";
      const titleCellLayoutCls = canStackOnMobile
        ? wideTable
          ? "block @[740px]/qgroup:table-cell"
          : "block @[580px]/qgroup:table-cell"
        : "";
      const headerRowLayoutCls = canStackOnMobile
        ? wideTable
          ? "hidden @[740px]/qgroup:table-row"
          : "hidden @[580px]/qgroup:table-row"
        : "";
      const tbodyLayoutCls = canStackOnMobile
        ? wideTable
          ? "block @[740px]/qgroup:table-row-group"
          : "block @[580px]/qgroup:table-row-group"
        : "";
      const bodyRowLayoutCls = canStackOnMobile
        ? wideTable
          ? "block space-y-2.5 p-3.5 @[740px]/qgroup:table-row @[740px]/qgroup:space-y-0 @[740px]/qgroup:p-0"
          : "block space-y-2.5 p-3.5 @[580px]/qgroup:table-row @[580px]/qgroup:space-y-0 @[580px]/qgroup:p-0"
        : undefined;
      const bodyCellLayoutCls = canStackOnMobile
        ? wideTable
          ? "block border-b border-slate-100 pb-2 last:border-b-0 last:pb-0 @[740px]/qgroup:table-cell @[740px]/qgroup:border-b-0 @[740px]/qgroup:border-r @[740px]/qgroup:last:border-r-0 @[740px]/qgroup:border-slate-200 @[740px]/qgroup:px-3 @[740px]/qgroup:py-2.5 dark:border-slate-800/70 @[740px]/qgroup:dark:border-slate-800"
          : "block border-b border-slate-100 pb-2 last:border-b-0 last:pb-0 @[580px]/qgroup:table-cell @[580px]/qgroup:border-b-0 @[580px]/qgroup:border-r @[580px]/qgroup:last:border-r-0 @[580px]/qgroup:border-slate-200 @[580px]/qgroup:px-3 @[580px]/qgroup:py-2.5 dark:border-slate-800/70 @[580px]/qgroup:dark:border-slate-800"
        : "border-r last:border-r-0 border-slate-200 px-3 py-2.5 dark:border-slate-800";
      const mobileHeaderLabelCls = wideTable
        ? "mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500 @[740px]/qgroup:hidden dark:text-slate-400"
        : "mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500 @[580px]/qgroup:hidden dark:text-slate-400";

      return (
        <div>
          {!canStackOnMobile && (
            <p className="mb-1.5 text-[11px] font-medium text-slate-500 @[740px]/qgroup:hidden dark:text-slate-400">
              {isEn ? "← Swipe horizontally to view all columns →" : "← Vuốt ngang bảng để xem đầy đủ các cột →"}
            </p>
          )}
          <div
            onFocusCapture={(e) => {
              if (e.target instanceof HTMLElement) {
                e.target.scrollIntoView({ inline: "nearest", block: "nearest" });
              }
            }}
            className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60"
          >
            <table className={`w-full border-collapse text-left ${tableSizeCls} ${tableLayoutCls}`}>
              <thead
                data-pen-anchor={`grp:${group.id}:thead`}
                className={theadLayoutCls}
              >
                {title && (
                  <tr
                    className={`border-b border-slate-200 bg-emerald-50/70 dark:border-slate-800 dark:bg-emerald-950/30 ${titleRowLayoutCls}`}
                  >
                    <th
                      colSpan={Math.max(1, headers.length)}
                      className={`px-4 py-2.5 text-center text-sm font-bold text-slate-900 dark:text-white ${titleCellLayoutCls}`}
                    >
                      {renderTemplateText(title, completionMode)}
                    </th>
                  </tr>
                )}
                {headers.length > 0 && (
                  <tr
                    className={`border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900 ${headerRowLayoutCls}`}
                  >
                    {headers.map((h, hIdx) => (
                      <th
                        key={hIdx}
                        scope="col"
                        className="border-r last:border-r-0 border-slate-200 px-3 py-2.5 font-bold text-slate-700 dark:border-slate-800 dark:text-slate-200"
                      >
                        {renderTemplateText(h, completionMode)}
                      </th>
                    ))}
                  </tr>
                )}
              </thead>
              <tbody
                className={`divide-y divide-slate-200 dark:divide-slate-800 ${tbodyLayoutCls}`}
              >
                {rows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    data-pen-anchor={`grp:${group.id}:row-${rIdx}`}
                    className={bodyRowLayoutCls}
                  >
                    {row.map((cell, cIdx) => {
                      const lines = cell.split(/\n+/).map((l) => l.trim()).filter(Boolean);
                      const colHeader = headers[cIdx];
                      return (
                        <td
                          key={cIdx}
                          className={`align-top leading-7 text-slate-800 dark:text-slate-200 ${
                            cIdx === 0 && headers.length >= 3 ? "sm:min-w-[96px]" : ""
                          } ${bodyCellLayoutCls}`}
                        >
                          {canStackOnMobile && colHeader && (
                            <div className={mobileHeaderLabelCls}>
                              {renderTemplateText(colHeader, completionMode)}
                            </div>
                          )}
                          {lines.length > 1 ? (
                            <ul className="list-disc space-y-1 pl-4">
                              {lines.map((line, lIdx) => (
                                <li key={lIdx}>
                                  {renderTemplateText(line.replace(/^[•*-]\s*/, ""), completionMode)}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            renderTemplateText(cell, completionMode)
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {bankItems.length > 0 && renderBankTray("chips")}
          {renderCompactFlagRow()}
        </div>
      );
    }

    if (display?.kind === "flowchart" && display.flowchart) {
      const { title, steps } = display.flowchart;
      return (
        <div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-2 dark:border-slate-800 dark:bg-slate-900/60">
            {title && (
              <h4 data-annotatable data-pen-anchor={`grp:${group.id}:flow-title`} className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
                {renderFormattedText(title)}
              </h4>
            )}
            <div className="space-y-2">
              {steps.map((step, sIdx) => (
                <React.Fragment key={sIdx}>
                  <div
                    data-pen-anchor={`grp:${group.id}:step-${sIdx}`}
                    className={`rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-slate-800 dark:border-slate-700/80 dark:bg-slate-950/60 dark:text-slate-100 ${bodySizeCls}`}
                  >
                    {renderTemplateText(step, completionMode)}
                  </div>
                  {sIdx < steps.length - 1 && (
                    <div className="flex justify-center py-0.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true">
                      <ArrowDown className="h-4 w-4" />
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
          {bankItems.length > 0 && renderBankTray("chips")}
          {renderCompactFlagRow()}
        </div>
      );
    }

    if (display?.kind === "notes" && display.notes) {
      const { title, sections } = display.notes;
      return (
        <div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900/60">
            {title && (
              <h4 data-annotatable data-pen-anchor={`grp:${group.id}:notes-title`} className="text-sm font-bold text-slate-900 dark:text-white">
                {renderFormattedText(title)}
              </h4>
            )}
            {sections.map((sec, sIdx) => (
              <div key={sIdx} className="space-y-2">
                {sec.heading && (
                  <p
                    data-pen-anchor={`grp:${group.id}:notes-${sIdx}-h`}
                    className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400"
                  >
                    {renderTemplateText(sec.heading, completionMode)}
                  </p>
                )}
                <ul className={`list-disc space-y-2.5 pl-5 text-slate-800 dark:text-slate-100 ${listSizeCls}`}>
                  {sec.bullets.map((bullet, bIdx) => (
                    <li key={bIdx} data-pen-anchor={`grp:${group.id}:notes-${sIdx}-${bIdx}`}>
                      {renderTemplateText(bullet.replace(/^\s*(?:[-–—•●▪◦*]\s+)+/, ""), completionMode)}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          {bankItems.length > 0 && renderBankTray("chips")}
          {renderCompactFlagRow()}
        </div>
      );
    }

    if (display?.kind === "summary" && display.text) {
      const rawGroupTitle = group.title && !/^questions?\s+\d+(?:[-–—]\d+)?$/i.test(group.title.trim()) ? group.title : undefined;
      const summaryTitle = display.listTitle || rawGroupTitle;
      return (
        <div>
          <div className={`rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 text-slate-800 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-100 ${listSizeCls}`}>
            {summaryTitle && (
              <h4 data-annotatable data-pen-anchor={`grp:${group.id}:summary-title`} className="text-sm font-bold text-slate-900 dark:text-white">
                {renderFormattedText(summaryTitle)}
              </h4>
            )}
            {display.text.split(/\n\n+/).map((para, pIdx) => (
              <p key={pIdx} data-pen-anchor={`grp:${group.id}:summary-p-${pIdx}`}>{renderTemplateText(para, completionMode)}</p>
            ))}
          </div>
          {bankItems.length > 0 && renderBankTray("chips")}
          {renderCompactFlagRow()}
        </div>
      );
    }

    if (type === "sentence_completion" && display?.kind === "plain" && display.text) {
      const sentences = display.text.split(/\n+/).filter(Boolean);
      return (
        <div>
          <ul className={`list-disc space-y-2 pl-5 text-slate-800 dark:text-slate-100 ${listSizeCls}`}>
            {sentences.map((sentence, index) => (
              <li key={index}>
                <span data-pen-anchor={`grp:${group.id}:sent-${index}`}>
                  {renderTemplateText(sentence, completionMode)}
                </span>
              </li>
            ))}
          </ul>
          {bankItems.length > 0 && renderBankTray("chips")}
          {renderCompactFlagRow()}
        </div>
      );
    }

    if (display?.kind === "plain" && display.text) {
      const lines = display.text.split(/\n+/).filter(Boolean);
      return (
        <div>
          <div className="space-y-3">
            {lines.map((line, lIdx) => (
              <div
                key={lIdx}
                data-pen-anchor={`grp:${group.id}:plain-${lIdx}`}
                className={`rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-800 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-100 ${listSizeCls}`}
              >
                {renderTemplateText(line, completionMode)}
              </div>
            ))}
          </div>
          {bankItems.length > 0 && renderBankTray("chips")}
          {renderCompactFlagRow()}
        </div>
      );
    }

    // Short Answer fallback (clean numbered questions + word-counted input)
    return (
      <div className="space-y-4">
        {questions.map((q) => {
          const val = answers[q.id] ?? "";
          const detail = detailById.get(q.id);
          const effectiveLimit = parseWordLimitFromText(q.prompt) ?? group.wordLimit;
          const warning = checkWordLimitSoftWarning(val, effectiveLimit, isEn);

          const isActive = activeQuestionId === q.id;
          const slotKey = q.id;
          const isPenEditingThis = isPenGapPillMode && resolvedPenEditingSlotKey === slotKey;
          const shortAriaLabel = isEn
            ? `Answer for question ${q.number}`
            : `Đáp án câu ${q.number}`;
          const shortPlaceholder = isLocked
            ? ""
            : isEn
            ? "Type your answer..."
            : "Nhập câu trả lời...";
          const shortSizeCls =
            fontSize === "sm"
              ? "text-base lg:text-xs"
              : fontSize === "lg"
              ? "text-base"
              : "text-base lg:text-sm";
          const shortStateCls = detail
            ? detail.isCorrect
              ? "border-emerald-500 bg-emerald-50/70 text-emerald-950 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-100"
              : "border-red-400 bg-red-50/70 text-red-950 dark:border-red-700 dark:bg-red-950/40 dark:text-red-100"
            : warning.exceeded
            ? "border-amber-500 bg-amber-50/50 text-slate-900 ring-2 ring-amber-400/30 dark:bg-amber-950/30 dark:text-white"
            : "border-slate-200 bg-white text-slate-900 focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white";
          const shortPromptContent = renderFormattedText(
            cleanShortAnswerPrompt(
              stripLegacyPromptPrefix(q.prompt),
              q.number,
              isEn
            )
          );

          return (
            <div
              key={q.id}
              id={`question-card-${q.id}`}
              data-active-question={isActive ? "true" : undefined}
              className={`rounded-xl border p-4 transition ${
                detail
                  ? detail.isCorrect
                    ? "border-emerald-300 bg-emerald-50/30 dark:border-emerald-800 dark:bg-emerald-950/20"
                    : "border-red-300 bg-red-50/30 dark:border-red-900 dark:bg-red-950/20"
                  : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60"
              } ${
                isActive
                  ? "ring-2 ring-emerald-500/75 border-emerald-500/80 dark:ring-emerald-400/75 dark:border-emerald-500/80"
                  : ""
              }`}
            >
              <div data-pen-anchor={`q:${q.id}:body`}>
              <div className="flex items-start justify-between gap-2">
                <div className={`flex items-start gap-2.5 font-medium text-slate-900 dark:text-white ${bodySizeCls}`}>
                  <span className="mt-0.5 inline-flex shrink-0">
                    {renderQuestionNumberBadge(q)}
                  </span>
                  {isPenGapPillMode ? (
                    <span data-annotatable>{shortPromptContent}</span>
                  ) : (
                    <label htmlFor={`input-${q.id}`} data-annotatable>
                      {shortPromptContent}
                    </label>
                  )}
                </div>
                {renderFlagButton(q)}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 sm:pl-8" data-pen-ignore-text="true">
                {isPenGapPillMode && !isPenEditingThis ? (
                  <button
                    type="button"
                    data-pen-gap-trigger="true"
                    data-pen-gap-slot={slotKey}
                    aria-label={shortAriaLabel}
                    onPointerDown={handlePenPillPointerDown}
                    onClick={(e) => openPenGapSlot(slotKey, q.id, e.currentTarget)}
                    className={`inline-flex min-h-[44px] w-full max-w-md items-center rounded-xl border px-3.5 py-2 text-left font-medium transition focus:outline-none focus-visible:border-emerald-600 cursor-pointer ${shortSizeCls} ${shortStateCls}`}
                  >
                    <span
                      className={`block w-full truncate ${
                        val ? "" : "font-normal text-slate-400 dark:text-slate-500"
                      }`}
                    >
                      {val || shortPlaceholder}
                    </span>
                  </button>
                ) : isPenEditingThis ? (
                  <div
                    data-pen-gap-editor="true"
                    className="relative flex w-full max-w-md items-center"
                  >
                    <input
                      id={`input-${q.id}`}
                      data-pen-gap-input={slotKey}
                      type="text"
                      disabled={isLocked}
                      value={val}
                      enterKeyHint="done"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      onChange={(e) => onAnswerChange(q.id, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "Escape") {
                          e.preventDefault();
                          closePenGapSlot(slotKey, { clearActiveQuestion: true });
                        }
                      }}
                      onBlur={(e) => {
                        const nextTarget = e.relatedTarget;
                        if (
                          nextTarget instanceof Element &&
                          nextTarget.closest('[data-pen-gap-editor="true"]')
                        ) {
                          return;
                        }
                        closePenGapSlot(slotKey);
                      }}
                      aria-label={shortAriaLabel}
                      aria-invalid={warning.exceeded || (detail ? !detail.isCorrect : undefined)}
                      placeholder={shortPlaceholder}
                      className={`min-h-[44px] w-full rounded-xl border pl-3.5 pr-11 py-2 font-medium transition focus:outline-none ${shortSizeCls} ${shortStateCls}`}
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label={isEn ? "Done typing" : "Xong"}
                      title={isEn ? "Done typing" : "Xong"}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => closePenGapSlot(slotKey, { clearActiveQuestion: true })}
                      className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg bg-emerald-600 text-white transition hover:bg-emerald-700 cursor-pointer"
                    >
                      <Check className="h-4 w-4 stroke-[2.75]" />
                    </button>
                  </div>
                ) : (
                  <input
                    id={`input-${q.id}`}
                    type="text"
                    disabled={isLocked}
                    value={val}
                    onChange={(e) => onAnswerChange(q.id, e.target.value)}
                    aria-label={shortAriaLabel}
                    aria-invalid={warning.exceeded || (detail ? !detail.isCorrect : undefined)}
                    placeholder={shortPlaceholder}
                    className={`min-h-[44px] w-full max-w-md rounded-xl border px-3.5 py-2 font-medium transition focus:outline-none ${shortSizeCls} ${shortStateCls}`}
                  />
                )}
                {!isLocked && warning.wordCount > 0 && effectiveLimit?.maxWords ? (
                  <span
                    role="status"
                    aria-live="polite"
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold ${
                      warning.exceeded
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                        : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {warning.exceeded && <AlertTriangle className="h-3.5 w-3.5" />}
                    {warning.wordCount}/{effectiveLimit.maxWords} {isEn ? "words" : "từ"}
                  </span>
                ) : null}
              </div>

              {!isLocked && warning.exceeded && warning.message && (
                <p
                  role="status"
                  aria-live="polite"
                  className="mt-1.5 text-xs font-medium text-amber-700 sm:pl-8 dark:text-amber-300"
                >
                  {warning.message}
                </p>
              )}
              </div>

              {renderCompactInlineReview(q)}
            </div>
          );
        })}
      </div>
    );
  };

  const groupScore = useMemo(() => {
    if (!graded) return null;
    let correct = 0;
    let total = 0;
    for (const q of questions) {
      const d = detailById.get(q.id);
      if (d) {
        total += 1;
        if (d.isCorrect) correct += 1;
      }
    }
    return total > 0 ? { correct, total } : null;
  }, [graded, questions, detailById]);

  const hotspotQuestion = (spot: QuestionGroupDiagramHotspot) =>
    spot.questionId ? questions.find((q) => q.id === spot.questionId) : questionByNumber.get(spot.questionNumber);

  function renderHotspot(spot: QuestionGroupDiagramHotspot) {
    const question = hotspotQuestion(spot);
    if (!question) return null;
    const value = answers[question.id] ?? "";
    const label = isEn ? `Answer for question ${question.number}` : `Đáp án câu ${question.number}`;
    const rawOptions = question.options?.length ? question.options : group.type === "map_labelling"
      ? bankItems.map((option) => option.text !== option.id ? `${option.id}. ${option.text}` : option.id)
      : [];
    const options = rawOptions.length
      ? rawOptions.map((option, index) => {
          const parts = getOptionDisplayParts(option, index);
          return { value: parts.value, label: /^([A-Z])[.):-]\s+/.test(option.trim()) ? parts.letter : parts.label };
        })
      : (group.answerBank ?? []).map((option) => ({ value: option.id, label: option.id }));
    const setValue = (next: string) => {
      setActiveDiagramQuestion(question.id);
      onAnswerChange(question.id, next);
    };
    const detail = detailById.get(question.id);
    const controlClass = `w-14 rounded border px-1 py-0.5 text-base lg:text-xs ${
      detail
        ? detail.isCorrect
          ? "border-emerald-600 bg-emerald-50 font-semibold text-emerald-950"
          : "border-red-500 bg-red-50 font-semibold text-red-950"
        : "border-slate-500 bg-white text-slate-950"
    }`;
    const isHotspotActive =
      activeDiagramQuestion === question.id || activeQuestionId === question.id;
    const hotspotSlotKey = `hotspot:${question.id}`;
    const isHotspotPenEditing = isPenGapPillMode && resolvedPenEditingSlotKey === hotspotSlotKey;
    return (
      <div
        data-hotspot-question={question.id}
        data-active-hotspot={isHotspotActive ? "true" : undefined}
        data-pen-ignore-text="true"
        onFocus={() => setActiveDiagramQuestion(question.id)}
        className={`flex items-center gap-1 rounded bg-white p-1 text-xs text-slate-950 shadow ${
          detail
            ? detail.isCorrect
              ? "ring-2 ring-emerald-600"
              : "ring-2 ring-red-500"
            : isHotspotActive
            ? "ring-2 ring-emerald-600"
            : "ring-1 ring-slate-400"
        }`}>
        <span className="font-bold">{spot.markerLabel || question.number}</span>
        {options.length ? (
          <select aria-label={label} className={controlClass} disabled={isLocked} value={value}
            onChange={(e) => setValue(e.target.value)}>
            <option value="">—</option>
            {value && !options.some((option) => option.value === value) && <option value={value}>{value}</option>}
            {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        ) : isPenGapPillMode && !isHotspotPenEditing ? (
          <button
            type="button"
            data-pen-gap-trigger="true"
            data-pen-gap-slot={hotspotSlotKey}
            aria-label={label}
            onPointerDown={handlePenPillPointerDown}
            onClick={(e) => {
              setActiveDiagramQuestion(question.id);
              openPenGapSlot(hotspotSlotKey, question.id, e.currentTarget);
            }}
            className={`${controlClass} inline-flex min-h-[26px] items-center truncate text-left cursor-pointer`}
          >
            <span className={`block w-full truncate ${value ? "" : "text-slate-400"}`}>
              {value || "—"}
            </span>
          </button>
        ) : isHotspotPenEditing ? (
          <span data-pen-gap-editor="true" className="inline-flex items-center gap-0.5">
            <input
              data-pen-gap-input={hotspotSlotKey}
              aria-label={label}
              className={controlClass}
              disabled={isLocked}
              value={value}
              enterKeyHint="done"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "Escape") {
                  e.preventDefault();
                  closePenGapSlot(hotspotSlotKey, { clearActiveQuestion: true });
                }
              }}
              onBlur={(e) => {
                const nextTarget = e.relatedTarget;
                if (
                  nextTarget instanceof Element &&
                  nextTarget.closest('[data-pen-gap-editor="true"]')
                ) {
                  return;
                }
                closePenGapSlot(hotspotSlotKey);
              }}
            />
            <button
              type="button"
              tabIndex={-1}
              aria-label={isEn ? "Done typing" : "Xong"}
              title={isEn ? "Done typing" : "Xong"}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => closePenGapSlot(hotspotSlotKey, { clearActiveQuestion: true })}
              className="inline-flex h-5 w-5 items-center justify-center rounded bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
            >
              <Check className="h-3 w-3 stroke-[2.75]" />
            </button>
          </span>
        ) : (
          <input aria-label={label} className={controlClass} disabled={isLocked} value={value}
            onChange={(e) => setValue(e.target.value)} />
        )}
        {detail && !detail.isCorrect && detail.acceptedAnswers[0] && (
          <span className="rounded bg-emerald-600 px-1 py-0.5 text-[10px] font-bold text-white" title={detail.acceptedAnswers.join(" / ")}>
            {detail.acceptedAnswers[0]}
          </span>
        )}
      </div>
    );
  }

  function diagramNumber(question: TestQuestion, allowJump = true) {
    const spot = diagram?.hotspots?.find((item) => hotspotQuestion(item)?.id === question.id);
    const marker = spot?.markerLabel?.trim();
    const content = marker && marker !== String(question.number) ? `${question.number} · ${marker}` : question.number;
    const detail = detailById.get(question.id);
    if (allowJump && onJumpToTranscript && detail?.evidence?.length) {
      const label = isEn ? `Play evidence for question ${question.number}` : `Nghe dẫn chứng câu ${question.number}`;
      return (
        <button type="button" aria-label={label} title={label} onClick={() => onJumpToTranscript(detail)}
          className="-mx-1.5 h-full min-w-full cursor-pointer whitespace-nowrap rounded-md px-1.5 text-emerald-800 hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-emerald-600 dark:text-emerald-200 dark:hover:bg-emerald-950">
          {content}
        </button>
      );
    }
    if (!spot) return content;
    return (
      <span className={activeDiagramQuestion === question.id || activeQuestionId === question.id ? "rounded text-emerald-700 ring-2 ring-emerald-500 dark:text-emerald-200" : undefined}>
        {content}
      </span>
    );
  }

  return (
    <Card data-exam-font-size={fontSize} className="@container/qgroup p-3.5 sm:p-4 space-y-3">
      {/* Shared Group Header */}
      <div
        data-pen-anchor={`grp:${group.id}:header`}
        className="space-y-1 border-b border-slate-100 pb-2.5 dark:border-slate-800"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
            {rangeLabel}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {groupScore && (
              <Badge
                variant={
                  groupScore.correct / groupScore.total >= 0.7
                    ? "default"
                    : "amber"
                }
              >
                {isEn
                  ? `${groupScore.correct}/${groupScore.total} correct`
                  : `Đúng ${groupScore.correct}/${groupScore.total}`}
              </Badge>
            )}
            <Badge variant="secondary">
              {getQuestionTypeLabel(group.type, isEn)}
            </Badge>
            {wordLimitBadge && (
              <Badge variant="amber">{wordLimitBadge}</Badge>
            )}
          </div>
        </div>
        {group.instruction && (
          <p className="whitespace-pre-line text-xs leading-relaxed text-slate-600 dark:text-slate-300" data-annotatable>
            {renderFormattedText(
              normalizeInstructionSpacing(
                (group.type === "matching_info" || group.type === "matching_features") && effectiveAllowReuse
                  ? instructionWithoutReuseNote(group.instruction)
                  : group.instruction
              )
            )}
          </p>
        )}
      </div>

      {diagram && hasDiagramSource(diagram) && (
        <DiagramViewer diagram={diagram} isEn={isEn} renderHotspot={renderHotspot} />
      )}
      {diagram?.hotspots?.length ? (
        <div onFocus={(event) => {
          const card = (event.target as HTMLElement).closest('[id^="question-card-"]');
          if (card) setActiveDiagramQuestion(card.id.slice("question-card-".length));
        }}>
          {renderGroupBody()}
        </div>
      ) : renderGroupBody()}
    </Card>
  );
}
