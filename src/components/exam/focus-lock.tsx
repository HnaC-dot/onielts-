"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Lock, LockOpen, X } from "lucide-react";

export const HOLD_TO_UNLOCK_MS = 1500;

export interface UseFocusLockOptions {
  /** Whether Focus Lock is currently active */
  isLocked: boolean;
  /** Locale flag for bilingual VI / EN messages */
  isEn?: boolean;
  /** Optional callback triggered before page reload/close while locked */
  onBeforeUnloadFlush?: () => void;
}

export interface UseFocusLockResult {
  /** Total times learner left the tab/browser while Focus Lock was active */
  distractionCount: number;
  /** Reset distraction counter (e.g. when starting a fresh attempt) */
  resetDistractionCount: () => void;
  /** Current reminder toast message after returning to the tab, or null */
  distractionToast: string | null;
  /** Dismiss the reminder toast */
  dismissDistractionToast: () => void;
  /** True if Focus Lock was used at least once during this session */
  usedFocusLock: boolean;
}

export function formatDistractionToastMessage(count: number, isEn: boolean): string {
  if (isEn) {
    return `You just left the exam room (${count} ${count === 1 ? "time" : "times"}) — Stay focused to finish your test!`;
  }
  return `Bạn vừa rời phòng thi (${count} lần) — Hãy giữ tập trung hoàn thành bài nhé!`;
}

/**
 * Shared Focus Lock side-effects hook for IELTS exam rooms:
 * 1. Attaches `beforeunload` browser guard while locked.
 * 2. Blocks accidental in-app navigation link (`<a href>`) clicks while locked.
 * 3. Tracks `document.visibilitychange` departures while locked and surfaces a gentle reminder toast on return.
 */
export function useFocusLock({
  isLocked,
  isEn = false,
  onBeforeUnloadFlush,
}: UseFocusLockOptions): UseFocusLockResult {
  const [distractionCount, setDistractionCount] = useState(0);
  const [usedFocusLock, setUsedFocusLock] = useState(false);
  const [distractionToast, setDistractionToast] = useState<string | null>(null);

  const countRef = useRef(0);
  const wasHiddenWhileLockedRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const flushRef = useRef(onBeforeUnloadFlush);

  useEffect(() => {
    flushRef.current = onBeforeUnloadFlush;
  }, [onBeforeUnloadFlush]);

  useEffect(() => {
    if (!isLocked) return;
    const rafId = window.requestAnimationFrame(() => {
      setUsedFocusLock(true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isLocked]);

  const dismissDistractionToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setDistractionToast(null);
  }, []);

  const resetDistractionCount = useCallback(() => {
    countRef.current = 0;
    wasHiddenWhileLockedRef.current = false;
    setDistractionCount(0);
    setUsedFocusLock(false);
    dismissDistractionToast();
  }, [dismissDistractionToast]);

  // 1. Browser beforeunload warning while locked
  useEffect(() => {
    if (!isLocked || typeof window === "undefined") return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      flushRef.current?.();
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isLocked]);

  // 2. Capture-phase blocker preventing any navigation links while locked
  useEffect(() => {
    if (!isLocked || typeof document === "undefined") return;
    const handleClickCapture = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const anchor = target?.closest("a[href]");
      if (!anchor) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    document.addEventListener("click", handleClickCapture, true);
    return () => document.removeEventListener("click", handleClickCapture, true);
  }, [isLocked]);

  // 3. Track tab/app switches via document.visibilitychange while locked
  useEffect(() => {
    if (!isLocked || typeof document === "undefined") {
      wasHiddenWhileLockedRef.current = false;
      return;
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        wasHiddenWhileLockedRef.current = true;
        countRef.current += 1;
        setDistractionCount(countRef.current);
      } else if (
        document.visibilityState === "visible" &&
        wasHiddenWhileLockedRef.current
      ) {
        wasHiddenWhileLockedRef.current = false;
        const msg = formatDistractionToastMessage(countRef.current, isEn);
        setDistractionToast(msg);
        if (toastTimerRef.current !== null) {
          window.clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
          toastTimerRef.current = null;
          setDistractionToast(null);
        }, 6500);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isLocked, isEn]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  return {
    distractionCount,
    resetDistractionCount,
    distractionToast,
    dismissDistractionToast,
    usedFocusLock,
  };
}

export interface FocusLockButtonProps {
  isLocked: boolean;
  onLock: () => void;
  onUnlock: () => void;
  isEn?: boolean;
  /** Optional external trigger signal (e.g. clicking locked Focus button) to flash the hold hint */
  hintSignal?: number;
}

const RING_SIZE = 36;
const RING_STROKE = 2.5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function FocusLockButton({
  isLocked,
  onLock,
  onUnlock,
  isEn = false,
  hintSignal = 0,
}: FocusLockButtonProps) {
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [showHoldHint, setShowHoldHint] = useState(false);

  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const unlockedDuringHoldRef = useRef(false);
  const hintTimerRef = useRef<number | null>(null);

  const triggerHint = useCallback(() => {
    setShowHoldHint(true);
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
    }
    hintTimerRef.current = window.setTimeout(() => {
      hintTimerRef.current = null;
      setShowHoldHint(false);
    }, 2600);
  }, []);

  useEffect(() => {
    if (hintSignal > 0 && isLocked) {
      const id = window.requestAnimationFrame(triggerHint);
      return () => window.cancelAnimationFrame(id);
    }
  }, [hintSignal, isLocked, triggerHint]);

  const stopHold = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    startTimeRef.current = null;
    activePointerIdRef.current = null;
    setIsHolding(false);
    setHoldProgress(0);
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
    };
  }, []);

  const startHold = useCallback(
    (pointerId: number | null) => {
      stopHold();
      unlockedDuringHoldRef.current = false;
      activePointerIdRef.current = pointerId;
      startTimeRef.current = performance.now();
      setIsHolding(true);
      setShowHoldHint(false);

      const tick = (now: number) => {
        if (startTimeRef.current === null) return;
        const elapsed = now - startTimeRef.current;
        const progress = Math.min(1, elapsed / HOLD_TO_UNLOCK_MS);
        setHoldProgress(progress);

        if (progress >= 1) {
          unlockedDuringHoldRef.current = true;
          stopHold();
          onUnlock();
          return;
        }
        rafRef.current = window.requestAnimationFrame(tick);
      };

      rafRef.current = window.requestAnimationFrame(tick);
    },
    [onUnlock, stopHold]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;

    if (!isLocked) {
      // Single tap/click locks immediately
      e.preventDefault();
      onLock();
      return;
    }

    // Locked state: require continuous 1.5s hold to unlock
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    startHold(e.pointerId);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isLocked) return;
    if (
      activePointerIdRef.current !== null &&
      e.pointerId !== activePointerIdRef.current
    ) {
      return;
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
    const wasHolding = startTimeRef.current !== null;
    stopHold();
    if (wasHolding && !unlockedDuringHoldRef.current) {
      triggerHint();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (!isLocked) {
      onLock();
      return;
    }
    if (!e.repeat && startTimeRef.current === null) {
      startHold(null);
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (!isLocked) return;
    const wasHolding = startTimeRef.current !== null;
    stopHold();
    if (wasHolding && !unlockedDuringHoldRef.current) {
      triggerHint();
    }
  };

  const dashOffset = RING_CIRCUMFERENCE * (1 - holdProgress);

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        data-focus-lock-button="true"
        aria-pressed={isLocked}
        aria-label={
          isLocked
            ? isEn
              ? "Focus locked — hold for 1.5 seconds to unlock"
              : "Đang khóa tập trung — Nhấn giữ 1,5 giây để mở khóa"
            : isEn
            ? "Lock Focus Mode"
            : "Khóa tập trung"
        }
        title={
          isLocked
            ? isEn
              ? "Hold for 1.5s to unlock Focus Mode"
              : "Nhấn giữ 1,5 giây để mở khóa tập trung"
            : isEn
            ? "Lock Focus Mode (blocks accidental exit & tracks tab switches)"
            : "Khóa tập trung (chống thoát nhầm & theo dõi chuyển tab)"
        }
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onContextMenu={(e) => e.preventDefault()}
        className={`focus-lock-btn relative inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-600 ${
          isLocked
            ? "border-amber-500 bg-amber-50 text-amber-800 shadow-xs hover:bg-amber-100 dark:border-amber-500/80 dark:bg-amber-950/70 dark:text-amber-200 dark:hover:bg-amber-900/70"
            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        }`}
      >
        <span className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center">
          {/* Smooth circular hold-to-unlock progress ring */}
          {isLocked && (
            <svg
              aria-hidden="true"
              width={RING_SIZE}
              height={RING_SIZE}
              viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
              className="pointer-events-none absolute inset-0 m-auto -rotate-90"
            >
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                stroke="currentColor"
                strokeWidth={RING_STROKE}
                className="opacity-20"
              />
              {isHolding && (
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={RING_STROKE}
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={dashOffset}
                  className="text-amber-600 dark:text-amber-400"
                />
              )}
            </svg>
          )}
          {isLocked ? (
            <Lock className="h-4 w-4" aria-hidden="true" />
          ) : (
            <LockOpen className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
        <span className="hidden xl:inline whitespace-nowrap">
          {isLocked
            ? isHolding
              ? isEn
                ? "Unlocking..."
                : "Đang mở..."
              : isEn
              ? "Locked"
              : "Đang khóa"
            : isEn
            ? "Lock"
            : "Khóa"}
        </span>
      </button>

      {/* Short tap hint popover */}
      {isLocked && showHoldHint && (
        <div
          role="status"
          aria-live="polite"
          data-no-flashcard-popup="true"
          className="pointer-events-none absolute right-0 top-full z-[70] mt-2 w-max max-w-[240px] rounded-xl border border-amber-300 bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white shadow-xl dark:border-amber-700 dark:bg-slate-800"
        >
          {isEn
            ? "Hold for 1.5s to unlock"
            : "Nhấn giữ 1,5 giây để mở khóa"}
        </div>
      )}
    </div>
  );
}

export function FocusDistractionToast({
  message,
  onDismiss,
  isEn = false,
}: {
  message: string | null;
  onDismiss: () => void;
  isEn?: boolean;
}) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      data-no-flashcard-popup="true"
      className="fixed bottom-4 left-1/2 z-[80] flex w-[min(92vw,30rem)] -translate-x-1/2 items-center justify-between gap-2.5 rounded-2xl border border-amber-300 bg-amber-50/95 px-4 py-3 text-xs font-semibold text-amber-950 shadow-2xl backdrop-blur-md dark:border-amber-700 dark:bg-amber-950/95 dark:text-amber-100"
    >
      <span className="inline-flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>{message}</span>
      </span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={isEn ? "Dismiss reminder" : "Đóng nhắc nhở"}
        className="rounded-lg p-1 text-amber-700 transition hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/70 cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
