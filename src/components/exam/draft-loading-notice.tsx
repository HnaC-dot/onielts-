"use client";

import { Loader2 } from "lucide-react";

export function DraftLoadingBadge({ isEn }: { isEn: boolean }) {
  return (
    <span
      role="status"
      aria-live="polite"
      data-draft-loading="true"
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-950/70 dark:text-amber-200"
    >
      <Loader2 className="h-3 w-3 animate-spin" />
      <span>{isEn ? "Loading draft..." : "Đang tải bản nháp..."}</span>
    </span>
  );
}

export function DraftLoadingBanner({ isEn }: { isEn: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-draft-loading="true"
      className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2 text-xs font-medium text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-200"
    >
      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-600 dark:text-amber-400" />
      <span>
        {isEn
          ? "Loading your saved draft... Answer fields and flags will unlock as soon as ready."
          : "Đang tải bản nháp... Các ô trả lời và nút đánh dấu sẽ mở khóa ngay khi sẵn sàng."}
      </span>
    </div>
  );
}
