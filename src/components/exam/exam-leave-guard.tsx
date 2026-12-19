"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDialogA11y } from "@/components/ui/accessible-dialog";

export interface PendingLeaveNavigation {
  href: string;
  external: boolean;
}

export interface UseExamLeaveGuardOptions {
  /** Guard reloads (`beforeunload`) and in-app link clicks while true. */
  enabled: boolean;
  /** Optional callback flushed right before reloading or confirmed leave (e.g. persist draft, pause audio). */
  onBeforeLeave?: () => void;
}

export interface ExamLeaveGuardState {
  isOpen: boolean;
  pendingHref: string | null;
  confirmLeave: () => void;
  cancelLeave: () => void;
}

/**
 * Pure helper to decide whether clicking an anchor element leaves the active exam.
 */
export function resolveLeaveTargetUrl(
  anchor: HTMLAnchorElement,
  currentHref: string
): PendingLeaveNavigation | null {
  if (anchor.hasAttribute("download")) return null;
  const target = (anchor.getAttribute("target") || "").trim().toLowerCase();
  if (target && target !== "_self") return null;
  if (anchor.dataset.examLeaveAllow === "true") return null;

  const rawHref = anchor.getAttribute("href");
  if (!rawHref || rawHref.startsWith("#")) return null;

  let currentUrl: URL;
  let targetUrl: URL;
  try {
    currentUrl = new URL(currentHref);
    targetUrl = new URL(anchor.href, currentHref);
  } catch {
    return null;
  }

  if (targetUrl.protocol !== "http:" && targetUrl.protocol !== "https:") {
    return null;
  }

  // Same-document hash/no-op links do not leave the exam.
  if (
    targetUrl.origin === currentUrl.origin &&
    targetUrl.pathname === currentUrl.pathname &&
    targetUrl.search === currentUrl.search
  ) {
    return null;
  }

  const external = targetUrl.origin !== currentUrl.origin;
  return {
    href: external
      ? targetUrl.href
      : `${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`,
    external,
  };
}

/**
 * Guards an in-progress exam against accidental:
 *  1. Browser reload / tab close / address-bar navigation (`beforeunload`).
 *  2. In-app link navigation (`SiteHeader`, `TopBar` back button, footer, etc.)
 *     via capture-phase click interception + custom confirmation modal.
 */
export function useExamLeaveGuard({
  enabled,
  onBeforeLeave,
}: UseExamLeaveGuardOptions): ExamLeaveGuardState {
  const router = useRouter();
  const [pendingNav, setPendingNav] = useState<PendingLeaveNavigation | null>(null);

  const enabledRef = useRef(enabled);
  const onBeforeLeaveRef = useRef(onBeforeLeave);
  const allowLeaveRef = useRef(false);

  useEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) {
      allowLeaveRef.current = false;
    }
  }, [enabled]);

  useEffect(() => {
    onBeforeLeaveRef.current = onBeforeLeave;
  }, [onBeforeLeave]);

  // 1. Browser-level reload / close tab warning
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!enabledRef.current || allowLeaveRef.current) return;
      onBeforeLeaveRef.current?.();
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [enabled]);

  // 2. Capture-phase click guard for all in-app <Link> / <a> navigations
  useEffect(() => {
    if (!enabled || typeof document === "undefined" || typeof window === "undefined") {
      return;
    }

    const handleDocumentClick = (event: MouseEvent) => {
      if (!enabledRef.current || allowLeaveRef.current) return;
      if (event.defaultPrevented) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }

      const target = event.target as Element | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;

      const resolved = resolveLeaveTargetUrl(anchor, window.location.href);
      if (!resolved) return;

      event.preventDefault();
      event.stopPropagation();
      setPendingNav(resolved);
    };

    document.addEventListener("click", handleDocumentClick, true);
    return () => document.removeEventListener("click", handleDocumentClick, true);
  }, [enabled]);

  // Dismiss leave dialog on Escape key
  useEffect(() => {
    if (!pendingNav || typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setPendingNav(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingNav]);

  const cancelLeave = useCallback(() => {
    setPendingNav(null);
  }, []);

  const confirmLeave = useCallback(() => {
    if (!pendingNav) return;
    const target = pendingNav;
    allowLeaveRef.current = true;
    onBeforeLeaveRef.current?.();
    setPendingNav(null);

    if (target.external) {
      window.location.assign(target.href);
    } else {
      router.push(target.href);
    }
  }, [pendingNav, router]);

  return {
    isOpen: Boolean(enabled && pendingNav),
    pendingHref: pendingNav?.href ?? null,
    confirmLeave,
    cancelLeave,
  };
}

export interface ExamLeaveDialogProps {
  open: boolean;
  isEn?: boolean;
  /** Whether progress is auto-saved locally before leaving (default true). */
  draftSavedNote?: boolean;
  onStay: () => void;
  onConfirmLeave: () => void;
}

export function ExamLeaveDialog({
  open,
  isEn = false,
  draftSavedNote = true,
  onStay,
  onConfirmLeave,
}: ExamLeaveDialogProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const stayBtnRef = useRef<HTMLButtonElement | null>(null);

  useDialogA11y({
    open,
    containerRef: panelRef,
    initialFocusRef: stayBtnRef,
    onClose: onStay,
    handleEscape: false,
  });

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-leave-dialog-title"
      className="print:hidden fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onStay}
    >
      <div
        ref={panelRef}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2
              id="exam-leave-dialog-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              {isEn ? "Leave exam in progress?" : "Bạn đang làm dở bài thi"}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {draftSavedNote
                ? isEn
                  ? "This test has not been submitted yet. Leaving now will interrupt your session (your latest progress is saved locally). Are you sure you want to leave?"
                  : "Bài thi này chưa được nộp. Nếu rời khỏi trang ngay bây giờ, phiên làm bài sẽ bị gián đoạn (tiến độ gần nhất vẫn được lưu tạm trên trình duyệt). Bạn có chắc chắn muốn thoát không?"
                : isEn
                ? "Your entered answers have not been checked yet and will be lost if you leave this page. Are you sure you want to leave?"
                : "Các đáp án bạn vừa điền chưa được kiểm tra và sẽ bị mất nếu rời khỏi trang. Bạn có chắc chắn muốn thoát không?"}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onConfirmLeave}>
            {isEn ? "Leave exam" : "Thoát khỏi bài thi"}
          </Button>
          <Button ref={stayBtnRef} type="button" onClick={onStay}>
            {isEn ? "Stay & keep working" : "Ở lại làm tiếp"}
          </Button>
        </div>
      </div>
    </div>
  );
}
