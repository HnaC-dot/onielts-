"use client";

import type { KeyboardEvent, Ref } from "react";
import { BookmarkPlus, Highlighter, Languages, MessageSquarePlus } from "lucide-react";

export function SelectionToolbar({ toolbarRef, isEn, position, onHighlight, onNote, onFlashcard, onTranslate, onDismiss }: {
  toolbarRef: Ref<HTMLDivElement>;
  isEn: boolean;
  position: { x: number; y: number; placeBelow: boolean };
  onHighlight: (color: "amber" | "sky") => void;
  onNote: () => void;
  onFlashcard: () => void;
  onTranslate?: () => void;
  onDismiss: () => void;
}) {
  const actions = [
    { label: isEn ? "Highlight yellow (1)" : "Tô sáng vàng (1)", icon: Highlighter, marker: "1", tone: "border-amber-500 text-amber-800 dark:text-amber-200", run: () => onHighlight("amber") },
    { label: isEn ? "Highlight blue (2)" : "Tô sáng xanh dương (2)", icon: Highlighter, marker: "2", tone: "border-dashed border-sky-500 text-sky-800 dark:text-sky-200", run: () => onHighlight("sky") },
    { label: isEn ? "Add note" : "Thêm ghi chú", icon: MessageSquarePlus, run: onNote },
    ...(onTranslate
      ? [{ label: isEn ? "Translate" : "Dịch nhanh", icon: Languages, tone: "border-emerald-500/70 text-emerald-700 dark:text-emerald-300", run: onTranslate }]
      : []),
    { label: isEn ? "Save to Flashcard" : "Lưu vào Flashcard", icon: BookmarkPlus, run: onFlashcard },
  ];

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onDismiss();
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 :
      (current + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  }

  return (
    <div ref={toolbarRef} role="toolbar" data-no-flashcard-popup
      aria-label={isEn ? "Text selection tools" : "Công cụ cho đoạn chữ đã chọn"}
      onKeyDown={navigate}
      style={{ left: position.x, top: position.y, transform: position.placeBelow ? "translate(-50%, 0)" : "translate(-50%, -100%)" }}
      className="fixed z-[60] flex gap-1 rounded-2xl border border-slate-300 bg-white p-1.5 text-slate-800 shadow-xl dark:border-slate-600 dark:bg-slate-900 dark:text-white">
      {actions.map(({ label, icon: Icon, marker, tone, run }) => (
        <button key={label} type="button" aria-label={label} title={label}
          onMouseDown={(event) => event.preventDefault()} onClick={run}
          className={`relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 bg-slate-50 hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-emerald-600 dark:bg-slate-800 dark:hover:bg-slate-700 ${tone ?? "border-transparent"}`}>
          <Icon aria-hidden="true" className="h-4 w-4" />
          {marker && <span aria-hidden="true" className="absolute bottom-0.5 right-1 text-[10px] font-bold">{marker}</span>}
        </button>
      ))}
    </div>
  );
}
