"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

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
    const dialog = ref.current!;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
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
