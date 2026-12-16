import React from "react";

export default function ExamWorkspaceLoading() {
  return (
    <div
      className="mx-auto min-h-[calc(100svh-4rem)] max-w-7xl space-y-4 px-4 py-6 animate-pulse sm:px-6 motion-reduce:animate-none"
      aria-busy="true"
      aria-label="Đang tải phòng thi IELTS"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-2">
          <div className="h-5 w-60 max-w-full rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="h-3.5 w-40 rounded bg-slate-200/80 dark:bg-slate-800/80" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-9 w-24 rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-9 w-28 rounded-xl bg-emerald-200/70 dark:bg-emerald-900/50" />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-[58vh] rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="h-5 w-48 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-3.5 w-full rounded bg-slate-200/70 dark:bg-slate-800/70" />
          <div className="h-3.5 w-11/12 rounded bg-slate-200/70 dark:bg-slate-800/70" />
          <div className="h-3.5 w-4/5 rounded bg-slate-200/70 dark:bg-slate-800/70" />
          <div className="pt-2 space-y-2.5">
            <div className="h-3.5 w-full rounded bg-slate-200/60 dark:bg-slate-800/60" />
            <div className="h-3.5 w-10/12 rounded bg-slate-200/60 dark:bg-slate-800/60" />
            <div className="h-3.5 w-9/12 rounded bg-slate-200/60 dark:bg-slate-800/60" />
          </div>
        </div>
        <div className="h-[58vh] rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="h-5 w-40 rounded bg-slate-200 dark:bg-slate-800" />
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200/80 p-3.5 space-y-2 dark:border-slate-800"
            >
              <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-8 w-full rounded-lg bg-slate-100 dark:bg-slate-800/60" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
