'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpenCheck,
  Loader2,
  Lock,
  RotateCcw,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useDialogA11y } from '@/components/ui/accessible-dialog';
import { WritingTask2GuideView } from '@/components/writing/WritingTask2GuideView';
import type { WritingSample, WritingTask } from '@/lib/writing.types';
import type { WritingTask2Guide } from '@/lib/writing-task2-guide';

export interface QuestionPanelProps {
  task: WritingTask;
  testSlug?: string;
  isSubmitted: boolean;
  unlockedSamples: WritingSample[];
  cachedTask2Guide?: WritingTask2Guide | null;
  onTask2GuideLoaded?: (guide: WritingTask2Guide) => void;
  onPaywallTriggered?: () => void;
}

export function QuestionPanel({
  task,
  testSlug,
  isSubmitted,
  unlockedSamples,
  cachedTask2Guide = null,
  onTask2GuideLoaded,
  onPaywallTriggered,
}: QuestionPanelProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [imageError, setImageError] = useState(false);
  const [activeSampleIdx, setActiveSampleIdx] = useState(0);
  const [localTask2Guide, setLocalTask2Guide] = useState<WritingTask2Guide | null>(null);
  const [task2Cached, setTask2Cached] = useState(false);
  const [task2Loading, setTask2Loading] = useState(false);
  const [task2Error, setTask2Error] = useState('');
  const task2Guide = cachedTask2Guide ?? localTask2Guide;
  const lightboxRef = useRef<HTMLDivElement | null>(null);
  const lightboxCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const task2AbortRef = useRef<AbortController | null>(null);

  useDialogA11y({
    open: lightboxOpen,
    containerRef: lightboxRef,
    initialFocusRef: lightboxCloseBtnRef,
    onClose: () => setLightboxOpen(false),
  });

  useEffect(() => {
    return () => {
      task2AbortRef.current?.abort();
    };
  }, []);

  const handleLoadTask2Guide = async () => {
    if (!testSlug || task.partNumber !== 2 || task2Loading) return;
    task2AbortRef.current?.abort();
    const controller = new AbortController();
    task2AbortRef.current = controller;
    setTask2Loading(true);
    setTask2Error('');
    try {
      const res = await fetch('/api/writing/task2-guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ testSlug }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (controller.signal.aborted) return;
      if (res.status === 402 && onPaywallTriggered) {
        onPaywallTriggered();
        return;
      }
      if (!res.ok || !data.guide) {
        setTask2Error(
          typeof data.error === 'string'
            ? data.error
            : 'Không thể tạo hướng dẫn & bài mẫu Task 2 lúc này.'
        );
        return;
      }
      const loaded = data.guide as WritingTask2Guide;
      setLocalTask2Guide(loaded);
      onTask2GuideLoaded?.(loaded);
      setTask2Cached(Boolean(data.cached));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setTask2Error('Lỗi kết nối máy chủ. Vui lòng thử lại.');
    } finally {
      if (task2AbortRef.current === controller) {
        setTask2Loading(false);
      }
    }
  };

  // Zoom keyboard shortcuts while Lightbox is open (Escape & focus trap handled by useDialogA11y)
  useEffect(() => {
    if (!lightboxOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))));
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen]);

  const samples = isSubmitted ? unlockedSamples : [];
  const activeSample = samples[activeSampleIdx] ?? samples[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Task Header & Prompt */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-white dark:bg-emerald-600">
              Task {task.partNumber}
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {task.partNumber === 1 ? 'Báo cáo biểu đồ' : 'Bài luận học thuật'}
            </span>
          </div>
          <Badge variant="outline">
            Tối thiểu {task.minWords} từ · ~{task.recommendedMinutes} phút
          </Badge>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-3 dark:border-slate-800 dark:bg-slate-950/60">
          {task.promptParagraphs.map((paragraph, idx) => (
            <p
              key={idx}
              className={`text-[15px] leading-relaxed text-slate-900 dark:text-slate-100 ${
                idx === 0 ? 'font-semibold' : 'font-normal text-slate-800 dark:text-slate-200'
              }`}
            >
              {paragraph}
            </p>
          ))}
        </div>
      </div>

      {/* Task 1 Chart / Map Image with Lightbox */}
      {task.partNumber === 1 && task.imageUrl && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Biểu đồ / Hình minh họa
            </span>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setLightboxOpen(true);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline dark:text-emerald-400 cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" />
              Phóng to xem chi tiết
            </button>
          </div>

          {imageError ? (
            <div className="rounded-2xl border border-dashed border-amber-300 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
              <p className="font-semibold">Không thể tải ảnh biểu đồ từ máy chủ lưu trữ.</p>
              {(task.imageDescription || task.imageAlt) && (
                <p className="mt-1 text-slate-700 dark:text-slate-300">
                  {task.imageDescription || task.imageAlt}
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setLightboxOpen(true);
              }}
              className="group relative block w-full overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-xs transition hover:border-emerald-400 hover:shadow-md dark:border-slate-700 dark:bg-slate-200 cursor-zoom-in"
              aria-label="Mở ảnh biểu đồ ở chế độ phóng to"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={task.imageUrl}
                alt={task.imageAlt || `IELTS Writing Task 1 visual`}
                decoding="async"
                onError={() => setImageError(true)}
                className="mx-auto max-h-[380px] min-h-[180px] w-full object-contain transition duration-200 group-hover:scale-[1.01] dark:brightness-95"
              />
            </button>
          )}
        </div>
      )}

      {/* Samples Section (Unlocked after Submit) */}
      <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
        {!isSubmitted ? (
          <div className="flex items-start gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-4 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-200/80 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <p className="font-bold text-slate-800 dark:text-slate-200">
                Bài mẫu tham khảo
              </p>
              <p className="mt-0.5 leading-relaxed">
                Khu vực bài mẫu Band 7.5 – 8.5+ sẽ tự động mở khóa ngay sau khi bạn bấm{' '}
                <strong className="text-emerald-700 dark:text-emerald-400">Nộp bài</strong> để
                chấm điểm.
              </p>
            </div>
          </div>
        ) : samples.length > 0 && activeSample ? (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpenCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Bài mẫu tham khảo — Task {task.partNumber}
                </h2>
              </div>
              <Badge variant="default">{activeSample.wordCount} từ</Badge>
            </div>

            {/* Multiple Sample Tabs */}
            {samples.length > 1 && (
              <div
                role="tablist"
                aria-label="Chọn bài mẫu theo band điểm"
                className="flex flex-wrap gap-1.5"
              >
                {samples.map((sample, idx) => {
                  const selected = idx === activeSampleIdx;
                  return (
                    <button
                      key={sample.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveSampleIdx(idx)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                        selected
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      {sample.title || `Band ${sample.band.toFixed(1)}`}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Sample Essay Content */}
            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/30 p-4 sm:p-5 space-y-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
              <div className="flex items-center justify-between border-b border-emerald-200/60 pb-2.5 dark:border-emerald-900/50">
                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  {activeSample.title || `Band ${activeSample.band.toFixed(1)} Model Answer`}
                </span>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Band {activeSample.band.toFixed(1)} · {activeSample.wordCount} words
                </span>
              </div>

              <div className="space-y-3 text-sm leading-7 text-slate-800 dark:text-slate-200">
                {activeSample.paragraphs.map((para, pIdx) => (
                  <p key={pIdx}>{para}</p>
                ))}
              </div>

              {activeSample.keyVocabulary && activeSample.keyVocabulary.length > 0 && (
                <div className="border-t border-emerald-200/60 pt-3 dark:border-emerald-900/50">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                    Từ vựng &amp; Cụm từ ăn điểm
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {activeSample.keyVocabulary.map((vocab) => (
                      <span
                        key={vocab}
                        className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                      >
                        {vocab}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : null}

        {/* Structured Band 8.0–8.5 Task 2 Breakdown & Model Essay (DB-cached by testSlug) */}
        {isSubmitted && task.partNumber === 2 && testSlug && (
          <div className="mt-5 space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Chiến lược viết &amp; Bài mẫu Band 8.0–8.5 (Task 2)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Phân tích dạng đề, Mở bài Thesis, 2 Thân bài khác phương pháp và Kết bài 2 bước.
                </p>
              </div>
              {!task2Guide && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleLoadTask2Guide()}
                  disabled={task2Loading}
                >
                  {task2Loading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {task2Loading ? 'Đang phân tích...' : 'Xem phân tích & bài mẫu với Onie'}
                </Button>
              )}
            </div>

            {task2Error && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                {task2Error}
              </p>
            )}

            {task2Guide && (
              <WritingTask2GuideView
                guide={task2Guide}
                cached={task2Cached}
                cacheSlug={testSlug}
                compact
              />
            )}
          </div>
        )}
      </div>

      {/* Lightbox Modal for Chart Zoom */}
      {lightboxOpen && task.imageUrl && (
        <div
          ref={lightboxRef}
          role="dialog"
          aria-modal="true"
          aria-label="Phóng to biểu đồ Task 1"
          className="fixed inset-0 z-[70] flex flex-col bg-slate-950/85 p-3 sm:p-4 backdrop-blur-xs"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="mx-auto mb-3 flex w-full max-w-5xl items-center justify-between gap-2 rounded-2xl border border-slate-700 bg-slate-900/95 px-3 sm:px-4 py-2 text-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="truncate text-xs font-semibold text-slate-200 sm:text-sm">
              {task.imageAlt || 'Biểu đồ Task 1'}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={zoom <= 0.75}
                onClick={() =>
                  setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))
                }
                aria-label="Thu nhỏ"
                className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="min-w-[44px] text-center text-xs font-bold tabular-nums text-emerald-400">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                disabled={zoom >= 2.5}
                onClick={() =>
                  setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))
                }
                aria-label="Phóng to"
                className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={zoom === 1}
                onClick={() => setZoom(1)}
                aria-label="Đặt lại tỷ lệ 100%"
                className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                ref={lightboxCloseBtnRef}
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Đóng xem ảnh"
                className="ml-1 inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-red-600 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            className="mx-auto my-auto block max-h-[calc(100dvh-6rem)] w-full max-w-5xl overflow-auto rounded-2xl border border-slate-700 bg-white p-2 sm:p-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={task.imageUrl}
              alt={task.imageAlt || 'Biểu đồ Task 1'}
              style={{
                width: `${Math.round(zoom * 100)}%`,
                maxWidth: 'none',
              }}
              className="mx-auto block h-auto shrink-0 object-contain transition-[width] duration-150"
            />
          </div>
        </div>
      )}
    </div>
  );
}
