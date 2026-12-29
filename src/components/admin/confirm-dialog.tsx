"use client";

import { useLocale } from "next-intl";
import { AlertTriangle, X } from "lucide-react";
import { AdminDialog } from "./admin-dialog";
import { Button } from "@/components/ui/button";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = true,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const en = useLocale() === "en";
  if (!open) return null;

  return (
    <AdminDialog label={title} onClose={loading ? undefined : onCancel}>
      <div className="max-h-full w-full max-w-md space-y-4 overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-2 wrap-anywhere">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={`hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                destructive
                  ? "bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400"
                  : "bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400"
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="confirm-dialog-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                {title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label={en ? "Close" : "Đóng"}
            className="grid size-11 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={loading}
            className="min-h-11 h-auto whitespace-normal"
          >
            {cancelLabel ?? (en ? "Cancel" : "Hủy")}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => onConfirm()}
            disabled={loading}
            className={`min-h-11 h-auto whitespace-normal ${destructive ? "bg-red-600 hover:bg-red-700 text-white" : ""}`}
          >
            {loading ? (en ? "Working…" : "Đang xử lý…") : confirmLabel ?? (en ? "Confirm" : "Xác nhận")}
          </Button>
        </div>
      </div>
    </AdminDialog>
  );
}
