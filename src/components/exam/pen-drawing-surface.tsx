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
import {
  buildHighlighterPath,
  buildPenRibbonPath,
  buildPenStorageKey,
  createPenStrokeId,
  DEFAULT_HIGHLIGHTER_SIZE,
  DEFAULT_PEN_SIZE,
  HIGHLIGHTER_COLORS,
  loadPenStrokes,
  MAX_PEN_UNDO_HISTORY,
  normalizePoint,
  PEN_COLORS,
  resolveStrokeColorClass,
  savePenStrokes,
  shouldAppendPoint,
  strokeIntersectsEraser,
  type HighlighterColorId,
  type PenColorId,
  type PenStroke,
  type PenTool as PenToolType,
} from "@/lib/pen-strokes";

export interface PenDrawingSurfaceProps {
  /** Whether Pen / Apple Pencil Mode is currently active */
  enabled: boolean;
  /** Optional callback to toggle Pen Mode (used by the smart stylus detection toast) */
  onEnableChange?: (next: boolean) => void;
  /** Stable identifier of the current exam (e.g. test.id or test.slug) */
  testId: string;
  /** Active passage or section index (strokes are persisted per testId + passageIndex) */
  passageIndex: number | string;
  /** Locale flag for bilingual VI / EN UI */
  isEn: boolean;
  /** Persist strokes to localStorage (disable for ephemeral admin preview) */
  persist?: boolean;
  /** Show a gentle one-time toast when a stylus touches the passage while Pen Mode is off */
  detectStylusPrompt?: boolean;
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

export function PenDrawingSurface({
  enabled,
  onEnableChange,
  testId,
  passageIndex,
  isEn,
  persist = true,
  detectStylusPrompt = true,
  children,
}: PenDrawingSurfaceProps) {
  const storageKey = buildPenStorageKey(testId, passageIndex);

  const contentRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<SVGSVGElement | null>(null);

  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const [strokes, setStrokes] = useState<PenStroke[]>([]);
  const [undoStack, setUndoStack] = useState<PenStroke[][]>([]);
  const [activeStroke, setActiveStroke] = useState<PenStroke | null>(null);
  const [eraserCursor, setEraserCursor] = useState<{ x: number; y: number } | null>(null);

  const [tool, setTool] = useState<PenToolType>(() => sharedPenPrefs.tool);
  const [penColor, setPenColor] = useState<PenColorId>(() => sharedPenPrefs.penColor);
  const [highlighterColor, setHighlighterColor] = useState<HighlighterColorId>(
    () => sharedPenPrefs.highlighterColor
  );
  const [palmRejection, setPalmRejection] = useState<boolean>(
    () => sharedPenPrefs.palmRejection
  );
  const [showStylusToast, setShowStylusToast] = useState(false);

  const loadedKeyRef = useRef<string | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const activeStrokeRef = useRef<PenStroke | null>(null);
  const strokesRef = useRef<PenStroke[]>(strokes);
  const eraserLastPxRef = useRef<{ x: number; y: number } | null>(null);
  const eraserDidMutateRef = useRef(false);
  const eraserPreSnapshotRef = useRef<PenStroke[] | null>(null);

  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  useEffect(() => {
    sharedPenPrefs.tool = tool;
    sharedPenPrefs.penColor = penColor;
    sharedPenPrefs.highlighterColor = highlighterColor;
    sharedPenPrefs.palmRejection = palmRejection;
  }, [tool, penColor, highlighterColor, palmRejection]);

  // Clear any lingering browser text selection & dismiss stylus toast when Pen Mode turns ON
  useEffect(() => {
    if (!enabled) return;
    if (typeof window !== "undefined") {
      window.getSelection()?.removeAllRanges();
    }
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
      setStrokes(loaded);
      setUndoStack([]);
      setActiveStroke(null);
      activeStrokeRef.current = null;
      loadedKeyRef.current = storageKey;
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [storageKey, persist]);

  // Sync strokes back to localStorage after initial load completes
  useEffect(() => {
    if (!persist || loadedKeyRef.current !== storageKey) return;
    savePenStrokes(storageKey, strokes);
  }, [persist, storageKey, strokes]);

  // Measure real passage content height & width so normalized coordinates stay aligned on resize / font change
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      const nextW = Math.round(rect.width);
      const nextH = Math.round(rect.height);
      setSize((prev) =>
        prev.width === nextW && prev.height === nextH
          ? prev
          : { width: nextW, height: nextH }
      );
    };

    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }

    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const hasMeasuredSize = size.width > 0 && size.height > 0;

  // iPadOS Safari critical handler: prevent default on touchstart/touchmove ONLY for Apple Pencil
  // (touchType === 'stylus') or when Palm Rejection is explicitly toggled off, so fingers still scroll smoothly.
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay || !enabled || !hasMeasuredSize) return;

    const handleTouch = (event: TouchEvent) => {
      const touches = event.touches;
      let isStylus = false;
      for (let i = 0; i < touches.length; i++) {
        const touch = touches[i] as Touch & { touchType?: string };
        if (touch?.touchType === "stylus") {
          isStylus = true;
          break;
        }
      }
      if (isStylus || (!palmRejection && touches.length === 1)) {
        event.preventDefault();
      }
    };

    overlay.addEventListener("touchstart", handleTouch, { passive: false });
    overlay.addEventListener("touchmove", handleTouch, { passive: false });
    return () => {
      overlay.removeEventListener("touchstart", handleTouch);
      overlay.removeEventListener("touchmove", handleTouch);
    };
  }, [enabled, palmRejection, hasMeasuredSize]);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setStrokes(previous);
      return prev.slice(0, -1);
    });
  }, []);

  const handleClear = useCallback(() => {
    if (strokesRef.current.length === 0) return;
    setUndoStack((prev) => pushUndoSnapshot(prev, strokesRef.current));
    setStrokes([]);
  }, []);

  // Keyboard Ctrl/Cmd+Z undo for pen strokes when Pen Mode is active
  useEffect(() => {
    if (!enabled || undoStack.length === 0) return;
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
  }, [enabled, undoStack.length, handleUndo]);

  const isPointerAllowed = useCallback(
    (e: React.PointerEvent<SVGSVGElement>): boolean => {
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
      const remaining = current.filter(
        (stroke) => !strokeIntersectsEraser(stroke, startPx, endPx, width, height, 12)
      );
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

  const handleOverlayPointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!enabled || !isPointerAllowed(e)) return;
      if (activePointerIdRef.current !== null) return;

      const overlay = overlayRef.current;
      if (!overlay) return;
      const rect = overlay.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      e.preventDefault();
      e.stopPropagation();

      activePointerIdRef.current = e.pointerId;
      try {
        overlay.setPointerCapture(e.pointerId);
      } catch {
        // Ignore pointer capture errors on synthetic events
      }

      if (tool === "eraser") {
        const px = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        eraserLastPxRef.current = px;
        eraserDidMutateRef.current = false;
        eraserPreSnapshotRef.current = null;
        setEraserCursor(px);
        eraseSegment(px, px, rect.width, rect.height);
        return;
      }

      const pressure = e.pointerType === "pen" ? e.pressure : undefined;
      const point = normalizePoint(e.clientX, e.clientY, rect, pressure);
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
    [enabled, isPointerAllowed, tool, highlighterColor, penColor, eraseSegment]
  );

  const handleOverlayPointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!enabled || activePointerIdRef.current !== e.pointerId) return;

      const overlay = overlayRef.current;
      if (!overlay) return;
      const rect = overlay.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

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
      let added = false;

      for (const sample of samples) {
        const pressure = sample.pointerType === "pen" ? sample.pressure : undefined;
        const pt = normalizePoint(sample.clientX, sample.clientY, rect, pressure);
        if (!pt) continue;
        const last = nextPoints[nextPoints.length - 1];
        if (!last || shouldAppendPoint(last, pt, rect.width, rect.height, 1.5)) {
          nextPoints.push(pt);
          added = true;
        }
      }

      if (added) {
        const updated: PenStroke = { ...current, points: nextPoints };
        activeStrokeRef.current = updated;
        setActiveStroke(updated);
      }
    },
    [enabled, tool, eraseSegment]
  );

  const finishPointerGesture = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;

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
        setUndoStack((prev) => pushUndoSnapshot(prev, snapshot));
      }
      eraserLastPxRef.current = null;
      eraserDidMutateRef.current = false;
      eraserPreSnapshotRef.current = null;
      setEraserCursor(null);
      return;
    }

    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    setActiveStroke(null);

    if (finished && finished.points.length > 0) {
      setUndoStack((prev) => pushUndoSnapshot(prev, strokesRef.current));
      setStrokes((prev) => [...prev, finished]);
    }
  }, [tool]);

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
    const list =
      activeStroke && activeStroke.tool === "highlighter"
        ? [...strokes, activeStroke]
        : strokes;
    return list
      .filter((s) => s.tool === "highlighter")
      .map((s) => ({
        id: s.id,
        d: buildHighlighterPath(s.points, size.width, size.height),
        size: s.size,
        colorClass: resolveStrokeColorClass("highlighter", s.color),
      }));
  }, [strokes, activeStroke, size.width, size.height]);

  const penPaths = useMemo(() => {
    if (size.width <= 0 || size.height <= 0) return [];
    const list =
      activeStroke && activeStroke.tool === "pen"
        ? [...strokes, activeStroke]
        : strokes;
    return list
      .filter((s) => s.tool === "pen")
      .map((s) => ({
        id: s.id,
        d: buildPenRibbonPath(s.points, size.width, size.height, s.size),
        colorClass: resolveStrokeColorClass("pen", s.color),
      }));
  }, [strokes, activeStroke, size.width, size.height]);

  const hasAnyStrokes =
    strokes.length > 0 || activeStroke !== null;

  return (
    <div
      className="relative"
      onPointerDownCapture={handlePassivePointerDownCapture}
    >
      {/* Gentle one-time smart toast when Apple Pencil / Stylus touches passage while Pen Mode is OFF */}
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

      {/* Compact floating drawing toolbar (pinned inside passage corner while Pen Mode is ON) */}
      {enabled && (
        <div
          data-no-flashcard-popup="true"
          data-annotation-ui="true"
          className="pointer-events-none sticky top-0 z-30 mb-3 flex justify-end"
        >
          <div
            role="toolbar"
            aria-label={isEn ? "Pen drawing tools" : "Thanh công cụ chế độ bút"}
            className="pointer-events-auto inline-flex flex-wrap items-center gap-1 rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95"
          >
            {/* Pen tool */}
            <button
              type="button"
              aria-pressed={tool === "pen"}
              onClick={() => setTool("pen")}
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
              onClick={() => setTool("highlighter")}
              title={isEn ? "Highlighter" : "Bút Highlight"}
              className={`inline-flex h-8 items-center gap-1 rounded-xl px-2 text-xs font-semibold transition cursor-pointer ${
                tool === "highlighter"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <Highlighter className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {isEn ? "Highlight" : "Highlight"}
              </span>
            </button>

            {/* Eraser tool */}
            <button
              type="button"
              aria-pressed={tool === "eraser"}
              onClick={() => setTool("eraser")}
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
                            onClick={() => setPenColor(clr.id)}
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
                            onClick={() => setHighlighterColor(clr.id)}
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
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              title={isEn ? "Undo stroke (Ctrl/Cmd+Z)" : "Hoàn tác nét vẽ (Ctrl/Cmd+Z)"}
              aria-label={isEn ? "Undo stroke" : "Hoàn tác nét vẽ"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>

            {/* Clear current passage strokes */}
            <button
              type="button"
              disabled={strokes.length === 0}
              onClick={handleClear}
              title={
                isEn
                  ? "Clear all strokes on this passage"
                  : "Xóa hết nét của bài đọc này"
              }
              aria-label={
                isEn
                  ? "Clear all strokes on this passage"
                  : "Xóa hết nét của bài đọc này"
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
              onClick={() => setPalmRejection((v) => !v)}
              title={
                isEn
                  ? "Palm rejection: ignore finger touches so you can scroll with your hand while drawing with Apple Pencil (mouse still draws on desktop)"
                  : "Chỉ nhận bút (Chống tỳ tay): bỏ qua ngón tay để cuộn trang tự nhiên, chỉ vẽ bằng Apple Pencil (chuột máy tính vẫn vẽ bình thường)"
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
          </div>
        </div>
      )}

      {/* Passage content + absolute SVG drawing layers (scrolls 1:1 with passage text) */}
      <div
        ref={contentRef}
        className={enabled ? "relative pen-mode-surface" : "relative"}
      >
        {children}

        {/* Layer 1: Highlighter strokes (mix-blend-multiply in light mode, ~0.35 opacity in dark mode) */}
        {(enabled || highlighterPaths.length > 0) && size.width > 0 && size.height > 0 && (
          <svg
            aria-hidden="true"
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

        {/* Layer 2: Pen strokes + interactive Pointer Events surface */}
        {(enabled || hasAnyStrokes) && size.width > 0 && size.height > 0 && (
          <svg
            ref={overlayRef}
            aria-hidden={!enabled}
            data-pen-overlay="true"
            data-no-flashcard-popup="true"
            viewBox={`0 0 ${size.width} ${size.height}`}
            width={size.width}
            height={size.height}
            style={
              enabled
                ? { touchAction: palmRejection ? "pan-y" : "none" }
                : undefined
            }
            onPointerDown={enabled ? handleOverlayPointerDown : undefined}
            onPointerMove={enabled ? handleOverlayPointerMove : undefined}
            onPointerUp={enabled ? finishPointerGesture : undefined}
            onPointerCancel={enabled ? finishPointerGesture : undefined}
            className={`absolute inset-0 z-20 h-full w-full overflow-visible ${
              enabled
                ? tool === "eraser"
                  ? "pointer-events-auto cursor-cell"
                  : "pointer-events-auto cursor-crosshair"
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
