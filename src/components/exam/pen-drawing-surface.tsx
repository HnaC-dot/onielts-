"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Eraser,
  Hand,
  Highlighter,
  PenTool,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { useAuthOwnerId } from "@/components/auth-hint-context";
import {
  buildCharAnchorKey,
  buildHighlighterPath,
  buildPenRibbonPath,
  buildPenStorageKey,
  buildStrokeRenderRuns,
  createPenStrokeId,
  DEFAULT_HIGHLIGHTER_SIZE,
  DEFAULT_PEN_SIZE,
  HIGHLIGHTER_COLORS,
  isHorizontalUnderlineStroke,
  loadPenStrokes,
  MAX_PEN_UNDO_HISTORY,
  normalizePoint,
  PEN_COLORS,
  resolveStrokeColorClass,
  savePenStrokes,
  shouldAppendPoint,
  strokeIntersectsEraser,
  type AnchorBox,
  type CharAnchorPoint,
  type HighlighterColorId,
  type PenColorId,
  type PenStroke,
  type PenStrokeSegment,
  type PenTool as PenToolType,
} from "@/lib/pen-strokes";

const FORM_CONTROL_SELECTOR =
  'input, textarea, select, option, [contenteditable="true"]';
const GAP_TRIGGER_SELECTOR = '[data-pen-gap-trigger="true"]';
const GAP_EDITOR_SELECTOR = '[data-pen-gap-editor="true"]';
const INTERACTIVE_CLICK_SELECTOR =
  'button, a, label, summary, [role="radio"], [role="checkbox"], [role="option"], [data-pen-ignore="true"]';
const IGNORED_TEXT_SELECTOR =
  '[data-annotation-ui="true"], [data-pen-ignore-text="true"], [data-pen-layer="true"], input, textarea, select, option, details';
const DRAG_THRESHOLD_PX = 5;
const MAX_CHAR_ANCHOR_DIST_PX = 44;

function blurActiveFormControl(): void {
  if (typeof document === "undefined") return;
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    (active.tagName === "INPUT" ||
      active.tagName === "TEXTAREA" ||
      active.tagName === "SELECT" ||
      active.isContentEditable)
  ) {
    active.blur();
  }
}

export interface PenSurfaceHandle {
  undo: () => boolean;
  clear: () => boolean;
  getStrokeCount: () => number;
  getUndoCount: () => number;
}

export interface PenModeController {
  tool: PenToolType;
  setTool: (tool: PenToolType) => void;
  penColor: PenColorId;
  setPenColor: (color: PenColorId) => void;
  highlighterColor: HighlighterColorId;
  setHighlighterColor: (color: HighlighterColorId) => void;
  palmRejection: boolean;
  setPalmRejection: React.Dispatch<React.SetStateAction<boolean>>;
  canUndo: boolean;
  canClear: boolean;
  undo: () => void;
  clearAll: () => void;
  registerSurface: (id: string, handle: PenSurfaceHandle) => () => void;
  notifySurfaceMutation: (id: string, pushedUndo?: boolean) => void;
}

export interface PenDrawingSurfaceProps {
  /** Whether Pen / Apple Pencil Mode is currently active */
  enabled: boolean;
  /** Optional callback to toggle Pen Mode (used by the smart stylus detection toast) */
  onEnableChange?: (next: boolean) => void;
  /** Stable identifier of the current exam (e.g. test.id or test.slug) */
  testId: string;
  /** Active passage / questions pane key (strokes are persisted per testId + passageIndex) */
  passageIndex: number | string;
  /** Locale flag for bilingual VI / EN UI */
  isEn: boolean;
  /** Persist strokes to localStorage (disable for ephemeral admin preview) */
  persist?: boolean;
  /** Show a gentle one-time toast when a stylus touches the surface while Pen Mode is off */
  detectStylusPrompt?: boolean;
  /** Allow clicking/typing inside child form controls & answer buttons while dragging draws */
  allowInteractiveControls?: boolean;
  /** Optional shared controller so multiple panes (Passage + Questions) share one toolbar & undo stack */
  controller?: PenModeController;
  /** Unique ID within a shared controller (e.g. "passage" | "questions") */
  surfaceId?: string;
  /** Optional callback to synchronously dismiss an open gap-fill text input before drawing */
  onDismissActiveInput?: () => void;
  children: React.ReactNode;
}

// Preserve user tool preferences and stylus-toast dismissal across Passage 1/2/3 switches
const dismissedStylusPromptSessions = new Set<string>();
const sharedPenPrefs: {
  tool: PenToolType;
  penColor: PenColorId;
  highlighterColor: HighlighterColorId;
  palmRejection: boolean;
} = {
  tool: "pen",
  penColor: "red",
  highlighterColor: "yellow",
  palmRejection: true,
};

function pushUndoSnapshot(history: PenStroke[][], snapshot: PenStroke[]): PenStroke[][] {
  const next = [...history, snapshot];
  return next.length > MAX_PEN_UNDO_HISTORY
    ? next.slice(next.length - MAX_PEN_UNDO_HISTORY)
    : next;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function walkAnchorTextNodes(anchorEl: HTMLElement): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(anchorEl, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement?.closest(IGNORED_TEXT_SELECTOR)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  let current = walker.nextNode();
  while (current) {
    nodes.push(current as Text);
    current = walker.nextNode();
  }
  return nodes;
}

function getCharPositionInAnchor(
  anchorEl: HTMLElement,
  charOffset: number,
  rootRect: DOMRect
): CharAnchorPoint | null {
  const nodes = walkAnchorTextNodes(anchorEl);
  let remaining = charOffset;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const len = node.data.length;
    if (len === 0) continue;
    if (remaining < len || i === nodes.length - 1) {
      const idx = Math.max(0, Math.min(len - 1, remaining));
      const range = document.createRange();
      range.setStart(node, idx);
      range.setEnd(node, Math.min(len, idx + 1));
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        return {
          x: round1(rect.left + rect.width / 2 - rootRect.left),
          y: round1(rect.top + rect.height / 2 - rootRect.top),
        };
      }
      // If landed on collapsed whitespace/newline, try adjacent visible character in same node
      for (const delta of [1, -1, 2, -2]) {
        const alt = idx + delta;
        if (alt >= 0 && alt < len) {
          range.setStart(node, alt);
          range.setEnd(node, alt + 1);
          const altRect = range.getBoundingClientRect();
          if (altRect.width > 0 || altRect.height > 0) {
            return {
              x: round1(altRect.left + altRect.width / 2 - rootRect.left),
              y: round1(altRect.top + altRect.height / 2 - rootRect.top),
            };
          }
        }
      }
      return null;
    }
    remaining -= len;
  }
  return null;
}

function getCaretTextPoint(clientX: number, clientY: number): { node: Text; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node | null; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  if (typeof doc.caretPositionFromPoint === "function") {
    const pos = doc.caretPositionFromPoint(clientX, clientY);
    if (pos?.offsetNode && pos.offsetNode.nodeType === Node.TEXT_NODE) {
      return { node: pos.offsetNode as Text, offset: pos.offset };
    }
  }
  if (typeof doc.caretRangeFromPoint === "function") {
    const range = doc.caretRangeFromPoint(clientX, clientY);
    if (range?.startContainer && range.startContainer.nodeType === Node.TEXT_NODE) {
      return { node: range.startContainer as Text, offset: range.startOffset };
    }
  }
  return null;
}

interface IndexedWord {
  midCharOffset: number;
  center: CharAnchorPoint;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function readAnchorFontSize(anchorEl: HTMLElement): number | undefined {
  if (typeof window === "undefined") return undefined;
  const sampleEl = anchorEl.querySelector<HTMLElement>("[data-annotatable]") ?? anchorEl;
  const parsed = parseFloat(window.getComputedStyle(sampleEl).fontSize);
  return Number.isFinite(parsed) && parsed > 0 ? round1(parsed) : undefined;
}

function indexWordsInAnchor(
  anchorEl: HTMLElement,
  rootRect: DOMRect,
  bandMinY: number,
  bandMaxY: number
): IndexedWord[] {
  const nodes = walkAnchorTextNodes(anchorEl);
  const words: IndexedWord[] = [];
  const range = document.createRange();
  let baseOffset = 0;

  for (const node of nodes) {
    const text = node.data;
    const len = text.length;
    if (len === 0) continue;

    // Quick vertical reject for whole text node when far outside the stroke's vertical band
    range.setStart(node, 0);
    range.setEnd(node, len);
    const nodeRect = range.getBoundingClientRect();
    if (
      (nodeRect.width === 0 && nodeRect.height === 0) ||
      nodeRect.bottom - rootRect.top < bandMinY ||
      nodeRect.top - rootRect.top > bandMaxY
    ) {
      baseOffset += len;
      continue;
    }

    const wordRegex = /\S+/g;
    let match: RegExpExecArray | null;
    while ((match = wordRegex.exec(text)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      range.setStart(node, start);
      range.setEnd(node, end);
      const wordRect = range.getBoundingClientRect();
      if (wordRect.width <= 0 && wordRect.height <= 0) continue;

      const top = wordRect.top - rootRect.top;
      const bottom = wordRect.bottom - rootRect.top;
      if (bottom < bandMinY || top > bandMaxY) continue;

      const midLocal = start + Math.floor((end - start) / 2);
      range.setStart(node, midLocal);
      range.setEnd(node, Math.min(len, midLocal + 1));
      const charRect = range.getBoundingClientRect();
      const targetRect = charRect.width > 0 || charRect.height > 0 ? charRect : wordRect;

      words.push({
        midCharOffset: baseOffset + midLocal,
        center: {
          x: round1(targetRect.left + targetRect.width / 2 - rootRect.left),
          y: round1(targetRect.top + targetRect.height / 2 - rootRect.top),
        },
        left: wordRect.left - rootRect.left,
        right: wordRect.right - rootRect.left,
        top,
        bottom,
      });
    }

    baseOffset += len;
  }

  return words;
}

function findNearestWordForPoint(
  words: IndexedWord[],
  px: number,
  py: number
): IndexedWord | null {
  let best: IndexedWord | null = null;
  let bestScore = Infinity;

  for (const w of words) {
    const dx = px < w.left ? w.left - px : px > w.right ? px - w.right : 0;
    let dy = 0;
    if (py < w.top) {
      // Penalize words below the stroke slightly vs words above it so underlines drawn
      // in the leading gap cleanly lock to the line above them.
      dy = (w.top - py) * 1.45;
    } else if (py > w.bottom) {
      dy = py - w.bottom;
    }
    const score = Math.hypot(dx, dy);
    if (score < bestScore) {
      bestScore = score;
      best = w;
    }
  }

  return best && bestScore <= MAX_CHAR_ANCHOR_DIST_PX ? best : null;
}

function findCharacterAnchorForStroke(
  root: HTMLElement,
  overlayEl: SVGSVGElement | null,
  rawPxPoints: Array<{ x: number; y: number; p?: number }>,
  rootRect: DOMRect
): {
  anchorId: string;
  charOffset: number;
  center: CharAnchorPoint;
  anchorRect: DOMRect;
  anchorFontSize?: number;
  segments?: PenStrokeSegment[];
  extraCharAnchors?: Record<string, CharAnchorPoint>;
} | null {
  if (rawPxPoints.length === 0) return null;

  let minX = rawPxPoints[0].x;
  let maxX = rawPxPoints[0].x;
  let minY = rawPxPoints[0].y;
  let maxY = rawPxPoints[0].y;
  for (const pt of rawPxPoints) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const midIdx = Math.floor(rawPxPoints.length / 2);
  const first = rawPxPoints[0];
  const mid = rawPxPoints[midIdx];
  const last = rawPxPoints[rawPxPoints.length - 1];
  const boxCenter = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };

  // Primary path: Range-based word indexing (100% immune to iPadOS Safari caretRangeFromPoint
  // returning null on -webkit-user-select: none, plus underline-aware upward bias & word segmentation)
  const hitAnchor = findAnchorAtPoint(
    root,
    rootRect.left + boxCenter.x,
    rootRect.top + boxCenter.y
  );
  if (hitAnchor) {
    const words = indexWordsInAnchor(
      hitAnchor.el,
      rootRect,
      minY - MAX_CHAR_ANCHOR_DIST_PX,
      maxY + MAX_CHAR_ANCHOR_DIST_PX
    );
    if (words.length > 0) {
      const primaryWord =
        findNearestWordForPoint(words, boxCenter.x, boxCenter.y) ??
        findNearestWordForPoint(words, mid.x, mid.y) ??
        findNearestWordForPoint(words, first.x, first.y) ??
        findNearestWordForPoint(words, last.x, last.y);

      if (primaryWord) {
        const anchorFontSize = readAnchorFontSize(hitAnchor.el);
        let segments: PenStrokeSegment[] | undefined;
        let extraCharAnchors: Record<string, CharAnchorPoint> | undefined;

        // Only partition TRUE open, flat, monotonic horizontal underlines/highlights into per-word
        // segments (never circles, ovals, loops, or arrows), locked strictly to primaryWord's visual line.
        const isMultiWordHorizontal = isHorizontalUnderlineStroke(
          rawPxPoints,
          anchorFontSize ?? 16
        );
        if (isMultiWordHorizontal) {
          const lineBand = Math.max(10, (anchorFontSize ?? 16) * 0.75);
          const sameLineWords = words.filter(
            (w) => Math.abs(w.center.y - primaryWord.center.y) < lineBand
          );
          const builtSegments: PenStrokeSegment[] = [];
          const wordCenters: Record<string, CharAnchorPoint> = {};
          let lastWord: IndexedWord = primaryWord;

          for (const pt of rawPxPoints) {
            const matched = findNearestWordForPoint(sameLineWords, pt.x, pt.y) ?? lastWord;
            lastWord = matched;
            wordCenters[buildCharAnchorKey(hitAnchor.id, matched.midCharOffset)] = matched.center;
            const localPt = {
              x: round1(pt.x - matched.center.x),
              y: round1(pt.y - matched.center.y),
              ...(pt.p !== undefined ? { p: pt.p } : {}),
            };
            const prevSeg = builtSegments[builtSegments.length - 1];
            if (prevSeg && prevSeg.charOffset === matched.midCharOffset) {
              prevSeg.points.push(localPt);
            } else {
              builtSegments.push({
                charOffset: matched.midCharOffset,
                points: [localPt],
              });
            }
          }

          if (builtSegments.length >= 2) {
            segments = builtSegments;
            extraCharAnchors = wordCenters;
          }
        }

        return {
          anchorId: hitAnchor.id,
          charOffset: primaryWord.midCharOffset,
          center: primaryWord.center,
          anchorRect: hitAnchor.rect,
          anchorFontSize,
          segments,
          extraCharAnchors,
        };
      }
    }
  }

  // Secondary fallback: caretRangeFromPoint / caretPositionFromPoint (temporarily removing
  // pen-mode-surface so WebKit's -webkit-user-select: none does not block caret lookup)
  const probes = [boxCenter, mid, first, last];
  const prevPointerEvents = overlayEl ? overlayEl.style.pointerEvents : "";
  const hadPenSurfaceClass = root.classList.contains("pen-mode-surface");
  if (overlayEl) overlayEl.style.pointerEvents = "none";
  if (hadPenSurfaceClass) root.classList.remove("pen-mode-surface");

  try {
    for (const probe of probes) {
      const clientX = rootRect.left + probe.x;
      const clientY = rootRect.top + probe.y;
      const caret = getCaretTextPoint(clientX, clientY);
      if (!caret) continue;
      if (!root.contains(caret.node)) continue;
      if (caret.node.parentElement?.closest(IGNORED_TEXT_SELECTOR)) continue;

      const anchorEl = caret.node.parentElement?.closest<HTMLElement>("[data-pen-anchor]");
      const anchorId = anchorEl?.dataset.penAnchor;
      if (!anchorEl || !anchorId) continue;

      const nodes = walkAnchorTextNodes(anchorEl);
      let baseOffset = 0;
      let found = false;
      for (const n of nodes) {
        if (n === caret.node) {
          found = true;
          break;
        }
        baseOffset += n.data.length;
      }
      if (!found || caret.node.data.length === 0) continue;

      // Prefer a non-whitespace character right at or beside the caret
      let localIdx = Math.max(0, Math.min(caret.node.data.length - 1, caret.offset));
      if (/\s/.test(caret.node.data[localIdx] ?? "")) {
        if (localIdx > 0 && !/\s/.test(caret.node.data[localIdx - 1] ?? "")) {
          localIdx -= 1;
        } else if (
          localIdx + 1 < caret.node.data.length &&
          !/\s/.test(caret.node.data[localIdx + 1] ?? "")
        ) {
          localIdx += 1;
        }
      }

      const charOffset = baseOffset + localIdx;
      const center = getCharPositionInAnchor(anchorEl, charOffset, rootRect);
      if (!center) continue;

      const dist = Math.hypot(probe.x - center.x, probe.y - center.y);
      if (dist > MAX_CHAR_ANCHOR_DIST_PX) continue;

      return {
        anchorId,
        charOffset,
        center,
        anchorRect: anchorEl.getBoundingClientRect(),
        anchorFontSize: readAnchorFontSize(anchorEl),
      };
    }
    return null;
  } finally {
    if (hadPenSurfaceClass) root.classList.add("pen-mode-surface");
    if (overlayEl) overlayEl.style.pointerEvents = prevPointerEvents;
  }
}

function measureSurfaceLayout(
  root: HTMLElement,
  strokes: PenStroke[]
): {
  width: number;
  height: number;
  anchors: Record<string, AnchorBox>;
  charAnchors: Record<string, CharAnchorPoint>;
  anchorFontSizes: Record<string, number>;
} {
  const rootRect = root.getBoundingClientRect();
  const anchors: Record<string, AnchorBox> = {};
  const anchorFontSizes: Record<string, number> = {};
  const anchorElById = new Map<string, HTMLElement>();
  const nodes = root.querySelectorAll<HTMLElement>("[data-pen-anchor]");
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const id = el.dataset.penAnchor;
    if (!id) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    anchorElById.set(id, el);
    anchors[id] = {
      left: round1(rect.left - rootRect.left),
      top: round1(rect.top - rootRect.top),
      width: round1(rect.width),
      height: round1(rect.height),
    };
    const fs = readAnchorFontSize(el);
    if (fs !== undefined) {
      anchorFontSizes[id] = fs;
    }
  }

  const charAnchors: Record<string, CharAnchorPoint> = {};
  const recordChar = (anchorId: string, charOffset: number) => {
    const key = buildCharAnchorKey(anchorId, charOffset);
    if (charAnchors[key]) return;
    const anchorEl = anchorElById.get(anchorId);
    if (!anchorEl) return;
    const pt = getCharPositionInAnchor(anchorEl, charOffset, rootRect);
    if (pt) {
      charAnchors[key] = pt;
    }
  };

  for (const stroke of strokes) {
    if (!stroke.anchorId) continue;
    if (typeof stroke.anchorCharOffset === "number") {
      recordChar(stroke.anchorId, stroke.anchorCharOffset);
    }
    if (stroke.segments) {
      for (const seg of stroke.segments) {
        recordChar(stroke.anchorId, seg.charOffset);
      }
    }
  }

  return {
    width: Math.round(rootRect.width),
    height: Math.round(rootRect.height),
    anchors,
    charAnchors,
    anchorFontSizes,
  };
}

function sameAnchorFontSizes(
  a: Record<string, number>,
  b: Record<string, number>
): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    const fa = a[key];
    const fb = b[key];
    if (fb === undefined || Math.abs(fa - fb) >= 0.1) return false;
  }
  return true;
}

function sameCharAnchors(
  a: Record<string, CharAnchorPoint>,
  b: Record<string, CharAnchorPoint>
): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    const pa = a[key];
    const pb = b[key];
    if (!pb) return false;
    if (Math.abs(pa.x - pb.x) >= 0.5 || Math.abs(pa.y - pb.y) >= 0.5) {
      return false;
    }
  }
  return true;
}

function sameAnchorBoxes(
  a: Record<string, AnchorBox>,
  b: Record<string, AnchorBox>
): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    const ba = a[key];
    const bb = b[key];
    if (!bb) return false;
    if (
      Math.abs(ba.left - bb.left) >= 0.5 ||
      Math.abs(ba.top - bb.top) >= 0.5 ||
      Math.abs(ba.width - bb.width) >= 0.5 ||
      Math.abs(ba.height - bb.height) >= 0.5
    ) {
      return false;
    }
  }
  return true;
}

function findAnchorAtPoint(
  root: HTMLElement,
  clientX: number,
  clientY: number
): { id: string; el: HTMLElement; rect: DOMRect } | null {
  const nodes = root.querySelectorAll<HTMLElement>("[data-pen-anchor]");
  let bestHit: { id: string; el: HTMLElement; rect: DOMRect; area: number } | null = null;
  let nearest: { id: string; el: HTMLElement; rect: DOMRect; distSq: number } | null = null;

  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const id = el.dataset.penAnchor;
    if (!id) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;

    if (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    ) {
      const area = rect.width * rect.height;
      // Prefer the smallest (most specific) anchor containing the pointer
      if (!bestHit || area < bestHit.area) {
        bestHit = { id, el, rect, area };
      }
      continue;
    }

    const clampedX = Math.min(rect.right, Math.max(rect.left, clientX));
    const clampedY = Math.min(rect.bottom, Math.max(rect.top, clientY));
    const dx = clientX - clampedX;
    const dy = clientY - clampedY;
    const distSq = dx * dx + dy * dy;
    if (!nearest || distSq < nearest.distSq) {
      nearest = { id, el, rect, distSq };
    }
  }

  if (bestHit) return { id: bestHit.id, el: bestHit.el, rect: bestHit.rect };
  return nearest ? { id: nearest.id, el: nearest.el, rect: nearest.rect } : null;
}

/**
 * Shared controller hook allowing multiple `<PenDrawingSurface>` panes (e.g. Reading Passage + Questions)
 * to share a single tool/color/palm-rejection toolbar, chronological Undo (`Ctrl/Cmd+Z`), and Clear.
 */
export function usePenModeController({
  enabled,
  sectionKey,
}: {
  enabled: boolean;
  sectionKey: string;
}): PenModeController {
  const [tool, setTool] = useState<PenToolType>(() => sharedPenPrefs.tool);
  const [penColor, setPenColor] = useState<PenColorId>(() => sharedPenPrefs.penColor);
  const [highlighterColor, setHighlighterColor] = useState<HighlighterColorId>(
    () => sharedPenPrefs.highlighterColor
  );
  const [palmRejection, setPalmRejection] = useState<boolean>(
    () => sharedPenPrefs.palmRejection
  );
  const [canUndo, setCanUndo] = useState(false);
  const [canClear, setCanClear] = useState(false);

  const surfacesRef = useRef<Map<string, PenSurfaceHandle>>(new Map());
  // Each entry is a batch of surface IDs mutated in a single step (1 surface for draw/erase, multiple for Clear All)
  const undoOrderRef = useRef<string[][]>([]);

  useEffect(() => {
    sharedPenPrefs.tool = tool;
    sharedPenPrefs.penColor = penColor;
    sharedPenPrefs.highlighterColor = highlighterColor;
    sharedPenPrefs.palmRejection = palmRejection;
  }, [tool, penColor, highlighterColor, palmRejection]);

  const recomputeCapabilities = useCallback(() => {
    let totalStrokes = 0;
    let totalUndo = 0;
    surfacesRef.current.forEach((handle) => {
      totalStrokes += handle.getStrokeCount();
      totalUndo += handle.getUndoCount();
    });
    setCanClear(totalStrokes > 0);
    setCanUndo(undoOrderRef.current.length > 0 && totalUndo > 0);
  }, []);

  // Reset cross-pane undo order when switching exam sections
  useEffect(() => {
    undoOrderRef.current = [];
    const frameId = window.requestAnimationFrame(recomputeCapabilities);
    return () => window.cancelAnimationFrame(frameId);
  }, [sectionKey, recomputeCapabilities]);

  const registerSurface = useCallback(
    (id: string, handle: PenSurfaceHandle) => {
      surfacesRef.current.set(id, handle);
      recomputeCapabilities();
      return () => {
        surfacesRef.current.delete(id);
        undoOrderRef.current = undoOrderRef.current
          .map((batch) => batch.filter((entry) => entry !== id))
          .filter((batch) => batch.length > 0);
        recomputeCapabilities();
      };
    },
    [recomputeCapabilities]
  );

  const notifySurfaceMutation = useCallback(
    (id: string, pushedUndo = false) => {
      if (pushedUndo) {
        const next = [...undoOrderRef.current, [id]];
        undoOrderRef.current =
          next.length > MAX_PEN_UNDO_HISTORY
            ? next.slice(next.length - MAX_PEN_UNDO_HISTORY)
            : next;
      }
      recomputeCapabilities();
    },
    [recomputeCapabilities]
  );

  const undo = useCallback(() => {
    while (undoOrderRef.current.length > 0) {
      const batch = undoOrderRef.current.pop()!;
      let undone = false;
      for (const id of batch) {
        const handle = surfacesRef.current.get(id);
        if (handle?.undo()) {
          undone = true;
        }
      }
      if (undone) break;
    }
    recomputeCapabilities();
  }, [recomputeCapabilities]);

  const clearAll = useCallback(() => {
    const clearedIds: string[] = [];
    surfacesRef.current.forEach((handle, id) => {
      if (handle.clear()) {
        clearedIds.push(id);
      }
    });
    if (clearedIds.length > 0) {
      const next = [...undoOrderRef.current, clearedIds];
      undoOrderRef.current =
        next.length > MAX_PEN_UNDO_HISTORY
          ? next.slice(next.length - MAX_PEN_UNDO_HISTORY)
          : next;
    }
    recomputeCapabilities();
  }, [recomputeCapabilities]);

  // Unified Ctrl/Cmd+Z undo across both Passage & Questions while Pen Mode is ON
  useEffect(() => {
    if (!enabled || !canUndo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== "z") return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          active.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      undo();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled, canUndo, undo]);

  return useMemo(
    () => ({
      tool,
      setTool,
      penColor,
      setPenColor,
      highlighterColor,
      setHighlighterColor,
      palmRejection,
      setPalmRejection,
      canUndo,
      canClear,
      undo,
      clearAll,
      registerSurface,
      notifySurfaceMutation,
    }),
    [
      tool,
      penColor,
      highlighterColor,
      palmRejection,
      canUndo,
      canClear,
      undo,
      clearAll,
      registerSurface,
      notifySurfaceMutation,
    ]
  );
}

export interface PenModeToolbarProps {
  tool: PenToolType;
  onToolChange: (tool: PenToolType) => void;
  penColor: PenColorId;
  onPenColorChange: (color: PenColorId) => void;
  highlighterColor: HighlighterColorId;
  onHighlighterColorChange: (color: HighlighterColorId) => void;
  palmRejection: boolean;
  onTogglePalmRejection: () => void;
  canUndo: boolean;
  onUndo: () => void;
  canClear: boolean;
  onClear: () => void;
  isEn: boolean;
  compactHint?: string;
}

export function PenModeToolbar({
  tool,
  onToolChange,
  penColor,
  onPenColorChange,
  highlighterColor,
  onHighlighterColorChange,
  palmRejection,
  onTogglePalmRejection,
  canUndo,
  onUndo,
  canClear,
  onClear,
  isEn,
  compactHint,
}: PenModeToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label={isEn ? "Pen drawing tools" : "Thanh công cụ chế độ bút"}
      data-no-flashcard-popup="true"
      data-annotation-ui="true"
      className="pointer-events-auto inline-flex flex-wrap items-center gap-1 rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95"
    >
      {/* Pen tool */}
      <button
        type="button"
        aria-pressed={tool === "pen"}
        onClick={() => onToolChange("pen")}
        title={isEn ? "Pen (underline & circle)" : "Bút bi (gạch chân, khoanh từ khóa)"}
        className={`inline-flex h-8 items-center gap-1 rounded-xl px-2 text-xs font-semibold transition cursor-pointer ${
          tool === "pen"
            ? "bg-emerald-600 text-white shadow-xs"
            : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        }`}
      >
        <PenTool className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{isEn ? "Pen" : "Bút"}</span>
      </button>

      {/* Highlighter tool */}
      <button
        type="button"
        aria-pressed={tool === "highlighter"}
        onClick={() => onToolChange("highlighter")}
        title={isEn ? "Highlighter" : "Bút Highlight"}
        className={`inline-flex h-8 items-center gap-1 rounded-xl px-2 text-xs font-semibold transition cursor-pointer ${
          tool === "highlighter"
            ? "bg-emerald-600 text-white shadow-xs"
            : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        }`}
      >
        <Highlighter className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Highlight</span>
      </button>

      {/* Eraser tool */}
      <button
        type="button"
        aria-pressed={tool === "eraser"}
        onClick={() => onToolChange("eraser")}
        title={isEn ? "Eraser (drag across strokes)" : "Tẩy (kéo qua nét để xóa)"}
        className={`inline-flex h-8 items-center gap-1 rounded-xl px-2 text-xs font-semibold transition cursor-pointer ${
          tool === "eraser"
            ? "bg-emerald-600 text-white shadow-xs"
            : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        }`}
      >
        <Eraser className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{isEn ? "Eraser" : "Tẩy"}</span>
      </button>

      {/* Quick color picker for active ink tool */}
      {tool !== "eraser" && (
        <>
          <span
            aria-hidden="true"
            className="mx-0.5 h-5 w-px bg-slate-200 dark:bg-slate-700"
          />
          <div
            role="radiogroup"
            aria-label={isEn ? "Stroke color" : "Chọn màu nét"}
            className="flex items-center gap-1 px-0.5"
          >
            {tool === "pen"
              ? PEN_COLORS.map((clr) => {
                  const selected = penColor === clr.id;
                  return (
                    <button
                      key={clr.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={isEn ? clr.labelEn : clr.labelVi}
                      title={isEn ? clr.labelEn : clr.labelVi}
                      onClick={() => onPenColorChange(clr.id)}
                      className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${
                        selected
                          ? "ring-2 ring-emerald-500 ring-offset-1 dark:ring-offset-slate-900"
                          : "hover:bg-slate-100 dark:hover:bg-slate-800"
                      }`}
                    >
                      <span
                        className={`h-4 w-4 rounded-full border border-slate-300/80 dark:border-slate-600 ${clr.swatchClass}`}
                      />
                    </button>
                  );
                })
              : HIGHLIGHTER_COLORS.map((clr) => {
                  const selected = highlighterColor === clr.id;
                  return (
                    <button
                      key={clr.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={isEn ? clr.labelEn : clr.labelVi}
                      title={isEn ? clr.labelEn : clr.labelVi}
                      onClick={() => onHighlighterColorChange(clr.id)}
                      className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${
                        selected
                          ? "ring-2 ring-emerald-500 ring-offset-1 dark:ring-offset-slate-900"
                          : "hover:bg-slate-100 dark:hover:bg-slate-800"
                      }`}
                    >
                      <span
                        className={`h-4 w-4 rounded-full border border-slate-300/80 dark:border-slate-600 ${clr.swatchClass}`}
                      />
                    </button>
                  );
                })}
          </div>
        </>
      )}

      <span
        aria-hidden="true"
        className="mx-0.5 h-5 w-px bg-slate-200 dark:bg-slate-700"
      />

      {/* Undo */}
      <button
        type="button"
        disabled={!canUndo}
        onClick={onUndo}
        title={isEn ? "Undo stroke (Ctrl/Cmd+Z)" : "Hoàn tác nét vẽ (Ctrl/Cmd+Z)"}
        aria-label={isEn ? "Undo stroke" : "Hoàn tác nét vẽ"}
        className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
      >
        <Undo2 className="h-3.5 w-3.5" />
      </button>

      {/* Clear current section strokes */}
      <button
        type="button"
        disabled={!canClear}
        onClick={onClear}
        title={
          isEn
            ? "Clear all strokes on this section"
            : "Xóa hết nét của phần hiện tại"
        }
        aria-label={
          isEn
            ? "Clear all strokes on this section"
            : "Xóa hết nét của phần hiện tại"
        }
        className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950/50 cursor-pointer"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>

      <span
        aria-hidden="true"
        className="mx-0.5 h-5 w-px bg-slate-200 dark:bg-slate-700"
      />

      {/* Palm Rejection ("Chỉ nhận bút") toggle */}
      <button
        type="button"
        aria-pressed={palmRejection}
        onClick={onTogglePalmRejection}
        title={
          isEn
            ? "Palm rejection: ignore finger touches so you can scroll and tap answers with your hand while drawing with Apple Pencil (mouse still draws on desktop)"
            : "Chỉ nhận bút (Chống tỳ tay): bỏ qua ngón tay để cuộn trang & chọn đáp án bằng tay, chỉ vẽ bằng Apple Pencil (chuột máy tính vẫn vẽ bình thường)"
        }
        className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2 text-[11px] font-semibold transition cursor-pointer ${
          palmRejection
            ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
            : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        }`}
      >
        <Hand className="h-3.5 w-3.5 shrink-0" />
        <span>{isEn ? "Stylus only" : "Chỉ nhận bút"}</span>
      </button>

      {compactHint && (
        <span className="hidden lg:inline px-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          {compactHint}
        </span>
      )}
    </div>
  );
}

interface PendingInteractiveGesture {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  pressure?: number;
  isPen: boolean;
}

export function PenDrawingSurface({
  enabled,
  onEnableChange,
  testId,
  passageIndex,
  isEn,
  persist = true,
  detectStylusPrompt = true,
  allowInteractiveControls = false,
  controller,
  surfaceId,
  onDismissActiveInput,
  children,
}: PenDrawingSurfaceProps) {
  const ownerId = useAuthOwnerId();
  const storageKey = buildPenStorageKey(testId, passageIndex, ownerId);
  const resolvedSurfaceId = surfaceId ?? `pen:${testId}:p${passageIndex}`;

  const contentRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<SVGSVGElement | null>(null);

  const [layout, setLayout] = useState<{
    width: number;
    height: number;
    anchors: Record<string, AnchorBox>;
    charAnchors: Record<string, CharAnchorPoint>;
    anchorFontSizes: Record<string, number>;
  }>({
    width: 0,
    height: 0,
    anchors: {},
    charAnchors: {},
    anchorFontSizes: {},
  });
  const size = { width: layout.width, height: layout.height };
  const anchorBoxes = layout.anchors;
  const charAnchors = layout.charAnchors;
  const anchorFontSizes = layout.anchorFontSizes;

  const [strokes, setStrokes] = useState<PenStroke[]>([]);
  const [undoStack, setUndoStack] = useState<PenStroke[][]>([]);
  const [activeStroke, setActiveStroke] = useState<PenStroke | null>(null);
  const [eraserCursor, setEraserCursor] = useState<{ x: number; y: number } | null>(null);

  // Local fallback tool state when PenDrawingSurface is used standalone (without a shared controller)
  const [localTool, setLocalTool] = useState<PenToolType>(() => sharedPenPrefs.tool);
  const [localPenColor, setLocalPenColor] = useState<PenColorId>(() => sharedPenPrefs.penColor);
  const [localHighlighterColor, setLocalHighlighterColor] = useState<HighlighterColorId>(
    () => sharedPenPrefs.highlighterColor
  );
  const [localPalmRejection, setLocalPalmRejection] = useState<boolean>(
    () => sharedPenPrefs.palmRejection
  );
  const [showStylusToast, setShowStylusToast] = useState(false);

  const hasController = Boolean(controller);
  const registerSurface = controller?.registerSurface;
  const notifySurfaceMutation = controller?.notifySurfaceMutation;

  const tool = controller ? controller.tool : localTool;
  const penColor = controller ? controller.penColor : localPenColor;
  const highlighterColor = controller ? controller.highlighterColor : localHighlighterColor;
  const palmRejection = controller ? controller.palmRejection : localPalmRejection;

  const loadedKeyRef = useRef<string | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const activeStrokeRef = useRef<PenStroke | null>(null);
  const activeDraftPxRef = useRef<Array<{ x: number; y: number; p?: number }>>([]);
  const anchorBoxesRef = useRef<Record<string, AnchorBox>>(anchorBoxes);
  const charAnchorsRef = useRef<Record<string, CharAnchorPoint>>(charAnchors);
  const anchorFontSizesRef = useRef<Record<string, number>>(anchorFontSizes);
  const strokesRef = useRef<PenStroke[]>(strokes);
  const undoStackRef = useRef<PenStroke[][]>(undoStack);
  const eraserLastPxRef = useRef<{ x: number; y: number } | null>(null);
  const eraserDidMutateRef = useRef(false);
  const eraserPreSnapshotRef = useRef<PenStroke[] | null>(null);
  const pendingInteractiveRef = useRef<PendingInteractiveGesture | null>(null);
  const suppressNextClickRef = useRef(false);
  const onDismissActiveInputRef = useRef(onDismissActiveInput);

  useEffect(() => {
    onDismissActiveInputRef.current = onDismissActiveInput;
  }, [onDismissActiveInput]);

  const dismissActiveTextInput = useCallback(() => {
    onDismissActiveInputRef.current?.();
    blurActiveFormControl();
  }, []);

  useEffect(() => {
    anchorBoxesRef.current = anchorBoxes;
  }, [anchorBoxes]);

  useEffect(() => {
    charAnchorsRef.current = charAnchors;
  }, [charAnchors]);

  useEffect(() => {
    anchorFontSizesRef.current = anchorFontSizes;
  }, [anchorFontSizes]);

  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  useEffect(() => {
    undoStackRef.current = undoStack;
  }, [undoStack]);

  useEffect(() => {
    if (hasController) return;
    sharedPenPrefs.tool = localTool;
    sharedPenPrefs.penColor = localPenColor;
    sharedPenPrefs.highlighterColor = localHighlighterColor;
    sharedPenPrefs.palmRejection = localPalmRejection;
  }, [hasController, localTool, localPenColor, localHighlighterColor, localPalmRejection]);

  // Clear any lingering browser text selection, active text focus & dismiss stylus toast when Pen Mode turns ON
  useEffect(() => {
    if (!enabled) return;
    if (typeof window !== "undefined") {
      window.getSelection()?.removeAllRanges();
    }
    blurActiveFormControl();
    dismissedStylusPromptSessions.add(testId);
    const frameId = window.requestAnimationFrame(() => {
      setShowStylusToast(false);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [enabled, testId]);

  // Hydration-safe load from localStorage whenever testId / passageIndex changes
  useEffect(() => {
    loadedKeyRef.current = null;
    const loaded = persist ? loadPenStrokes(storageKey) : [];
    const frameId = window.requestAnimationFrame(() => {
      strokesRef.current = loaded;
      undoStackRef.current = [];
      setStrokes(loaded);
      setUndoStack([]);
      setActiveStroke(null);
      activeStrokeRef.current = null;
      activeDraftPxRef.current = [];
      loadedKeyRef.current = storageKey;
      const el = contentRef.current;
      if (el) {
        const measured = measureSurfaceLayout(el, loaded);
        anchorBoxesRef.current = measured.anchors;
        charAnchorsRef.current = measured.charAnchors;
        anchorFontSizesRef.current = measured.anchorFontSizes;
        setLayout(measured);
      }
      notifySurfaceMutation?.(resolvedSurfaceId, false);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [storageKey, persist, notifySurfaceMutation, resolvedSurfaceId]);

  // Sync strokes back to localStorage after initial load completes
  useEffect(() => {
    if (!persist || loadedKeyRef.current !== storageKey) return;
    savePenStrokes(storageKey, strokes);
  }, [persist, storageKey, strokes]);

  // POST-018: Gate MutationObserver & ResizeObserver so Pen Mode OFF incurs 0 forced reflows during exams.
  const shouldTrackSurfaceLayout = enabled || strokes.length > 0;
  useEffect(() => {
    if (!shouldTrackSurfaceLayout) return;
    const el = contentRef.current;
    if (!el) return;

    let rafId: number | null = null;
    let settleTimerId: number | null = null;

    const measureNow = () => {
      rafId = null;
      const measured = measureSurfaceLayout(el, strokesRef.current);
      anchorBoxesRef.current = measured.anchors;
      charAnchorsRef.current = measured.charAnchors;
      anchorFontSizesRef.current = measured.anchorFontSizes;
      setLayout((prev) =>
        prev.width === measured.width &&
        prev.height === measured.height &&
        sameAnchorBoxes(prev.anchors, measured.anchors) &&
        sameCharAnchors(prev.charAnchors, measured.charAnchors) &&
        sameAnchorFontSizes(prev.anchorFontSizes, measured.anchorFontSizes)
          ? prev
          : measured
      );
    };

    const scheduleMeasure = (withSettlePass = false) => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(measureNow);
      }
      if (withSettlePass) {
        if (settleTimerId !== null) window.clearTimeout(settleTimerId);
        settleTimerId = window.setTimeout(() => {
          settleTimerId = null;
          if (rafId === null) {
            rafId = window.requestAnimationFrame(measureNow);
          }
        }, 180);
      }
    };

    measureNow();

    const onResize = () => scheduleMeasure(false);
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(el);
    } else {
      window.addEventListener("resize", onResize);
    }

    let mutationObserver: MutationObserver | null = null;
    if (typeof MutationObserver !== "undefined") {
      mutationObserver = new MutationObserver((mutations) => {
        const hasExternalChange = mutations.some((m) => {
          const target = m.target instanceof Element ? m.target : m.target.parentElement;
          return !target?.closest('[data-pen-layer="true"]');
        });
        if (hasExternalChange) {
          scheduleMeasure(true);
        }
      });
      mutationObserver.observe(el, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "style", "open", "data-exam-font-size"],
      });
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (settleTimerId !== null) window.clearTimeout(settleTimerId);
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener("resize", onResize);
      }
      mutationObserver?.disconnect();
    };
  }, [shouldTrackSurfaceLayout]);

  const hasMeasuredSize = size.width > 0 && size.height > 0;

  // iPadOS Safari critical handler: prevent default on touchstart/touchmove ONLY for Apple Pencil
  // (touchType === 'stylus') or when Palm Rejection is explicitly toggled off, so fingers still scroll smoothly.
  // In interactive surfaces (Questions pane), allow stylus taps on form controls/buttons to focus or click,
  // while still blocking touchmove scroll/selection as soon as the stylus drags.
  useEffect(() => {
    const targetEl = allowInteractiveControls ? contentRef.current : overlayRef.current;
    if (!targetEl || !enabled) return;
    if (!allowInteractiveControls && !hasMeasuredSize) return;

    const isStylusTouch = (event: TouchEvent) => {
      for (let i = 0; i < event.touches.length; i++) {
        const touch = event.touches[i] as Touch & { touchType?: string };
        if (touch?.touchType === "stylus") return true;
      }
      return false;
    };

    const handleTouchStart = (rawEvent: Event) => {
      const event = rawEvent as TouchEvent;
      const stylus = isStylusTouch(event);
      const singleFingerDraw = !palmRejection && event.touches.length === 1;
      if (!stylus && !singleFingerDraw) return;

      const target = event.target instanceof Element ? event.target : null;

      if (stylus) {
        // Apple Pencil is strictly for drawing/highlighting/erasing around & across gap-fill blanks:
        // synchronously dismiss/blur any active text input first so iPadOS Scribble never captures strokes.
        dismissActiveTextInput();
        if (allowInteractiveControls) {
          const isGapControl =
            Boolean(target?.closest(FORM_CONTROL_SELECTOR)) ||
            Boolean(target?.closest(GAP_TRIGGER_SELECTOR)) ||
            Boolean(target?.closest(GAP_EDITOR_SELECTOR));
          if (!isGapControl && target?.closest(INTERACTIVE_CLICK_SELECTOR)) {
            return;
          }
        }
        event.preventDefault();
        return;
      }

      if (allowInteractiveControls) {
        if (
          target?.closest(FORM_CONTROL_SELECTOR) ||
          target?.closest(GAP_EDITOR_SELECTOR) ||
          target?.closest(INTERACTIVE_CLICK_SELECTOR)
        ) {
          return;
        }
      }
      dismissActiveTextInput();
      event.preventDefault();
    };

    const handleTouchMove = (rawEvent: Event) => {
      const event = rawEvent as TouchEvent;
      const stylus = isStylusTouch(event);
      const singleFingerDraw = !palmRejection && event.touches.length === 1;
      if (!stylus && !singleFingerDraw) return;

      if (!stylus && allowInteractiveControls) {
        const target = event.target instanceof Element ? event.target : null;
        if (
          target?.closest(FORM_CONTROL_SELECTOR) ||
          target?.closest(GAP_EDITOR_SELECTOR)
        ) {
          return;
        }
      }
      event.preventDefault();
    };

    targetEl.addEventListener("touchstart", handleTouchStart, { passive: false });
    targetEl.addEventListener("touchmove", handleTouchMove, { passive: false });
    return () => {
      targetEl.removeEventListener("touchstart", handleTouchStart);
      targetEl.removeEventListener("touchmove", handleTouchMove);
    };
  }, [enabled, palmRejection, hasMeasuredSize, allowInteractiveControls, dismissActiveTextInput]);

  const handleUndo = useCallback((): boolean => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return false;
    const previous = stack[stack.length - 1];
    const nextStack = stack.slice(0, -1);
    undoStackRef.current = nextStack;
    strokesRef.current = previous;
    const el = contentRef.current;
    if (el && previous.some((s) => typeof s.anchorCharOffset === "number" || Boolean(s.segments?.length))) {
      const measured = measureSurfaceLayout(el, previous);
      anchorBoxesRef.current = measured.anchors;
      charAnchorsRef.current = measured.charAnchors;
      anchorFontSizesRef.current = measured.anchorFontSizes;
      setLayout(measured);
    }
    setUndoStack(nextStack);
    setStrokes(previous);
    return true;
  }, []);

  const handleClear = useCallback((): boolean => {
    if (strokesRef.current.length === 0) return false;
    const nextStack = pushUndoSnapshot(undoStackRef.current, strokesRef.current);
    undoStackRef.current = nextStack;
    strokesRef.current = [];
    setUndoStack(nextStack);
    setStrokes([]);
    return true;
  }, []);

  // Register this surface with the shared controller if provided
  useEffect(() => {
    if (!registerSurface) return;
    return registerSurface(resolvedSurfaceId, {
      undo: handleUndo,
      clear: handleClear,
      getStrokeCount: () => strokesRef.current.length,
      getUndoCount: () => undoStackRef.current.length,
    });
  }, [registerSurface, resolvedSurfaceId, handleUndo, handleClear]);

  // Standalone keyboard Ctrl/Cmd+Z undo (when not managed by a shared controller)
  useEffect(() => {
    if (hasController || !enabled || undoStack.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== "z") return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          active.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      handleUndo();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [hasController, enabled, undoStack.length, handleUndo]);

  const isPointerAllowed = useCallback(
    (e: React.PointerEvent<Element>): boolean => {
      if (e.pointerType === "mouse" && e.button !== 0) return false;
      if (e.pointerType === "touch" && palmRejection) return false;
      return true;
    },
    [palmRejection]
  );

  const eraseSegment = useCallback(
    (
      startPx: { x: number; y: number },
      endPx: { x: number; y: number },
      width: number,
      height: number
    ) => {
      const current = strokesRef.current;
      if (current.length === 0) return;
      const surfaceSize = { width, height };
      const boxes = anchorBoxesRef.current;
      const chars = charAnchorsRef.current;
      const fontSizes = anchorFontSizesRef.current;
      const remaining = current.filter((stroke) => {
        const runs = buildStrokeRenderRuns(stroke, surfaceSize, boxes, chars, fontSizes);
        return !runs.some((run) =>
          strokeIntersectsEraser(
            { ...stroke, points: run.points, size: run.size },
            startPx,
            endPx,
            run.box.width,
            run.box.height,
            12,
            run.box.left,
            run.box.top
          )
        );
      });
      if (remaining.length !== current.length) {
        if (!eraserDidMutateRef.current) {
          eraserDidMutateRef.current = true;
          eraserPreSnapshotRef.current = current;
        }
        strokesRef.current = remaining;
        setStrokes(remaining);
      }
    },
    []
  );

  const beginStrokeAt = useCallback(
    (
      captureTarget: Element,
      pointerId: number,
      clientX: number,
      clientY: number,
      pressure: number | undefined
    ) => {
      const contentEl = contentRef.current;
      const rect = contentEl?.getBoundingClientRect();
      if (!contentEl || !rect || rect.width <= 0 || rect.height <= 0) return;

      activePointerIdRef.current = pointerId;
      try {
        captureTarget.setPointerCapture(pointerId);
      } catch {
        // Ignore pointer capture errors on synthetic events
      }

      if (tool === "eraser") {
        activeDraftPxRef.current = [];
        const px = { x: clientX - rect.left, y: clientY - rect.top };
        eraserLastPxRef.current = px;
        eraserDidMutateRef.current = false;
        eraserPreSnapshotRef.current = null;
        setEraserCursor(px);
        eraseSegment(px, px, rect.width, rect.height);
        return;
      }

      const rawPt = {
        x: clientX - rect.left,
        y: clientY - rect.top,
        ...(typeof pressure === "number" && Number.isFinite(pressure) && pressure > 0
          ? { p: Math.round(Math.min(1, Math.max(0.05, pressure)) * 100) / 100 }
          : {}),
      };
      activeDraftPxRef.current = [rawPt];

      const point = normalizePoint(clientX, clientY, rect, pressure, true);
      if (!point) return;

      const nextStroke: PenStroke = {
        id: createPenStrokeId(),
        tool,
        color: tool === "highlighter" ? highlighterColor : penColor,
        size: tool === "highlighter" ? DEFAULT_HIGHLIGHTER_SIZE : DEFAULT_PEN_SIZE,
        points: [point],
      };
      activeStrokeRef.current = nextStroke;
      setActiveStroke(nextStroke);
    },
    [tool, highlighterColor, penColor, eraseSegment]
  );

  const handleDrawPointerDown = useCallback(
    (e: React.PointerEvent<Element>) => {
      if (!enabled || !isPointerAllowed(e)) return;
      if (activePointerIdRef.current !== null || pendingInteractiveRef.current !== null) return;

      const isPen = e.pointerType === "pen";
      const target = e.target instanceof Element ? e.target : null;

      if (isPen) {
        dismissActiveTextInput();
      }

      if (allowInteractiveControls) {
        const isGapControl =
          Boolean(target?.closest(FORM_CONTROL_SELECTOR)) ||
          Boolean(target?.closest(GAP_TRIGGER_SELECTOR)) ||
          Boolean(target?.closest(GAP_EDITOR_SELECTOR));

        if (isPen) {
          // Apple Pencil draws directly on/around gap-fill controls without focusing or opening them.
          // Non-gap buttons (TFNG, MCQ, Flag, Bank) keep the 5px drag threshold.
          if (!isGapControl && target?.closest(INTERACTIVE_CLICK_SELECTOR)) {
            pendingInteractiveRef.current = {
              pointerId: e.pointerId,
              startClientX: e.clientX,
              startClientY: e.clientY,
              pressure: e.pressure,
              isPen: true,
            };
            return;
          }
          if (isGapControl) {
            suppressNextClickRef.current = true;
          }
        } else {
          // Finger / Mouse: never intercept active text inputs or gap-editor controls
          if (
            target?.closest(FORM_CONTROL_SELECTOR) ||
            target?.closest(GAP_EDITOR_SELECTOR)
          ) {
            return;
          }
          // For answer buttons & gap-fill display pills, wait for a 5px drag before taking over
          // so normal finger/mouse clicks cleanly open the keyboard or select answers.
          if (target?.closest(INTERACTIVE_CLICK_SELECTOR)) {
            pendingInteractiveRef.current = {
              pointerId: e.pointerId,
              startClientX: e.clientX,
              startClientY: e.clientY,
              pressure: undefined,
              isPen: false,
            };
            return;
          }
        }
      }

      if (!isPen) {
        dismissActiveTextInput();
      }

      e.preventDefault();
      if (!allowInteractiveControls) {
        e.stopPropagation();
      }
      beginStrokeAt(
        e.currentTarget,
        e.pointerId,
        e.clientX,
        e.clientY,
        isPen ? e.pressure : undefined
      );
    },
    [enabled, isPointerAllowed, allowInteractiveControls, beginStrokeAt, dismissActiveTextInput]
  );

  const handleDrawPointerMove = useCallback(
    (e: React.PointerEvent<Element>) => {
      if (!enabled) return;

      // Upgrade a pending interactive-button gesture into a real stroke once dragged >= 5px
      const pending = pendingInteractiveRef.current;
      if (pending && pending.pointerId === e.pointerId && activePointerIdRef.current === null) {
        const dx = e.clientX - pending.startClientX;
        const dy = e.clientY - pending.startClientY;
        if (dx * dx + dy * dy < DRAG_THRESHOLD_PX * DRAG_THRESHOLD_PX) {
          return;
        }
        pendingInteractiveRef.current = null;
        suppressNextClickRef.current = true;
        e.preventDefault();
        beginStrokeAt(
          e.currentTarget,
          e.pointerId,
          pending.startClientX,
          pending.startClientY,
          pending.pressure
        );
      }

      if (activePointerIdRef.current !== e.pointerId) return;

      const rect = contentRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;

      e.preventDefault();

      const nativeEv = e.nativeEvent;
      const coalesced =
        typeof nativeEv.getCoalescedEvents === "function"
          ? nativeEv.getCoalescedEvents()
          : [];
      const samples = coalesced.length > 0 ? coalesced : [nativeEv];

      if (tool === "eraser") {
        let prevPx = eraserLastPxRef.current;
        for (const sample of samples) {
          const nextPx = { x: sample.clientX - rect.left, y: sample.clientY - rect.top };
          if (prevPx) {
            eraseSegment(prevPx, nextPx, rect.width, rect.height);
          } else {
            eraseSegment(nextPx, nextPx, rect.width, rect.height);
          }
          prevPx = nextPx;
        }
        eraserLastPxRef.current = prevPx;
        if (prevPx) setEraserCursor(prevPx);
        return;
      }

      const current = activeStrokeRef.current;
      if (!current) return;

      const nextPoints = [...current.points];
      const nextDraftPx = activeDraftPxRef.current;
      let added = false;

      for (const sample of samples) {
        const pressure = sample.pointerType === "pen" ? sample.pressure : undefined;
        const pt = normalizePoint(sample.clientX, sample.clientY, rect, pressure, true);
        if (!pt) continue;
        const last = nextPoints[nextPoints.length - 1];
        if (!last || shouldAppendPoint(last, pt, rect.width, rect.height, 1.5)) {
          nextPoints.push(pt);
          nextDraftPx.push({
            x: sample.clientX - rect.left,
            y: sample.clientY - rect.top,
            ...(pt.p !== undefined ? { p: pt.p } : {}),
          });
          added = true;
        }
      }

      if (added) {
        const updated: PenStroke = { ...current, points: nextPoints };
        activeStrokeRef.current = updated;
        setActiveStroke(updated);
      }
    },
    [enabled, tool, beginStrokeAt, eraseSegment]
  );

  const finishPointerGesture = useCallback(
    (e: React.PointerEvent<Element>) => {
      if (pendingInteractiveRef.current?.pointerId === e.pointerId) {
        pendingInteractiveRef.current = null;
        return;
      }

      if (activePointerIdRef.current !== e.pointerId) return;
      activePointerIdRef.current = null;

      if (suppressNextClickRef.current) {
        // Reset flag after the immediate post-pointerup click window in case pointer lifted outside the button
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 0);
      }

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }

      if (tool === "eraser") {
        if (eraserDidMutateRef.current && eraserPreSnapshotRef.current) {
          const snapshot = eraserPreSnapshotRef.current;
          const nextStack = pushUndoSnapshot(undoStackRef.current, snapshot);
          undoStackRef.current = nextStack;
          setUndoStack(nextStack);
          notifySurfaceMutation?.(resolvedSurfaceId, true);
        }
        eraserLastPxRef.current = null;
        eraserDidMutateRef.current = false;
        eraserPreSnapshotRef.current = null;
        setEraserCursor(null);
        return;
      }

      const finished = activeStrokeRef.current;
      const draftPx = activeDraftPxRef.current;
      activeStrokeRef.current = null;
      activeDraftPxRef.current = [];
      setActiveStroke(null);

      if (finished && finished.points.length > 0) {
        let committed: PenStroke = finished;
        const contentEl = contentRef.current;

        if (contentEl && draftPx.length > 0) {
          const rootRect = contentEl.getBoundingClientRect();
          const charAnchor = findCharacterAnchorForStroke(
            contentEl,
            allowInteractiveControls ? null : overlayRef.current,
            draftPx,
            rootRect
          );

          if (charAnchor) {
            const key = buildCharAnchorKey(charAnchor.anchorId, charAnchor.charOffset);
            const nextCharAnchors = {
              ...charAnchorsRef.current,
              ...(charAnchor.extraCharAnchors ?? {}),
              [key]: charAnchor.center,
            };
            const nextFontSizes =
              charAnchor.anchorFontSize !== undefined
                ? {
                    ...anchorFontSizesRef.current,
                    [charAnchor.anchorId]: charAnchor.anchorFontSize,
                  }
                : anchorFontSizesRef.current;
            charAnchorsRef.current = nextCharAnchors;
            anchorFontSizesRef.current = nextFontSizes;
            setLayout((prev) => ({
              ...prev,
              charAnchors: nextCharAnchors,
              anchorFontSizes: nextFontSizes,
            }));

            committed = {
              ...finished,
              anchorId: charAnchor.anchorId,
              anchorCharOffset: charAnchor.charOffset,
              ...(charAnchor.anchorFontSize !== undefined
                ? { anchorFontSize: charAnchor.anchorFontSize }
                : {}),
              ...(charAnchor.segments ? { segments: charAnchor.segments } : {}),
              anchorW: round1(charAnchor.anchorRect.width),
              anchorH: round1(charAnchor.anchorRect.height),
              points: draftPx.map((pt) => ({
                x: round1(pt.x - charAnchor.center.x),
                y: round1(pt.y - charAnchor.center.y),
                ...(pt.p !== undefined ? { p: pt.p } : {}),
              })),
            };
          } else {
            const firstPt = draftPx[0];
            const blockAnchor = findAnchorAtPoint(
              contentEl,
              rootRect.left + firstPt.x,
              rootRect.top + firstPt.y
            );
            if (blockAnchor) {
              const blockPoints = draftPx
                .map((pt) =>
                  normalizePoint(
                    rootRect.left + pt.x,
                    rootRect.top + pt.y,
                    blockAnchor.rect,
                    pt.p,
                    false
                  )
                )
                .filter((pt): pt is NonNullable<typeof pt> => pt !== null);

              if (blockPoints.length > 0) {
                const blockFontSize = readAnchorFontSize(blockAnchor.el);
                if (!anchorBoxesRef.current[blockAnchor.id]) {
                  const measured = measureSurfaceLayout(contentEl, strokesRef.current);
                  anchorBoxesRef.current = measured.anchors;
                  charAnchorsRef.current = measured.charAnchors;
                  anchorFontSizesRef.current = measured.anchorFontSizes;
                  setLayout(measured);
                }
                committed = {
                  ...finished,
                  anchorId: blockAnchor.id,
                  ...(blockFontSize !== undefined ? { anchorFontSize: blockFontSize } : {}),
                  anchorW: round1(blockAnchor.rect.width),
                  anchorH: round1(blockAnchor.rect.height),
                  points: blockPoints,
                };
              }
            }
          }
        }

        const nextStack = pushUndoSnapshot(undoStackRef.current, strokesRef.current);
        const nextStrokes = [...strokesRef.current, committed];
        undoStackRef.current = nextStack;
        strokesRef.current = nextStrokes;
        setUndoStack(nextStack);
        setStrokes(nextStrokes);
        notifySurfaceMutation?.(resolvedSurfaceId, true);
      }
    },
    [tool, allowInteractiveControls, notifySurfaceMutation, resolvedSurfaceId]
  );

  // Suppress synthetic click immediately after dragging across an answer button to underline it
  const handleClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressNextClickRef.current) return;
    suppressNextClickRef.current = false;
    e.preventDefault();
    e.stopPropagation();
  }, []);

  // Prevent HTML5 drag on bank buttons while dragging to draw in Pen Mode
  const handleDragStartCapture = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (enabled && allowInteractiveControls) {
        e.preventDefault();
      }
    },
    [enabled, allowInteractiveControls]
  );

  // Passive stylus detector when Pen Mode is OFF
  const handlePassivePointerDownCapture = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (
        enabled ||
        !detectStylusPrompt ||
        !onEnableChange ||
        e.pointerType !== "pen" ||
        dismissedStylusPromptSessions.has(testId)
      ) {
        return;
      }
      dismissedStylusPromptSessions.add(testId);
      setShowStylusToast(true);
    },
    [enabled, detectStylusPrompt, onEnableChange, testId]
  );

  // Split saved + active strokes into highlighter layer & pen layer for accurate multiply blending
  const highlighterPaths = useMemo(() => {
    if (size.width <= 0 || size.height <= 0) return [];
    const surfaceSize = { width: size.width, height: size.height };
    const list =
      activeStroke && activeStroke.tool === "highlighter"
        ? [...strokes, activeStroke]
        : strokes;
    return list
      .filter((s) => s.tool === "highlighter")
      .map((s) => {
        const runs = buildStrokeRenderRuns(
          s,
          surfaceSize,
          anchorBoxes,
          charAnchors,
          anchorFontSizes
        );
        const d = runs
          .map((run) =>
            buildHighlighterPath(
              run.points,
              run.box.width,
              run.box.height,
              run.box.left,
              run.box.top
            )
          )
          .filter(Boolean)
          .join(" ");
        return {
          id: s.id,
          d,
          size: runs[0]?.size ?? s.size,
          colorClass: resolveStrokeColorClass("highlighter", s.color),
        };
      });
  }, [strokes, activeStroke, size.width, size.height, anchorBoxes, charAnchors, anchorFontSizes]);

  const penPaths = useMemo(() => {
    if (size.width <= 0 || size.height <= 0) return [];
    const surfaceSize = { width: size.width, height: size.height };
    const list =
      activeStroke && activeStroke.tool === "pen"
        ? [...strokes, activeStroke]
        : strokes;
    return list
      .filter((s) => s.tool === "pen")
      .map((s) => {
        const runs = buildStrokeRenderRuns(
          s,
          surfaceSize,
          anchorBoxes,
          charAnchors,
          anchorFontSizes
        );
        const d = runs
          .map((run) =>
            buildPenRibbonPath(
              run.points,
              run.box.width,
              run.box.height,
              run.size,
              run.box.left,
              run.box.top
            )
          )
          .filter(Boolean)
          .join(" ");
        return {
          id: s.id,
          d,
          colorClass: resolveStrokeColorClass("pen", s.color),
        };
      });
  }, [strokes, activeStroke, size.width, size.height, anchorBoxes, charAnchors, anchorFontSizes]);

  const hasAnyStrokes = strokes.length > 0 || activeStroke !== null;
  const cursorClass =
    tool === "eraser" ? "cursor-cell" : "cursor-crosshair";

  return (
    <div
      className="relative"
      onPointerDownCapture={handlePassivePointerDownCapture}
    >
      {/* Gentle one-time smart toast when Apple Pencil / Stylus touches surface while Pen Mode is OFF */}
      {!enabled && showStylusToast && onEnableChange && (
        <div
          role="status"
          aria-live="polite"
          data-no-flashcard-popup="true"
          data-annotation-ui="true"
          className="sticky top-0 z-30 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/95 px-3 py-2 text-xs text-emerald-950 shadow-md backdrop-blur-xs dark:border-emerald-800 dark:bg-emerald-950/95 dark:text-emerald-100"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <PenTool className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            {isEn
              ? "Stylus detected — Enable Pen Mode to underline directly?"
              : "Phát hiện bút cảm ứng — Bật Chế độ bút để gạch chân trực tiếp?"}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setShowStylusToast(false);
                onEnableChange(true);
              }}
              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-emerald-700 cursor-pointer"
            >
              {isEn ? "Enable" : "Bật ngay"}
            </button>
            <button
              type="button"
              onClick={() => setShowStylusToast(false)}
              aria-label={isEn ? "Dismiss stylus suggestion" : "Đóng gợi ý chế độ bút"}
              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/60 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Standalone floating drawing toolbar (rendered only when no shared controller is provided) */}
      {enabled && !controller && (
        <div
          data-no-flashcard-popup="true"
          data-annotation-ui="true"
          className="pointer-events-none sticky top-0 z-30 mb-3 flex justify-end"
        >
          <PenModeToolbar
            tool={localTool}
            onToolChange={setLocalTool}
            penColor={localPenColor}
            onPenColorChange={setLocalPenColor}
            highlighterColor={localHighlighterColor}
            onHighlighterColorChange={setLocalHighlighterColor}
            palmRejection={localPalmRejection}
            onTogglePalmRejection={() => setLocalPalmRejection((v) => !v)}
            canUndo={undoStack.length > 0}
            onUndo={handleUndo}
            canClear={strokes.length > 0}
            onClear={handleClear}
            isEn={isEn}
          />
        </div>
      )}

      {/* Content + absolute SVG drawing layers (scrolls 1:1 with passage / questions text) */}
      <div
        ref={contentRef}
        data-pen-surface={resolvedSurfaceId}
        style={
          enabled && allowInteractiveControls
            ? { touchAction: palmRejection ? "pan-y" : "none" }
            : undefined
        }
        onPointerDown={enabled && allowInteractiveControls ? handleDrawPointerDown : undefined}
        onPointerMove={enabled && allowInteractiveControls ? handleDrawPointerMove : undefined}
        onPointerUp={enabled && allowInteractiveControls ? finishPointerGesture : undefined}
        onPointerCancel={enabled && allowInteractiveControls ? finishPointerGesture : undefined}
        onClickCapture={allowInteractiveControls ? handleClickCapture : undefined}
        onDragStartCapture={allowInteractiveControls ? handleDragStartCapture : undefined}
        className={
          enabled
            ? `relative pen-mode-surface ${allowInteractiveControls ? cursorClass : ""}`
            : "relative"
        }
      >
        {children}

        {/* Layer 1: Highlighter strokes (mix-blend-multiply in light mode, ~0.35 opacity in dark mode) */}
        {(enabled || highlighterPaths.length > 0) && hasMeasuredSize && (
          <svg
            aria-hidden="true"
            data-pen-layer="true"
            viewBox={`0 0 ${size.width} ${size.height}`}
            width={size.width}
            height={size.height}
            className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible mix-blend-multiply opacity-60 dark:mix-blend-normal dark:opacity-35"
          >
            {highlighterPaths.map((stroke) => (
              <path
                key={stroke.id}
                d={stroke.d}
                fill="none"
                strokeWidth={stroke.size}
                strokeLinecap="round"
                strokeLinejoin="round"
                className={stroke.colorClass}
              />
            ))}
          </svg>
        )}

        {/* Layer 2: Pen strokes + interactive Pointer Events surface (for passage-only mode) */}
        {(enabled || hasAnyStrokes) && hasMeasuredSize && (
          <svg
            ref={overlayRef}
            aria-hidden={!enabled || allowInteractiveControls}
            data-pen-layer="true"
            data-pen-overlay="true"
            data-no-flashcard-popup="true"
            viewBox={`0 0 ${size.width} ${size.height}`}
            width={size.width}
            height={size.height}
            style={
              enabled && !allowInteractiveControls
                ? { touchAction: palmRejection ? "pan-y" : "none" }
                : undefined
            }
            onPointerDown={enabled && !allowInteractiveControls ? handleDrawPointerDown : undefined}
            onPointerMove={enabled && !allowInteractiveControls ? handleDrawPointerMove : undefined}
            onPointerUp={enabled && !allowInteractiveControls ? finishPointerGesture : undefined}
            onPointerCancel={enabled && !allowInteractiveControls ? finishPointerGesture : undefined}
            className={`absolute inset-0 z-20 h-full w-full overflow-visible ${
              enabled && !allowInteractiveControls
                ? `pointer-events-auto ${cursorClass}`
                : "pointer-events-none"
            }`}
          >
            {penPaths.map((stroke) => (
              <path
                key={stroke.id}
                d={stroke.d}
                className={stroke.colorClass}
              />
            ))}

            {enabled && tool === "eraser" && eraserCursor && (
              <circle
                cx={eraserCursor.x}
                cy={eraserCursor.y}
                r={12}
                fill="rgba(239, 68, 68, 0.12)"
                stroke="rgba(239, 68, 68, 0.75)"
                strokeWidth={1.5}
              />
            )}
          </svg>
        )}
      </div>
    </div>
  );
}
