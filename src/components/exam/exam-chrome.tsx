"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, SlidersHorizontal, Sun } from "lucide-react";
import styles from "./exam-room.module.css";

export type ExamSkillKey = "reading" | "listening" | "writing" | "speaking";

export const EXAM_SKILL_THEMES = {
  reading: {
    label: "Reading",
    upper: "READING",
    className: styles.skillReading,
    badgeCls:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/70 dark:text-emerald-300",
    activeTabCls:
      "border-emerald-600 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/70 dark:text-emerald-200",
    solidTabCls: "bg-emerald-700 text-white",
    accentBorderCls: "border-emerald-200 dark:border-emerald-900/70",
    accentSoftCls: "bg-emerald-50/75 dark:bg-emerald-950/35",
    accentTextCls: "text-emerald-700 dark:text-emerald-300",
    ringCls: "ring-emerald-500/70",
  },
  listening: {
    label: "Listening",
    upper: "LISTENING",
    className: styles.skillListening,
    badgeCls:
      "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/80 dark:bg-sky-950/70 dark:text-sky-300",
    activeTabCls:
      "border-sky-600 bg-sky-50 text-sky-900 dark:border-sky-500 dark:bg-sky-950/70 dark:text-sky-200",
    solidTabCls: "bg-sky-700 text-white",
    accentBorderCls: "border-sky-200 dark:border-sky-900/70",
    accentSoftCls: "bg-sky-50/75 dark:bg-sky-950/35",
    accentTextCls: "text-sky-700 dark:text-sky-300",
    ringCls: "ring-sky-500/70",
  },
  writing: {
    label: "Writing",
    upper: "WRITING",
    className: styles.skillWriting,
    badgeCls:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/70 dark:text-amber-300",
    activeTabCls:
      "border-amber-600 bg-amber-50 text-amber-900 dark:border-amber-500 dark:bg-amber-950/70 dark:text-amber-200",
    solidTabCls: "bg-amber-600 text-white",
    accentBorderCls: "border-amber-200 dark:border-amber-900/70",
    accentSoftCls: "bg-amber-50/75 dark:bg-amber-950/35",
    accentTextCls: "text-amber-700 dark:text-amber-300",
    ringCls: "ring-amber-500/70",
  },
  speaking: {
    label: "Speaking",
    upper: "SPEAKING",
    className: styles.skillSpeaking,
    badgeCls:
      "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/80 dark:bg-rose-950/70 dark:text-rose-300",
    activeTabCls:
      "border-rose-600 bg-rose-50 text-rose-900 dark:border-rose-500 dark:bg-rose-950/70 dark:text-rose-200",
    solidTabCls: "bg-rose-600 text-white",
    accentBorderCls: "border-rose-200 dark:border-rose-900/70",
    accentSoftCls: "bg-rose-50/75 dark:bg-rose-950/35",
    accentTextCls: "text-rose-700 dark:text-rose-300",
    ringCls: "ring-rose-500/70",
  },
} as const;

export function examRoomClassName(skill: ExamSkillKey): string {
  return `${styles.room} ${EXAM_SKILL_THEMES[skill].className}`;
}

export function ExamSkillBadge({
  skill,
  className = "",
  uppercase = true,
}: {
  skill: ExamSkillKey;
  className?: string;
  uppercase?: boolean;
}) {
  const meta = EXAM_SKILL_THEMES[skill];
  return (
    <span
      data-exam-skill-badge={skill}
      className={`${styles.skillBadge} shrink-0 whitespace-nowrap px-2 py-0.5 text-[11px] tracking-tight ${className}`}
    >
      <span aria-hidden="true" className={styles.skillDot} />
      {uppercase ? meta.upper : meta.label}
    </span>
  );
}

export function ExamThemeToggle({
  isEn = false,
  className = "",
  showLabel = false,
}: {
  isEn?: boolean;
  className?: string;
  showLabel?: boolean;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  const isDark = mounted && resolvedTheme === "dark";
  const label = isDark
    ? isEn
      ? "Switch to light mode"
      : "Chuyển sang giao diện sáng"
    : isEn
    ? "Switch to dark mode"
    : "Chuyển sang giao diện tối";

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer ${
        showLabel ? "min-h-10 w-full justify-start px-3 text-xs font-semibold" : "h-8 w-8 sm:h-8 sm:w-8"
      } ${className}`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      {showLabel && (
        <span>
          {isDark
            ? isEn
              ? "Light mode"
              : "Giao diện sáng"
            : isEn
            ? "Dark mode"
            : "Giao diện tối"}
        </span>
      )}
    </button>
  );
}

/**
 * Accessible secondary-tools popover used on compact viewports so the exam top bar
 * never wraps into multiple crowded rows or overlaps the timer.
 */
export function ExamToolsPopover({
  label,
  buttonClassName = "",
  badgeCount = 0,
  children,
}: {
  label: string;
  buttonClassName?: string;
  badgeCount?: number;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className={`relative inline-flex ${buttonClassName}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={label}
        title={label}
        onClick={() => setOpen((prev) => !prev)}
        className={`relative inline-flex min-h-10 min-w-10 sm:h-8 sm:min-h-8 sm:min-w-8 items-center justify-center rounded-lg border px-2 text-xs font-semibold transition cursor-pointer ${
          open
            ? "border-slate-400 bg-slate-100 text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        }`}
      >
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        {badgeCount > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-700 px-1 text-[10px] font-bold tabular-nums text-white">
            {badgeCount}
          </span>
        )}
      </button>

      {open && (
        <div id={panelId} role="region" aria-label={label} className={styles.popover}>
          <div className="space-y-1.5">{children(() => setOpen(false))}</div>
        </div>
      )}
    </div>
  );
}

export { styles as examRoomStyles };
