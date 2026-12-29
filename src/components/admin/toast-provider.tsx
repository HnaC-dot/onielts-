"use client";

import React, { createContext, useCallback, useContext, useState, useSyncExternalStore } from "react";
import { useLocale } from "next-intl";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { getTopAdminDialog, subscribeTopAdminDialog } from "./admin-dialog";

type ToastType = "success" | "error" | "info";

interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

interface ToastContextValue {
  push: (type: ToastType, message: string) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const en = useLocale() === "en";
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  // Portal into the active top-layer <AdminDialog> when open so toasts stay visible
  // above ::backdrop and remain clickable (siblings outside showModal() are inert).
  const topDialog = useSyncExternalStore(
    subscribeTopAdminDialog,
    getTopAdminDialog,
    () => null
  );

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (type: ToastType, message: string) => {
      const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      setTimeout(() => dismiss(id), 4500);
    },
    [dismiss]
  );

  const value: ToastContextValue = {
    push,
    success: (m) => push("success", m),
    error: (m) => push("error", m),
    info: (m) => push("info", m),
  };

  const toastStack = (
    <div
      aria-live="polite"
      onClick={(e) => e.stopPropagation()}
      className={`fixed right-[max(1rem,env(safe-area-inset-right))] z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col-reverse gap-2 pointer-events-none ${
        topDialog ? "top-[max(.75rem,env(safe-area-inset-top))]" : "bottom-[max(1rem,env(safe-area-inset-bottom))]"
      }`}
    >
      {(topDialog ? toasts.slice(-1) : toasts.slice(-2)).map((t) => (
        <div
          key={t.id}
          role="status"
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold shadow-lg ${
            t.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              : t.type === "error"
              ? "border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
              : "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200"
          }`}
        >
          {t.type === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : t.type === "error" ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
          )}
          <span className="min-w-0 flex-1 wrap-anywhere leading-relaxed max-h-[20dvh] overflow-y-auto">{t.message}</span>
          <button
            type="button"
            onClick={() => dismiss(t.id)}
            aria-label={en ? "Dismiss notification" : "Đóng thông báo"}
            className="pointer-events-auto -my-2 -mr-2 grid size-11 shrink-0 place-items-center rounded opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {topDialog ? createPortal(toastStack, topDialog) : toastStack}
    </ToastContext.Provider>
  );
}

export function useAdminToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      push: () => {},
      success: () => {},
      error: () => {},
      info: () => {},
    };
  }
  return ctx;
}
