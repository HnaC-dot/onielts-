'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, MoveHorizontal, PenLine } from 'lucide-react';

const MIN_RATIO = 30;
const MAX_RATIO = 70;
const DEFAULT_RATIO = 46;
const STORAGE_KEY = 'on-ielts:writing-split-ratio';

function clampRatio(value: number): number {
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, value));
}

export interface ResizableSplitPaneProps {
  leftPane: React.ReactNode;
  rightPane: React.ReactNode;
  leftLabel?: string;
  rightLabel?: string;
  mobileTab?: 'left' | 'right';
  onMobileTabChange?: (tab: 'left' | 'right') => void;
  resetScrollKey?: string | number;
}

export function ResizableSplitPane({
  leftPane,
  rightPane,
  leftLabel = 'Đề bài & Bài mẫu',
  rightLabel = 'Bài làm & Chấm điểm',
  mobileTab: controlledMobileTab,
  onMobileTabChange,
  resetScrollKey,
}: ResizableSplitPaneProps) {
  const [ratio, setRatio] = useState<number>(DEFAULT_RATIO);
  const [isDragging, setIsDragging] = useState(false);
  const [internalMobileTab, setInternalMobileTab] = useState<'left' | 'right'>('left');
  const mobileTab = controlledMobileTab ?? internalMobileTab;
  const setMobileTab = (next: 'left' | 'right') => {
    setInternalMobileTab(next);
    onMobileTabChange?.(next);
  };
  const containerRef = useRef<HTMLDivElement | null>(null);
  const leftPaneRef = useRef<HTMLElement | null>(null);
  const rightPaneRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (resetScrollKey === undefined) return;
    if (leftPaneRef.current) leftPaneRef.current.scrollTop = 0;
    if (rightPaneRef.current) rightPaneRef.current.scrollTop = 0;
  }, [resetScrollKey]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rafId = window.requestAnimationFrame(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = Number.parseFloat(saved);
          if (Number.isFinite(parsed)) {
            setRatio(clampRatio(parsed));
          }
        }
      } catch {
        // Ignore storage restrictions
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const persistRatio = useCallback((next: number) => {
    const clamped = clampRatio(next);
    setRatio(clamped);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, String(clamped));
      } catch {
        // Ignore storage restrictions
      }
    }
  }, []);

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setRatio(clampRatio(pct));
    };

    const handlePointerUp = () => {
      setIsDragging(false);
      setRatio((curr) => {
        const clamped = clampRatio(curr);
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(STORAGE_KEY, String(clamped));
          } catch {
            // Ignore
          }
        }
        return clamped;
      });
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, [isDragging]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Mobile Tab Switcher (< lg) */}
      <div
        role="tablist"
        aria-label="Chuyển đổi khung đề bài và khung viết bài"
        className="print:hidden grid shrink-0 grid-cols-2 gap-1.5 border-b border-slate-200 bg-white px-3 py-1.5 lg:hidden dark:border-slate-800 dark:bg-slate-900"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'left'}
          onClick={() => setMobileTab('left')}
          className={`flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition cursor-pointer ${
            mobileTab === 'left'
              ? 'border border-amber-500/80 bg-amber-50 text-amber-950 dark:border-amber-500 dark:bg-amber-950/60 dark:text-amber-100'
              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          <BookOpen className="h-4 w-4" />
          {leftLabel}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'right'}
          onClick={() => setMobileTab('right')}
          className={`flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition cursor-pointer ${
            mobileTab === 'right'
              ? 'border border-amber-500/80 bg-amber-50 text-amber-950 dark:border-amber-500 dark:bg-amber-950/60 dark:text-amber-100'
              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          <PenLine className="h-4 w-4" />
          {rightLabel}
        </button>
      </div>

      {/* Resizable Split Workspace */}
      <div
        ref={containerRef}
        style={{ '--writing-split': `${ratio}%` } as React.CSSProperties}
        className="flex min-h-0 flex-1 flex-col lg:flex-row lg:items-stretch"
      >
        {/* Left Pane */}
        <section
          ref={leftPaneRef}
          aria-label={leftLabel}
          className={`${
            mobileTab === 'left' ? 'flex' : 'hidden lg:flex'
          } @container/pane min-h-0 min-w-0 flex-1 flex-col overflow-y-auto exam-focus-pane bg-white p-4 sm:p-6 lg:flex-none lg:basis-[var(--writing-split)] lg:border-r lg:border-slate-200 dark:bg-slate-900 dark:lg:border-slate-800`}
        >
          {leftPane}
        </section>

        {/* Desktop Draggable Handle (30% - 70%) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Kéo để thay đổi tỷ lệ độ rộng cột trái và phải"
          aria-valuemin={MIN_RATIO}
          aria-valuemax={MAX_RATIO}
          aria-valuenow={Math.round(ratio)}
          tabIndex={0}
          title="Kéo để thay đổi tỷ lệ (30%–70%) · Nhấn đúp để đặt lại"
          onPointerDown={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDoubleClick={() => persistRatio(DEFAULT_RATIO)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              persistRatio(ratio - 3);
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              persistRatio(ratio + 3);
            } else if (e.key === 'Home') {
              e.preventDefault();
              persistRatio(MIN_RATIO);
            } else if (e.key === 'End') {
              e.preventDefault();
              persistRatio(MAX_RATIO);
            } else if (e.key === 'Enter' || e.key === '0') {
              e.preventDefault();
              persistRatio(DEFAULT_RATIO);
            }
          }}
          className={`print:hidden group relative hidden w-3 shrink-0 cursor-col-resize select-none items-center justify-center bg-slate-100/70 transition focus:outline-none lg:flex dark:bg-slate-950 ${
            isDragging ? 'bg-amber-50 dark:bg-amber-950/30' : ''
          }`}
        >
          <div
            className={`h-full w-0.5 transition ${
              isDragging
                ? 'bg-amber-500'
                : 'bg-slate-200 group-hover:bg-amber-400 group-focus-visible:bg-amber-500 dark:bg-slate-800'
            }`}
          />
          <span
            className={`absolute flex h-8 w-4 items-center justify-center rounded-full border shadow-xs transition ${
              isDragging
                ? 'border-amber-500 bg-amber-600 text-white'
                : 'border-slate-200 bg-white text-slate-500 group-hover:border-amber-400 group-hover:text-amber-700 group-focus-visible:ring-2 group-focus-visible:ring-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <MoveHorizontal className="h-3 w-3" />
          </span>
        </div>

        {/* Right Pane */}
        <section
          ref={rightPaneRef}
          aria-label={rightLabel}
          className={`${
            mobileTab === 'right' ? 'flex' : 'hidden lg:flex'
          } @container/pane min-h-0 min-w-0 flex-1 flex-col overflow-y-auto exam-focus-pane bg-slate-50/70 p-4 sm:p-6 dark:bg-slate-950`}
        >
          {rightPane}
        </section>
      </div>
    </div>
  );
}
