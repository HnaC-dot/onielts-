"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight, Lock, Sparkles, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useDialogA11y } from "@/components/ui/accessible-dialog";

export interface GuestPartLoginModalProps {
  open: boolean;
  onClose: () => void;
  loginHref: string;
  title?: string;
  description?: string;
  continueLabel?: string;
  isEn?: boolean;
}

export function GuestPartLoginModal({
  open,
  onClose,
  loginHref,
  title,
  description,
  continueLabel,
  isEn = false,
}: GuestPartLoginModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useDialogA11y({
    open,
    containerRef: panelRef,
    initialFocusRef: closeBtnRef,
    onClose,
    handleEscape: false,
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-part-login-title"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
            <Lock className="h-3.5 w-3.5" />
            {isEn ? "Free account required" : "Cần đăng nhập miễn phí"}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={isEn ? "Close" : "Đóng"}
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2">
          <h3
            id="guest-part-login-title"
            className="text-lg font-bold text-slate-900 dark:text-white"
          >
            {title ||
              (isEn
                ? "Sign in for free to unlock the full test"
                : "Đăng nhập miễn phí để mở khóa phần tiếp theo")}
          </h3>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {description ||
              (isEn
                ? "You're trying the first section as a guest. Sign in quickly with Google or Email (10 seconds, 100% free) to unlock all remaining sections, full timed tests, and save your Band score history."
                : "Bạn đang làm thử miễn phí Phần 1. Đăng nhập nhanh bằng Google hoặc Email (mất 10 giây, miễn phí 100%) để mở khóa toàn bộ các phần còn lại, thi đủ đề và lưu lịch sử điểm Band.")}
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2.5 pt-1 sm:grid sm:grid-cols-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="h-11 w-full px-3 text-sm"
          >
            {continueLabel ||
              (isEn ? "Keep trying Part 1" : "Làm tiếp Phần 1")}
          </Button>
          <Link
            href={loginHref}
            data-exam-leave-allow="true"
            className={buttonVariants({
              className: "h-11 w-full gap-1.5 px-3 text-sm",
            })}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span className="truncate">{isEn ? "Sign in for free" : "Đăng nhập miễn phí"}</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </Link>
        </div>
      </div>
    </div>
  );
}
