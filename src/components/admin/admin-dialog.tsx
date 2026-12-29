"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

const openDialogs: HTMLDialogElement[] = [];
const listeners = new Set<() => void>();
let savedBodyOverflow: string | null = null;

function notifyDialogListeners() {
  for (const listener of listeners) listener();
}

export function subscribeTopAdminDialog(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getTopAdminDialog(): HTMLDialogElement | null {
  return openDialogs.length > 0 ? openDialogs[openDialogs.length - 1] : null;
}

/** Native modal focus management also covers nested confirmations in the calendar. */
export function AdminDialog({
  label,
  onClose,
  children,
  drawer = false,
}: {
  label: string;
  onClose?: () => void;
  children: ReactNode;
  drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (openDialogs.length === 0) {
      savedBodyOverflow = document.body.style.overflow;
    }
    openDialogs.push(dialog);
    if (!dialog.open) dialog.showModal();
    document.body.style.overflow = "hidden";
    // The on-screen keyboard can shrink visualViewport without changing dvh.
    const viewport = window.visualViewport;
    function fitViewport() {
      if (!viewport || !dialog || viewport.scale !== 1) return;
      dialog.style.height = `${viewport.height}px`;
      dialog.style.top = `${viewport.offsetTop}px`;
    }
    fitViewport();
    viewport?.addEventListener("resize", fitViewport);
    viewport?.addEventListener("scroll", fitViewport);
    notifyDialogListeners();
    return () => {
      viewport?.removeEventListener("resize", fitViewport);
      viewport?.removeEventListener("scroll", fitViewport);
      if (dialog.open) dialog.close();
      const idx = openDialogs.lastIndexOf(dialog);
      if (idx >= 0) openDialogs.splice(idx, 1);
      if (openDialogs.length === 0 && savedBodyOverflow !== null) {
        document.body.style.overflow = savedBodyOverflow;
        savedBodyOverflow = null;
      }
      notifyDialogListeners();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
      className={`fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent text-inherit backdrop:bg-slate-950/60 open:flex ${
        drawer
          ? ""
          : "items-center justify-center px-[max(.75rem,env(safe-area-inset-left),env(safe-area-inset-right))] py-[max(.75rem,env(safe-area-inset-top),env(safe-area-inset-bottom))]"
      }`}
    >
      {children}
    </dialog>
  );
}
