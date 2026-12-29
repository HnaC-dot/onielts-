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
      ? `Task 1 — Nên dành khoảng ${recommendedMinutes} phút. Viết tối thiểu ${minWords} từ.`
      : `Task 2 — Nên dành khoảng ${recommendedMinutes} phút. Viết tối thiểu ${minWords} từ.`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="print:hidden hidden shrink-0 border-b border-amber-200/70 bg-amber-50/45 px-4 py-1.5 text-xs font-medium text-amber-950 sm:block sm:px-5 dark:border-amber-900/50 dark:bg-amber-950/25 dark:text-amber-200"
    >
      <div className="flex items-center gap-2">
        <Info className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>{message}</span>
      </div>
    </div>
  );
}
