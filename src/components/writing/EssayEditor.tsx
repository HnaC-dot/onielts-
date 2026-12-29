'use client';

import React, { useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ImagePlus,
  Loader2,
  PenLine,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { countWords } from '@/lib/writing-diff';

export interface EssayEditorProps {
  partNumber: 1 | 2;
  minWords: number;
  value: string;
  onChange: (nextValue: string) => void;
  onOcrFileSelect?: (file: File) => Promise<void>;
  onPeekPrompt?: () => void;
}

export function EssayEditor({
  partNumber,
  minWords,
  value,
  onChange,
  onOcrFileSelect,
  onPeekPrompt,
}: EssayEditorProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrMessage, setOcrMessage] = useState<string | null>(null);

  const wordCount = countWords(value);
  const meetsMinWords = wordCount >= minWords;
  const wordProgressPct = Math.min(100, Math.round((wordCount / Math.max(1, minWords)) * 100));

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onOcrFileSelect) return;

    setOcrLoading(true);
    setOcrMessage(null);
    try {
      await onOcrFileSelect(file);
      setOcrMessage(`Đã nhận diện chữ từ ảnh "${file.name}".`);
    } catch {
      setOcrMessage('Không thể đọc văn bản từ ảnh. Vui lòng thử lại.');
    } finally {
      setOcrLoading(false);
    }
  };

  return (
    <div className="flex h-full min-h-[420px] flex-col rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      {/* Editor Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <PenLine className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <span className="text-sm font-bold text-slate-900 dark:text-white">
            Khung viết bài — Task {partNumber}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {onPeekPrompt && (
            <button
              type="button"
              onClick={onPeekPrompt}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100 lg:hidden dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 cursor-pointer"
            >
              <BookOpen className="h-3 w-3" />
              Xem lại đề
            </button>
          )}
          <span className="hidden text-[11px] font-medium text-slate-500 sm:inline dark:text-slate-400">
            Chế độ thi thật · Tắt kiểm tra chính tả
          </span>
        </div>
      </div>

      {/* Main Writing Textarea (spellCheck disabled like real CBT IELTS) */}
      <div className="relative flex-1 min-h-0">
        <textarea
          id={`writing-editor-part-${partNumber}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          placeholder={
            partNumber === 1
              ? 'Bắt đầu viết bài báo cáo Task 1 tại đây (khuyến nghị cấu trúc: Introduction, Overview, Body 1, Body 2)...'
              : 'Bắt đầu viết bài luận Task 2 tại đây (khuyến nghị cấu trúc: Introduction, Body 1, Body 2, Conclusion)...'
          }
          aria-label={`Khung soạn thảo bài làm Part ${partNumber}`}
          className="h-full min-h-[300px] w-full resize-none bg-transparent p-4 sm:p-6 text-[15.5px] leading-[1.8] text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
        />
      </div>

      {/* OCR Notification Banner */}
      {ocrMessage && (
        <div className="border-t border-emerald-200/70 bg-emerald-50/70 px-4 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            {ocrMessage}
          </span>
        </div>
      )}

      {/* Bottom Status Bar: Realtime Word Count + Progress + OCR Import */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 bg-slate-50/80 px-4 py-2.5 rounded-b-2xl dark:border-slate-800 dark:bg-slate-950/60">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums transition ${
              meetsMinWords
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                : 'bg-amber-100/80 text-amber-950 dark:bg-amber-950/60 dark:text-amber-200'
            }`}
          >
            {meetsMinWords && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />}
            Số từ: {wordCount} / {minWords}
          </span>
          <div aria-hidden="true" className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 sm:block dark:bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                meetsMinWords ? 'bg-emerald-600' : 'bg-amber-500'
              }`}
              style={{ width: `${wordProgressPct}%` }}
            />
          </div>
          {meetsMinWords ? (
            <span className="hidden text-xs font-medium text-emerald-700 sm:inline dark:text-emerald-400">
              Đạt mục tiêu tối thiểu
            </span>
          ) : (
            <span className="hidden text-xs text-slate-500 tabular-nums sm:inline dark:text-slate-400">
              Còn thiếu {Math.max(0, minWords - wordCount)} từ
            </span>
          )}
        </div>

        {onOcrFileSelect && <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={ocrLoading}
            onClick={() => fileInputRef.current?.click()}
            title="Chụp hoặc tải ảnh bài viết tay để tự động nhận diện chữ (OCR)"
          >
            {ocrLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            )}
            {ocrLoading ? 'Đang quét ảnh...' : 'Nhập từ ảnh (OCR)'}
          </Button>
        </div>}
      </div>
    </div>
  );
}
