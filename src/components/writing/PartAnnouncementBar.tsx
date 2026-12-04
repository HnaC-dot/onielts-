'use client';

import React from 'react';
import { Info } from 'lucide-react';

export interface PartAnnouncementBarProps {
  activePart: 1 | 2;
  recommendedMinutes: number;
  minWords: number;
}

export function PartAnnouncementBar({
  activePart,
  recommendedMinutes,
  minWords,
}: PartAnnouncementBarProps) {
  const message =
    activePart === 1
      ? `Part 1 — Bạn nên dành khoảng ${recommendedMinutes} phút cho phần này. Viết tối thiểu ${minWords} từ.`
      : `Part 2 — Bạn nên dành khoảng ${recommendedMinutes} phút cho phần này. Viết tối thiểu ${minWords} từ.`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="print:hidden shrink-0 border-b border-emerald-200/80 bg-emerald-50/75 px-4 py-2 text-xs font-semibold text-emerald-950 sm:px-5 sm:text-[13px] dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-200"
    >
      <div className="flex items-center gap-2">
        <Info className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>{message}</span>
      </div>
    </div>
  );
}
