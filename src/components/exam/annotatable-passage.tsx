"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookmarkPlus,
  Check,
  Copy,
  Eye,
  EyeOff,
  Highlighter,
  MessageSquarePlus,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import type { ExamAnnotationColor, ExamTextAnnotation } from "@/lib/exam-session";
import type { PassageEvidenceSpan } from "@/lib/exam-evidence";
import type { PassageParagraph } from "@/lib/test-groups";
import {
  buildParagraphSegments,
  createAnnotationId,
  prepareFlashcardTerm,
  splitSelectionAcrossParagraphs,
  type SplitParagraphRange,
} from "@/lib/exam-annotations";
import { SelectionToolbar } from "./selection-toolbar";
import { SelectionTranslatePopover } from "@/components/selection-translate-popover";
import type { SelectionTranslateResult } from "@/lib/text-translate";
import { annotationBlocks, captureAnnotationChunks, paintDomAnnotations, textNodes } from "@/lib/dom-annotations";
import { openAddFlashcardModal } from "@/components/flashcard-quick-add";
import {
  getSelectionPosition,
  getTextSelectionRange,
  useSelectionViewportChange,
  useTextSelectionChange,
  type SelectionPosition,
} from "@/components/text-selection";

export type EvidenceDisplayMode = "active" | "all" | "off";

interface AnnotatablePassageProps {
  sectionId: string;
  paragraphs: PassageParagraph[];
  annotations: ExamTextAnnotation[];
  textSizeClass: string;
  isEn: boolean;
  flashedAnnotationId?: string | null;
  highlightedEvidenceParagraphIndex?: number | null;
  evidenceBadgeText?: string | null;
  evidenceSpans?: PassageEvidenceSpan[];
  activeEvidenceQuestion?: number | null;
  /** Legacy boolean toggle (still supported for backward compatibility). */
  showEvidenceHighlights?: boolean;
  onToggleEvidenceHighlights?: (show: boolean) => void;
  /** Preferred 3-mode review display: "active" (focused spotlight), "all", or "off". */
  evidenceDisplayMode?: EvidenceDisplayMode;
  onChangeEvidenceDisplayMode?: (mode: EvidenceDisplayMode) => void;
  onClickEvidenceBadge?: (questionNumber: number, questionId: string) => void;
  onAddAnnotations: (items: ExamTextAnnotation[]) => void;
  onUpdateAnnotation: (
    id: string,
    patch: { color?: ExamAnnotationColor; note?: string | null }
  ) => void;
  onDeleteAnnotation: (id: string) => void;
  showHint?: boolean;
  children?: React.ReactNode;
  richText?: boolean;
  source?: string;
  allowTranslate?: boolean;
}

interface PendingSelectionState {
  chunks: SplitParagraphRange[];
  fullText: string;
  position: SelectionPosition | null;
  context: string;
  sourceParagraph: number;
}

interface ActivePopoverState {
  annotationId: string;
  x: number;
  y: number;
  placeBelow: boolean;
  editingNote: boolean;
  noteDraft: string;
}

interface StyledRun {
  start: number;
  end: number;
  text: string;
  bold: boolean;
  italic: boolean;
}

export function parseInlineMarkdown(raw: string): { plainText: string; runs: StyledRun[] } {
  if (!raw) return { plainText: "", runs: [] };
  const tokenRe =
    /(\\\*|\*\*\*(?!\s)(?:\\\*|[^*\n])+?(?<!\s)\*\*\*|\*\*(?!\s)(?:\\\*|[^*\n])+?(?<!\s)\*\*|\*(?!\s)(?:\\\*|[^*\n])+?(?<!\s)\*)/g;
  const runs: StyledRun[] = [];
  let plainText = "";
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushRun = (text: string, bold: boolean, italic: boolean) => {
    if (!text) return;
    const prev = runs[runs.length - 1];
    if (prev && prev.bold === bold && prev.italic === italic) {
      prev.text += text;
      prev.end += text.length;
    } else {
      runs.push({
        start: plainText.length,
        end: plainText.length + text.length,
        text,
        bold,
        italic,
      });
    }
    plainText += text;
  };

  while ((match = tokenRe.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      pushRun(raw.slice(lastIndex, match.index), false, false);
    }
    const token = match[0];
    if (token === "\\*") {
      pushRun("*", false, false);
    } else if (token.startsWith("***") && token.endsWith("***")) {
      pushRun(token.slice(3, -3).replace(/\\\*/g, "*"), true, true);
    } else if (token.startsWith("**") && token.endsWith("**")) {
      pushRun(token.slice(2, -2).replace(/\\\*/g, "*"), true, false);
    } else if (token.startsWith("*") && token.endsWith("*")) {
      pushRun(token.slice(1, -1).replace(/\\\*/g, "*"), false, true);
    }
    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < raw.length) {
    pushRun(raw.slice(lastIndex), false, false);
  }

  return { plainText, runs };
}

function renderStyledSlice(
  runs: StyledRun[],
  sliceStart: number,
  sliceEnd: number
): React.ReactNode {
  if (sliceEnd <= sliceStart) return null;
  const nodes: React.ReactNode[] = [];
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    if (run.end <= sliceStart) continue;
    if (run.start >= sliceEnd) break;
    const from = Math.max(sliceStart, run.start) - run.start;
    const to = Math.min(sliceEnd, run.end) - run.start;
    const piece = run.text.slice(from, to);
    if (!piece) continue;
    if (run.bold && run.italic) {
      nodes.push(
        <strong key={i} className="font-bold italic text-slate-900 dark:text-white">
          {piece}
        </strong>
      );
    } else if (run.bold) {
      nodes.push(
        <strong key={i} className="font-bold text-slate-900 dark:text-white">
          {piece}
        </strong>
      );
    } else if (run.italic) {
      nodes.push(
        <em key={i} className="italic">
          {piece}
        </em>
      );
    } else {
      nodes.push(<React.Fragment key={i}>{piece}</React.Fragment>);
    }
  }
  return nodes;
}

// Clean pastel highlight backgrounds (never force noisy underlines unless a note is attached)
const MARK_COLOR_CLASSES: Record<ExamAnnotationColor, string> = {
  amber:
    "bg-amber-200/80 text-slate-950 hover:bg-amber-300/85 dark:bg-amber-500/35 dark:text-amber-50 dark:hover:bg-amber-500/50",
  sky: "bg-sky-200/80 text-slate-950 hover:bg-sky-300/85 dark:bg-sky-500/35 dark:text-sky-50 dark:hover:bg-sky-500/50",
  emerald:
    "bg-emerald-200/80 text-slate-950 hover:bg-emerald-300/85 dark:bg-emerald-500/35 dark:text-emerald-50 dark:hover:bg-emerald-500/50",
  rose: "bg-rose-200/80 text-slate-950 hover:bg-rose-300/85 dark:bg-rose-500/35 dark:text-rose-50 dark:hover:bg-rose-500/50",
};

function findParagraphElement(node: Node | null): HTMLElement | null {
  if (!node) return null;
  const el =
    node.nodeType === Node.ELEMENT_NODE
      ? (node as HTMLElement)
      : node.parentElement;
  return el ? el.closest<HTMLElement>("[data-paragraph-index]") : null;
}

/**
 * Computes the exact plain-text character offset of `(targetNode, targetOffset)`
 * inside a `[data-paragraph-index]` element, skipping any UI decoration spans
 * marked with `data-annotation-ui="true"`.
 */
function getCharacterOffsetInParagraph(
  paragraphEl: HTMLElement,
  targetNode: Node,
  targetOffset: number
): number {
  let resolvedNode: Node = targetNode;
  let resolvedOffset = targetOffset;

  if (targetNode.nodeType === Node.ELEMENT_NODE) {
    const el = targetNode as HTMLElement;
    const childCount = el.childNodes.length;
    if (targetOffset >= childCount) {
      // End of element: measure full text length up to the end of `el`
      let total = 0;
      const walker = document.createTreeWalker(paragraphEl, NodeFilter.SHOW_TEXT);
      let current = walker.nextNode();
      while (current) {
        if (!current.parentElement?.closest("[data-annotation-ui='true']")) {
          total += current.textContent?.length ?? 0;
        }
        if (el.contains(current)) {
          // keep going until last text inside el
        } else if (
          el.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING
        ) {
          break;
        }
        current = walker.nextNode();
      }
      return total;
    }
    resolvedNode = el.childNodes[targetOffset];
    resolvedOffset = 0;
  }

  let offset = 0;
  const walker = document.createTreeWalker(paragraphEl, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    if (current.parentElement?.closest("[data-annotation-ui='true']")) {
      current = walker.nextNode();
      continue;
    }
    if (current === resolvedNode) {
      return offset + Math.min(resolvedOffset, current.textContent?.length ?? 0);
    }
    if (resolvedNode.contains(current)) {
      return offset;
    }
    if (
      resolvedNode.compareDocumentPosition(current) &
      Node.DOCUMENT_POSITION_FOLLOWING
    ) {
      return offset;
    }
    offset += current.textContent?.length ?? 0;
    current = walker.nextNode();
  }
  return offset;
}

function clampPopoverPosition(
  rect: DOMRect,
  popoverWidth: number
): { x: number; y: number; placeBelow: boolean } {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const centerX = rect.left + rect.width / 2;
  const half = popoverWidth / 2;
  const x = Math.min(vw - half - 12, Math.max(half + 12, centerX));
  const placeBelow = rect.top < 92;
  const y = placeBelow ? rect.bottom + 10 : rect.top - 10;
  return { x, y, placeBelow };
}

async function copyTextSafe(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function AnnotatablePassage({
  sectionId,
  paragraphs,
  annotations,
  textSizeClass,
  isEn,
  flashedAnnotationId = null,
  highlightedEvidenceParagraphIndex = null,
  evidenceBadgeText = null,
  evidenceSpans,
  activeEvidenceQuestion = null,
  showEvidenceHighlights = true,
  onToggleEvidenceHighlights,
  evidenceDisplayMode,
  onChangeEvidenceDisplayMode,
  onClickEvidenceBadge,
  onAddAnnotations,
  onUpdateAnnotation,
  onDeleteAnnotation,
  showHint = true,
  children,
  richText = false,
  source,
  allowTranslate = true,
}: AnnotatablePassageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const [pendingSelection, setPendingSelection] =
    useState<PendingSelectionState | null>(null);
  const [newNoteMode, setNewNoteMode] = useState(false);
  const [translateMode, setTranslateMode] = useState(false);
  const [newNoteText, setNewNoteText] = useState("");
  const [newNoteColor, setNewNoteColor] = useState<ExamAnnotationColor>("amber");
  const [activePopover, setActivePopover] = useState<ActivePopoverState | null>(
    null
  );
  const [copiedToast, setCopiedToast] = useState(false);
  const [hintDismissed, setHintDismissed] = useState(false);
  const [showUserHighlights, setShowUserHighlights] = useState(true);

  const effectiveEvidenceMode: EvidenceDisplayMode =
    evidenceDisplayMode ?? (showEvidenceHighlights ? "active" : "off");
  const isEvidenceEnabled = effectiveEvidenceMode !== "off";

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      try {
        if (window.sessionStorage.getItem("onielts_passage_hint_dismissed") === "1") {
          setHintDismissed(true);
        }
      } catch {
        // ignore storage errors
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const parsedParagraphs = useMemo(
    () =>
      paragraphs.map((para) => {
        const { plainText, runs } = parseInlineMarkdown(para.text);
        return { ...para, text: plainText, runs };
      }),
    [paragraphs]
  );

  const sectionAnnotations = useMemo(
    () => annotations.filter((a) => a.sectionId === sectionId),
    [annotations, sectionId]
  );

  useEffect(() => {
    const root = containerRef.current;
    if (!children || !root) return;
    return paintDomAnnotations(annotationBlocks(root, richText), sectionAnnotations);
  }, [children, richText, sectionAnnotations]);

  const annotationsByParagraph = useMemo(() => {
    const map = new Map<number, ExamTextAnnotation[]>();
    for (const ann of sectionAnnotations) {
      const list = map.get(ann.paragraphIndex) ?? [];
      list.push(ann);
      map.set(ann.paragraphIndex, list);
    }
    return map;
  }, [sectionAnnotations]);

  const evidenceSpansByParagraph = useMemo(() => {
    const map = new Map<number, PassageEvidenceSpan[]>();
    if (!isEvidenceEnabled || !evidenceSpans?.length) return map;
    for (const span of evidenceSpans) {
      const list = map.get(span.paragraphIndex) ?? [];
      list.push(span);
      map.set(span.paragraphIndex, list);
    }
    return map;
  }, [evidenceSpans, isEvidenceEnabled]);

  const activeAnnotation = useMemo(() => {
    if (!activePopover) return null;
    return (
      sectionAnnotations.find((a) => a.id === activePopover.annotationId) ?? null
    );
  }, [activePopover, sectionAnnotations]);

  const dismissAllPopups = useCallback(() => {
    setPendingSelection(null);
    setNewNoteMode(false);
    setTranslateMode(false);
    setNewNoteText("");
    setActivePopover(null);
  }, []);

  // Dismiss popups on outside click or Escape
  useEffect(() => {
    if (!pendingSelection && !activePopover) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (toolbarRef.current && target && toolbarRef.current.contains(target)) {
        return;
      }
      if (popoverRef.current && target && popoverRef.current.contains(target)) {
        return;
      }
      // Allow clicking on a mark to switch directly to that mark's popover
      const targetEl =
        target?.nodeType === Node.ELEMENT_NODE
          ? (target as HTMLElement)
          : target?.parentElement;
      if (targetEl?.closest("mark[data-annotation-id]")) {
        setPendingSelection(null);
        setNewNoteMode(false);
        setTranslateMode(false);
        return;
      }
      dismissAllPopups();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        dismissAllPopups();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [pendingSelection, activePopover, dismissAllPopups]);

  const selectionInPassage = () => {
    const range = getTextSelectionRange();
    const container = containerRef.current;
    if (
      range && container &&
      container.contains(range.startContainer) &&
      container.contains(range.endContainer)
    ) {
      return { range, container };
    }
    return null;
  };

  const captureCurrentSelection = () => {
    const selection = selectionInPassage();
    if (!selection) {
      setPendingSelection(null);
      return;
    }
    const { range, container } = selection;
    let chunks: SplitParagraphRange[];
    const blocks = children ? annotationBlocks(container, richText) : [];
    if (children) {
      chunks = captureAnnotationChunks(blocks, range);
    } else {
      const startParaEl = findParagraphElement(range.startContainer);
      const endParaEl = findParagraphElement(range.endContainer);
      if (!startParaEl || !endParaEl) {
        setPendingSelection(null);
        return;
      }

      const startPIdx = Number.parseInt(
        startParaEl.dataset.paragraphIndex ?? "",
        10
      );
      const endPIdx = Number.parseInt(endParaEl.dataset.paragraphIndex ?? "", 10);
      if (!Number.isFinite(startPIdx) || !Number.isFinite(endPIdx)) {
        setPendingSelection(null);
        return;
      }

      const startOffset = getCharacterOffsetInParagraph(
        startParaEl,
        range.startContainer,
        range.startOffset
      );
      const endOffset = getCharacterOffsetInParagraph(
        endParaEl,
        range.endContainer,
        range.endOffset
      );

      chunks = splitSelectionAcrossParagraphs(parsedParagraphs, {
        startParagraphIndex: startPIdx,
        startOffset,
        endParagraphIndex: endPIdx,
        endOffset,
      });
    }
    if (chunks.length === 0) {
      setPendingSelection(null);
      return;
    }

    const fullText = chunks.map((c) => c.text).join(" ");
    const first = chunks[0];
    const block = blocks.find((item) => item.paragraphIndex === first.paragraphIndex);
    const paragraph = block
      ? textNodes(block.element).map((node) => node.data).join("")
      : parsedParagraphs.find((item) => item.index === first.paragraphIndex)?.text ?? fullText;
    const start = Math.max(
      paragraph.lastIndexOf(". ", first.startOffset - 1),
      paragraph.lastIndexOf("? ", first.startOffset - 1),
      paragraph.lastIndexOf("! ", first.startOffset - 1)
    );
    const end = paragraph.slice(first.endOffset).search(/[.!?](?:\s|$)/);
    const context = paragraph
      .slice(start < 0 ? 0 : start + 2, end < 0 ? undefined : first.endOffset + end + 1)
      .trim();

    setActivePopover(null);
    setNewNoteMode(false);
    setTranslateMode(false);
    setNewNoteText("");
    setNewNoteColor("amber");
    setPendingSelection({
      chunks,
      fullText,
      context,
      sourceParagraph: block?.ordinal ?? first.paragraphIndex,
      position: getSelectionPosition(range, 256),
    });
  };

  const watchesSelection = !newNoteMode && !translateMode;
  useTextSelectionChange(captureCurrentSelection, watchesSelection);
  useSelectionViewportChange(() => {
    const selection = selectionInPassage();
    const position = selection ? getSelectionPosition(selection.range, 256) : null;
    setPendingSelection((previous) => previous && selection ? { ...previous, position } : null);
  }, watchesSelection && pendingSelection !== null);

  const handleApplyHighlight = (
    color: ExamAnnotationColor,
    note?: string
  ) => {
    if (!pendingSelection) return;
    const now = new Date().toISOString();
    const cleanedNote = note?.trim() ? note.trim() : undefined;
    const items: ExamTextAnnotation[] = pendingSelection.chunks.map(
      (chunk, idx) => ({
        id: createAnnotationId(),
        sectionId,
        paragraphIndex: chunk.paragraphIndex,
        startOffset: chunk.startOffset,
        endOffset: chunk.endOffset,
        text: chunk.text,
        color,
        // Attach note to the first chunk of a multi-paragraph selection so it isn't duplicated
        note: idx === 0 ? cleanedNote : undefined,
        createdAt: now,
      })
    );
    onAddAnnotations(items);
    window.getSelection()?.removeAllRanges();
    dismissAllPopups();
  };

  const handleCopyText = async (text: string) => {
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedToast(true);
      window.setTimeout(() => setCopiedToast(false), 1600);
    }
    window.getSelection()?.removeAllRanges();
    setPendingSelection(null);
    setNewNoteMode(false);
    setTranslateMode(false);
  };

  const handleSaveToFlashcard = (
    text: string,
    context?: string,
    paragraphIndex?: number,
    translated?: SelectionTranslateResult
  ) => {
    const cleaned = prepareFlashcardTerm(text);
    if (!cleaned) return;
    window.getSelection()?.removeAllRanges();
    dismissAllPopups();
    openAddFlashcardModal(cleaned, {
      context,
      source: source
        ? `${source}${paragraphIndex == null ? "" : ` · ${isEn ? "paragraph" : "đoạn"} ${paragraphIndex + 1}`}`
        : undefined,
      ...(translated?.ipa ? { ipa: translated.ipa } : {}),
      ...(translated?.partOfSpeech ? { partOfSpeech: translated.partOfSpeech } : {}),
      ...(translated?.translation ? { meaningVi: translated.translation } : {}),
      ...(translated?.example ? { example: translated.example } : {}),
    });
  };

  const handleClickMark = (
    e: React.MouseEvent<HTMLElement>,
    ann: ExamTextAnnotation
  ) => {
    // Do not intercept if the learner just dragged a text selection across this mark
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
      return;
    }
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = clampPopoverPosition(rect, 310);
    setPendingSelection(null);
    setNewNoteMode(false);
    setTranslateMode(false);
    setActivePopover({
      annotationId: ann.id,
      x: pos.x,
      y: pos.y,
      placeBelow: pos.placeBelow,
      editingNote: false,
      noteDraft: ann.note ?? "",
    });
  };

  return (
    <div
      ref={containerRef}
      data-no-flashcard-popup="true"
      data-section-id={sectionId}
      className={children ? "relative" : "relative space-y-4"}
    >
      {showHint && !hintDismissed && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Highlighter className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            {isEn
              ? "Select any text below to highlight, add a note, copy, or save directly to Flashcards."
              : "Bôi đen bất kỳ đoạn chữ nào bên dưới để tô sáng, thêm ghi chú, sao chép hoặc lưu vào Flashcard."}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            {copiedToast && (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
              >
                <Check className="h-3 w-3" />
                {isEn ? "Copied!" : "Đã sao chép!"}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setHintDismissed(true);
                try {
                  window.sessionStorage.setItem("onielts_passage_hint_dismissed", "1");
                } catch {
                  // Ignore storage restrictions
                }
              }}
              aria-label={isEn ? "Dismiss tip" : "Ẩn gợi ý"}
              title={isEn ? "Dismiss tip" : "Ẩn gợi ý"}
              className="rounded-md p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {(!showHint || hintDismissed) && copiedToast && <span role="status" className="text-xs text-emerald-700 dark:text-emerald-300">{isEn ? "Copied!" : "Đã sao chép!"}</span>}
      {!children &&
        evidenceSpans &&
        evidenceSpans.length > 0 &&
        (onChangeEvidenceDisplayMode || onToggleEvidenceHighlights) && (
          <div
            data-annotation-ui="true"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-slate-50/90 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/70"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 rounded-xs bg-emerald-400 ring-1 ring-emerald-600/50 dark:bg-emerald-600"
                />
                {isEn
                  ? `Evidence (${evidenceSpans.length}Q)`
                  : `Dẫn chứng (${evidenceSpans.length} câu)`}
              </span>
              {sectionAnnotations.length > 0 && (
                <button
                  type="button"
                  aria-pressed={showUserHighlights}
                  onClick={() => setShowUserHighlights((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                    showUserHighlights
                      ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-200"
                      : "border-slate-200 bg-white text-slate-500 hover:text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400"
                  }`}
                >
                  {showUserHighlights ? (
                    <Eye className="h-3 w-3 shrink-0" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {isEn
                      ? `My highlights (${sectionAnnotations.length})`
                      : `Highlight của tôi (${sectionAnnotations.length})`}
                  </span>
                </button>
              )}
            </div>

            {onChangeEvidenceDisplayMode ? (
              <div
                role="group"
                aria-label={isEn ? "Evidence display mode" : "Chế độ hiện dẫn chứng"}
                className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950"
              >
                {(
                  [
                    {
                      id: "active",
                      label: isEn ? "Active only" : "Câu đang xem",
                    },
                    {
                      id: "all",
                      label: isEn ? "All" : "Tất cả",
                    },
                    {
                      id: "off",
                      label: isEn ? "Off" : "Tắt",
                    },
                  ] as const
                ).map((opt) => {
                  const selected = effectiveEvidenceMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onChangeEvidenceDisplayMode(opt.id)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                        selected
                          ? "bg-emerald-600 text-white shadow-2xs"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <button
                type="button"
                role="switch"
                aria-checked={isEvidenceEnabled}
                onClick={() => onToggleEvidenceHighlights?.(!isEvidenceEnabled)}
                className="inline-flex items-center gap-2 text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 dark:text-emerald-300 dark:hover:text-emerald-100 cursor-pointer"
              >
                <span>
                  {isEvidenceEnabled
                    ? isEn
                      ? "Hide highlights"
                      : "Ẩn dẫn chứng"
                    : isEn
                    ? "Show highlights"
                    : "Hiện dẫn chứng"}
                </span>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                    isEvidenceEnabled
                      ? "bg-emerald-600"
                      : "bg-slate-300 dark:bg-slate-700"
                  }`}
                >
                  <span
                    className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition-transform ${
                      isEvidenceEnabled ? "translate-x-3.5" : "translate-x-0.5"
                    }`}
                  />
                </span>
              </button>
            )}
          </div>
        )}
      {children ?? (
      <div
        className={`space-y-4 ${textSizeClass} text-slate-800 dark:text-slate-200 selection:bg-emerald-200/70 dark:selection:bg-emerald-700/60`}
      >
        {parsedParagraphs.map((para) => {
          const paraAnnotations = showUserHighlights
            ? annotationsByParagraph.get(para.index) ?? []
            : [];
          const segments = buildParagraphSegments(para.text, paraAnnotations);
          const paraEvidence = (evidenceSpansByParagraph.get(para.index) ?? [])
            .map((span) => {
              const startOffset = Math.max(0, Math.min(para.text.length, span.startOffset));
              const endOffset = Math.max(startOffset, Math.min(para.text.length, span.endOffset));
              return { ...span, startOffset, endOffset };
            })
            .filter((span) => span.endOffset > span.startOffset);
          const isEvidenceHighlighted =
            highlightedEvidenceParagraphIndex === para.index;
          return (
            <div
              key={para.index}
              className={
                isEvidenceHighlighted
                  ? "rounded-xl border-l-4 border-emerald-500 bg-emerald-50/80 px-3.5 py-2.5 -mx-3.5 ring-1 ring-emerald-200 transition-all dark:bg-emerald-950/40 dark:ring-emerald-800/70"
                  : "transition-all"
              }
            >
              {isEvidenceHighlighted && evidenceBadgeText && (
                <div
                  data-annotation-ui="true"
                  className="mb-1.5 inline-flex select-none items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs"
                >
                  {evidenceBadgeText}
                </div>
              )}
              {(() => {
                const Tag =
                  para.kind === "passage-title" || para.kind === "heading"
                    ? "h3"
                    : "p";
                const blockClass =
                  para.kind === "passage-title"
                    ? "reading-passage-title whitespace-pre-line"
                    : para.kind === "heading"
                    ? "ht-tests-h3 whitespace-pre-line text-slate-900 dark:text-white"
                    : "whitespace-pre-line";

                const renderUserMark = (
                  key: string,
                  ann: ExamTextAnnotation,
                  content: React.ReactNode,
                  showNoteIcon: boolean
                ) => {
                  const hasNote = Boolean(ann.note && ann.note.trim().length > 0);
                  const isFlashed = flashedAnnotationId === ann.id;
                  const colorCls =
                    MARK_COLOR_CLASSES[ann.color] ?? MARK_COLOR_CLASSES.amber;
                  return (
                    <mark
                      key={key}
                      data-annotation-id={ann.id}
                      role="button"
                      tabIndex={0}
                      title={
                        hasNote
                          ? ann.note
                          : isEn
                          ? "Click to change color, add note, save to flashcard, or remove"
                          : "Nhấn để đổi màu, thêm ghi chú, lưu Flashcard hoặc xóa"
                      }
                      onClick={(e) => handleClickMark(e, ann)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          const rect = e.currentTarget.getBoundingClientRect();
                          const pos = clampPopoverPosition(rect, 310);
                          setPendingSelection(null);
                          setNewNoteMode(false);
                          setActivePopover({
                            annotationId: ann.id,
                            x: pos.x,
                            y: pos.y,
                            placeBelow: pos.placeBelow,
                            editingNote: false,
                            noteDraft: ann.note ?? "",
                          });
                        }
                      }}
                      className={`cursor-pointer rounded-xs px-0.5 transition ${colorCls} ${
                        hasNote
                          ? "underline decoration-dotted decoration-amber-700/90 decoration-2 underline-offset-3 dark:decoration-amber-300"
                          : ""
                      } ${
                        isFlashed
                          ? "ring-2 ring-emerald-500 ring-offset-2 animate-pulse dark:ring-offset-slate-900"
                          : ""
                      }`}
                    >
                      {content}
                      {hasNote && showNoteIcon && (
                        <span
                          data-annotation-ui="true"
                          aria-hidden="true"
                          className="ml-0.5 inline-flex select-none align-super text-amber-700 dark:text-amber-300"
                        >
                          <StickyNote className="h-3 w-3" />
                        </span>
                      )}
                    </mark>
                  );
                };

                if (paraEvidence.length === 0) {
                  let cursor = 0;
                  return (
                    <Tag
                      data-paragraph-index={para.index}
                      data-pen-anchor={`para:${para.index}`}
                      className={blockClass}
                    >
                      {segments.map((seg, idx) => {
                        const segStart = cursor;
                        const segEnd = cursor + seg.text.length;
                        cursor = segEnd;
                        const content = renderStyledSlice(para.runs, segStart, segEnd);

                        if (seg.type === "text" || !seg.annotation) {
                          return <React.Fragment key={idx}>{content}</React.Fragment>;
                        }
                        return renderUserMark(seg.annotation.id, seg.annotation, content, true);
                      })}
                    </Tag>
                  );
                }

                // Layered atomic segmentation: merges user highlight ranges with inline
                // sentence evidence spans without altering plain-text character offsets.
                let annCursor = 0;
                const annRanges = segments.map((seg) => {
                  const start = annCursor;
                  const end = annCursor + seg.text.length;
                  annCursor = end;
                  return { start, end, annotation: seg.type === "annotation" ? seg.annotation : undefined };
                });

                const pointSet = new Set<number>([0, para.text.length]);
                for (const r of annRanges) {
                  pointSet.add(r.start);
                  pointSet.add(r.end);
                }
                for (const ev of paraEvidence) {
                  pointSet.add(ev.startOffset);
                  pointSet.add(ev.endOffset);
                }
                const points = Array.from(pointSet).sort((a, b) => a - b);

                return (
                  <Tag
                    data-paragraph-index={para.index}
                    data-pen-anchor={`para:${para.index}`}
                    className={blockClass}
                  >
                    {points.slice(0, -1).map((sliceStart, idx) => {
                      const sliceEnd = points[idx + 1];
                      if (sliceEnd <= sliceStart) return null;
                      const content = renderStyledSlice(para.runs, sliceStart, sliceEnd);
                      const coveringAnn = annRanges.find(
                        (r) => r.annotation && r.start <= sliceStart && r.end >= sliceEnd
                      );
                      const coveringEv = paraEvidence.filter(
                        (ev) => ev.startOffset <= sliceStart && ev.endOffset >= sliceEnd
                      );
                      const endingEv = paraEvidence
                        .filter((ev) => ev.endOffset === sliceEnd)
                        .sort((a, b) => a.questionNumber - b.questionNumber);
                      const activeEvSpans = coveringEv.filter(
                        (ev) => activeEvidenceQuestion === ev.questionNumber
                      );
                      const isActiveEv = activeEvSpans.length > 0;
                      const isActiveNotGivenOnly =
                        isActiveEv && activeEvSpans.every((ev) => ev.isNotGiven);
                      const isAllNotGivenOnly =
                        coveringEv.length > 0 && coveringEv.every((ev) => ev.isNotGiven);
                      // In "active" (focused) mode, only the active evidence sentence paints a background;
                      // inactive sentences stay clean white with just their clickable colored badge at the end.
                      const shouldHighlightEvidence =
                        coveringEv.length > 0 &&
                        (isActiveEv || effectiveEvidenceMode === "all");

                      let bodyNode: React.ReactNode;
                      if (coveringAnn?.annotation) {
                        const userNode = renderUserMark(
                          `${coveringAnn.annotation.id}-${sliceStart}`,
                          coveringAnn.annotation,
                          content,
                          coveringAnn.end === sliceEnd
                        );
                        // Preserve user's pastel highlight 100% intact (NO green ring box);
                        // only add a thin bottom line when inside an active evidence sentence.
                        bodyNode = isActiveEv ? (
                          <span
                            data-evidence-span="true"
                            data-evidence-questions={coveringEv
                              .map((e) => e.questionNumber)
                              .join(",")}
                            className={
                              isActiveNotGivenOnly
                                ? "border-b-2 border-dashed border-slate-500 box-decoration-clone dark:border-slate-400"
                                : "border-b-2 border-emerald-600/90 box-decoration-clone dark:border-emerald-400"
                            }
                          >
                            {userNode}
                          </span>
                        ) : (
                          userNode
                        );
                      } else if (shouldHighlightEvidence) {
                        const evClass = isActiveEv
                          ? isActiveNotGivenOnly
                            ? "rounded-xs bg-slate-100/90 text-slate-900 border-b-2 border-dashed border-slate-500 box-decoration-clone transition-colors dark:bg-slate-800/70 dark:text-slate-100 dark:border-slate-400"
                            : "rounded-xs bg-emerald-100/95 text-slate-950 border-b-2 border-emerald-600 box-decoration-clone transition-colors dark:bg-emerald-800/55 dark:text-white dark:border-emerald-400"
                          : isAllNotGivenOnly
                          ? "border-b border-dashed border-slate-400/80 box-decoration-clone transition-colors dark:border-slate-500"
                          : "rounded-xs bg-emerald-50/90 text-slate-950 box-decoration-clone transition-colors dark:bg-emerald-950/45 dark:text-emerald-50";
                        bodyNode = (
                          <span
                            data-evidence-span="true"
                            data-evidence-questions={coveringEv
                              .map((e) => e.questionNumber)
                              .join(",")}
                            className={evClass}
                          >
                            {content}
                          </span>
                        );
                      } else {
                        bodyNode = content;
                      }

                      return (
                        <React.Fragment key={`${sliceStart}-${sliceEnd}`}>
                          {bodyNode}
                          {endingEv.map((ev) => {
                            const isBadgeActive =
                              activeEvidenceQuestion === ev.questionNumber;
                            const isWrong = ev.isCorrect === false;
                            const isCorrect = ev.isCorrect === true;
                            const isNG = Boolean(ev.isNotGiven);

                            const badgeStyle = isBadgeActive
                              ? isNG
                                ? "border-slate-700 bg-slate-700 text-white shadow-xs dark:border-slate-300 dark:bg-slate-200 dark:text-slate-950"
                                : isWrong
                                ? "border-red-700 bg-red-600 text-white shadow-xs dark:border-red-400 dark:bg-red-500 dark:text-white"
                                : "border-emerald-700 bg-emerald-600 text-white shadow-xs dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950"
                              : isNG
                              ? isWrong
                                ? "border-dashed border-red-400 bg-red-50/90 text-red-700 hover:border-red-600 hover:bg-red-100 dark:border-red-500/80 dark:bg-red-950/50 dark:text-red-300"
                                : "border-dashed border-slate-400 bg-slate-100/90 text-slate-700 hover:border-slate-600 hover:bg-slate-200/80 dark:border-slate-500 dark:bg-slate-800/80 dark:text-slate-200"
                              : isWrong
                              ? "border-red-300 bg-red-50/95 text-red-700 hover:border-red-500 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300"
                              : isCorrect
                              ? "border-emerald-300 bg-emerald-50/95 text-emerald-800 hover:border-emerald-500 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : "border-slate-400 bg-white text-slate-800 hover:border-emerald-600 hover:bg-emerald-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200";

                            const badgeTitle = isNG
                              ? isEn
                                ? `Question ${ev.questionNumber} (Not Given) — related context, detail not stated`
                                : `Câu ${ev.questionNumber} (Not Given) — đoạn liên quan, bài không đề cập chi tiết`
                              : isEn
                              ? `Jump to Question ${ev.questionNumber}`
                              : `Đi tới Câu ${ev.questionNumber}`;

                            return (
                              <button
                                key={`ev-badge-${ev.questionId}`}
                                type="button"
                                data-annotation-ui="true"
                                data-evidence-badge={ev.questionNumber}
                                data-evidence-status={
                                  isWrong ? "wrong" : isCorrect ? "correct" : "neutral"
                                }
                                data-evidence-ng={isNG ? "true" : undefined}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onClickEvidenceBadge?.(ev.questionNumber, ev.questionId);
                                }}
                                title={badgeTitle}
                                aria-label={
                                  isEn
                                    ? `Evidence for Question ${ev.questionNumber}${isNG ? " (Not Given)" : ""}`
                                    : `Dẫn chứng câu ${ev.questionNumber}${isNG ? " (Not Given)" : ""}`
                                }
                                className={`mx-0.5 inline-flex h-[1.2rem] min-w-[1.2rem] select-none items-center justify-center rounded-md border px-1.5 align-baseline font-sans text-[11px] font-bold leading-none transition cursor-pointer ${badgeStyle}`}
                              >
                                {isNG ? `${ev.questionNumber} · NG` : ev.questionNumber}
                              </button>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                  </Tag>
                );
              })()}
            </div>
          );
        })}
      </div>

      )}
      {children && sectionAnnotations.length > 0 && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer">{isEn ? "Highlights and notes" : "Vùng tô và ghi chú"}</summary>
          {sectionAnnotations.map((annotation) => (
            <button key={annotation.id} type="button" data-no-annotation
              className="block max-w-full truncate py-1 text-left underline"
              onClick={(event) => handleClickMark(event, annotation)}>
              {annotation.note || annotation.text}
            </button>
          ))}
        </details>
      )}
      {pendingSelection?.position && !newNoteMode && !translateMode && (
        <SelectionToolbar toolbarRef={toolbarRef} isEn={isEn} position={pendingSelection.position}
          onHighlight={handleApplyHighlight}
          onNote={() => { setNewNoteMode(true); setNewNoteText(""); setNewNoteColor("amber"); }}
          onTranslate={allowTranslate ? () => setTranslateMode(true) : undefined}
          onFlashcard={() => handleSaveToFlashcard(pendingSelection.fullText, pendingSelection.context, pendingSelection.sourceParagraph)}
          onDismiss={dismissAllPopups} />
      )}

      {pendingSelection?.position && translateMode && allowTranslate && (
        <SelectionTranslatePopover
          popoverRef={toolbarRef}
          text={pendingSelection.fullText}
          position={pendingSelection.position}
          isEn={isEn}
          onClose={dismissAllPopups}
          onSaveFlashcard={(translated) =>
            handleSaveToFlashcard(
              pendingSelection.fullText,
              pendingSelection.context,
              pendingSelection.sourceParagraph,
              translated
            )
          }
        />
      )}

      {/* INLINE NEW-NOTE POPOVER */}
      {pendingSelection?.position && newNoteMode && (
        <div
          ref={toolbarRef}
          role="dialog"
          aria-label={isEn ? "Add passage note" : "Thêm ghi chú đoạn văn"}
          data-no-flashcard-popup="true"
          style={{
            left: `${pendingSelection.position.x}px`,
            top: `${pendingSelection.position.y}px`,
            transform: pendingSelection.position.placeBelow
              ? "translate(-50%, 0)"
              : "translate(-50%, -100%)",
          }}
          className="fixed z-[60] w-80 max-w-[calc(100vw-24px)] rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xl dark:border-slate-700 dark:bg-slate-900 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {isEn ? "Add Note to Selection" : "Thêm ghi chú cho đoạn đã chọn"}
            </span>
            <button
              type="button"
              onClick={dismissAllPopups}
              aria-label={isEn ? "Close" : "Đóng"}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="line-clamp-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] italic text-slate-600 dark:bg-slate-950 dark:text-slate-400">
            &ldquo;{pendingSelection.fullText}&rdquo;
          </p>
          <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span>{isEn ? "Color:" : "Màu:"}</span>
            {(["amber", "sky"] as const).map((clr) => (
              <button
                key={clr}
                type="button"
                onClick={() => setNewNoteColor(clr)}
                aria-label={
                  clr === "amber"
                    ? isEn
                      ? "Yellow"
                      : "Màu vàng"
                    : isEn
                    ? "Blue"
                    : "Màu xanh dương"
                }
                className={`h-6 w-6 rounded-full border-2 transition cursor-pointer ${
                  clr === "amber" ? "bg-amber-300" : "bg-sky-300"
                } ${
                  newNoteColor === clr
                    ? "border-emerald-600 scale-110"
                    : "border-transparent opacity-75 hover:opacity-100"
                }`}
              />
            ))}
          </div>
          <textarea
            autoFocus
            rows={3}
            value={newNoteText}
            onChange={(e) => setNewNoteText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                handleApplyHighlight(newNoteColor, newNoteText);
              }
            }}
            placeholder={
              isEn
                ? "Write your note, paraphrase, or keyword hint..."
                : "Nhập ghi chú, từ đồng nghĩa hoặc gợi ý trả lời..."
            }
            className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={dismissAllPopups}
              className="min-h-[36px] rounded-xl px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              {isEn ? "Cancel" : "Hủy"}
            </button>
            <button
              type="button"
              onClick={() => handleApplyHighlight(newNoteColor, newNoteText)}
              className="min-h-[36px] rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              {isEn ? "Save Note" : "Lưu ghi chú"}
            </button>
          </div>
        </div>
      )}

      {/* EXISTING HIGHLIGHT / NOTE POPOVER (Recolor, View/Edit Note, Copy, Save Flashcard, Delete) */}
      {activePopover && activeAnnotation && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label={isEn ? "Manage highlight" : "Tùy chỉnh đoạn tô sáng"}
          data-no-flashcard-popup="true"
          style={{
            left: `${activePopover.x}px`,
            top: `${activePopover.y}px`,
            transform: activePopover.placeBelow
              ? "translate(-50%, 0)"
              : "translate(-50%, -100%)",
          }}
          className="fixed z-[60] w-80 max-w-[calc(100vw-24px)] rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xl dark:border-slate-700 dark:bg-slate-900 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="line-clamp-2 text-xs font-medium italic text-slate-600 dark:text-slate-300">
              &ldquo;{activeAnnotation.text}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setActivePopover(null)}
              aria-label={isEn ? "Close" : "Đóng"}
              className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Note view or inline editor */}
          {activePopover.editingNote ? (
            <div className="space-y-2">
              <textarea
                autoFocus
                rows={3}
                value={activePopover.noteDraft}
                onChange={(e) =>
                  setActivePopover((prev) =>
                    prev ? { ...prev, noteDraft: e.target.value } : null
                  )
                }
                placeholder={
                  isEn ? "Edit note..." : "Nhập hoặc sửa ghi chú..."
                }
                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setActivePopover((prev) =>
                      prev
                        ? {
                            ...prev,
                            editingNote: false,
                            noteDraft: activeAnnotation.note ?? "",
                          }
                        : null
                    )
                  }
                  className="min-h-[36px] rounded-xl px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {isEn ? "Cancel" : "Hủy"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateAnnotation(activeAnnotation.id, {
                      note: activePopover.noteDraft,
                    });
                    setActivePopover((prev) =>
                      prev ? { ...prev, editingNote: false } : null
                    );
                  }}
                  className="min-h-[36px] rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  {isEn ? "Save" : "Lưu"}
                </button>
              </div>
            </div>
          ) : activeAnnotation.note ? (
            <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-2.5 text-xs text-slate-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-slate-200">
              <p className="whitespace-pre-wrap">{activeAnnotation.note}</p>
            </div>
          ) : null}

          {/* Action bar */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2 dark:border-slate-800">
            {/* Color switcher */}
            <div className="flex items-center gap-1.5">
              {(["amber", "sky"] as const).map((clr) => (
                <button
                  key={clr}
                  type="button"
                  onClick={() =>
                    onUpdateAnnotation(activeAnnotation.id, { color: clr })
                  }
                  aria-label={
                    clr === "amber"
                      ? isEn
                        ? "Switch to yellow"
                        : "Đổi sang màu vàng"
                      : isEn
                      ? "Switch to blue"
                      : "Đổi sang màu xanh dương"
                  }
                  title={
                    clr === "amber"
                      ? isEn
                        ? "Yellow"
                        : "Màu vàng"
                      : isEn
                      ? "Blue"
                      : "Màu xanh"
                  }
                  className={`flex h-9 w-9 items-center justify-center rounded-xl border transition cursor-pointer ${
                    clr === "amber"
                      ? "border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300"
                      : "border-sky-200 bg-sky-100 text-sky-800 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-300"
                  } ${
                    activeAnnotation.color === clr
                      ? "ring-2 ring-emerald-600"
                      : "opacity-70 hover:opacity-100"
                  }`}
                >
                  <Highlighter className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>

            {/* Note / Copy / Flashcard / Delete */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setActivePopover((prev) =>
                    prev
                      ? {
                          ...prev,
                          editingNote: true,
                          noteDraft: activeAnnotation.note ?? "",
                        }
                      : null
                  )
                }
                aria-label={
                  activeAnnotation.note
                    ? isEn
                      ? "Edit note"
                      : "Sửa ghi chú"
                    : isEn
                    ? "Add note"
                    : "Thêm ghi chú"
                }
                title={
                  activeAnnotation.note
                    ? isEn
                      ? "Edit note"
                      : "Sửa ghi chú"
                    : isEn
                    ? "Add note"
                    : "Thêm ghi chú"
                }
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => void handleCopyText(activeAnnotation.text)}
                aria-label={isEn ? "Copy text" : "Sao chép"}
                title={isEn ? "Copy text" : "Sao chép"}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => handleSaveToFlashcard(activeAnnotation.text)}
                aria-label={isEn ? "Save to Flashcard" : "Lưu vào Flashcard"}
                title={isEn ? "Save to Flashcard" : "Lưu vào Flashcard"}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60 cursor-pointer"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onDeleteAnnotation(activeAnnotation.id);
                  setActivePopover(null);
                }}
                aria-label={isEn ? "Delete highlight" : "Xóa tô sáng"}
                title={isEn ? "Delete highlight" : "Xóa tô sáng"}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-900/60 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
