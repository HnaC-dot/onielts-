"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

/** One set of server-rendered links. Only narrow screens need the disclosure. */
export function CatalogDisclosure({
  label, value, children,
}: {
  label: string;
  value?: string;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-controls={id}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-sm font-semibold text-slate-700 focus-visible:outline-2 focus-visible:outline-emerald-600 sm:hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
      >
        <span className="shrink-0">{label}</span>
        <span className="min-w-0 flex-1 text-right text-emerald-700 [overflow-wrap:anywhere] dark:text-emerald-400">{value}</span>
        <ChevronDown aria-hidden className={open ? "size-4 shrink-0 rotate-180" : "size-4 shrink-0"} />
      </button>
      <div
        id={id}
        className={open ? "mt-2 sm:mt-0" : "hidden sm:block"}
        onClick={event => {
          if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
        }}
      >
        {children}
      </div>
    </div>
  );
}
