"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, BookOpen, Home, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  normalizeUnknownError,
  reportClientBoundaryError,
} from "@/lib/client-error-reporter";

export function RouteErrorCard({
  error,
  reset,
  retry,
  title = "Đã xảy ra lỗi khi tải trang",
  description = "Có sự cố tạm thời trong quá trình xử lý yêu cầu. Bạn hãy thử tải lại hoặc quay về trang chủ.",
}: {
  error: unknown;
  reset: () => void;
  retry?: () => void;
  title?: string;
  description?: string;
}) {
  const normalized = normalizeUnknownError(error);
  const digest =
    error && typeof error === "object" && "digest" in error && typeof (error as { digest?: unknown }).digest === "string"
      ? (error as { digest: string }).digest
      : undefined;
  const handleRetry = retry ?? reset;

  useEffect(() => {
    console.error("[route-error-boundary]", {
      name: normalized.name,
      digest: digest ?? null,
      message: normalized.message,
    });
    reportClientBoundaryError("route-error-boundary", normalized);
  }, [normalized, digest]);

  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center">
      <Card className="p-8 space-y-5">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {description}
          </p>
          {digest && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Mã tham chiếu:{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono dark:bg-slate-800">
                {digest}
              </code>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Button type="button" onClick={() => handleRetry()}>
            <RefreshCw className="h-4 w-4" />
            Thử lại
          </Button>
          <Link href="/tests" className={buttonVariants({ variant: "outline" })}>
            <BookOpen className="h-4 w-4" />
            Kho đề thi IELTS
          </Link>
          <Link href="/" className={buttonVariants({ variant: "outline" })}>
            <Home className="h-4 w-4" />
            Về trang chủ
          </Link>
        </div>
      </Card>
    </div>
  );
}

export function PageSkeleton({
  cards = 3,
  columns = "sm:grid-cols-2 lg:grid-cols-3",
}: {
  cards?: number;
  columns?: string;
}) {
  return (
    // Keep the shared footer below the viewport while the route streams.
    <div
      className="mx-auto min-h-[calc(100svh-4rem)] max-w-6xl space-y-6 px-4 py-10 animate-pulse sm:px-6 motion-reduce:animate-none"
      aria-busy="true"
      aria-label="Đang tải nội dung"
    >
      <div className="space-y-2.5">
        <div className="h-8 w-64 max-w-full rounded-xl bg-slate-200 dark:bg-slate-800" />
        <div className="h-4 w-96 max-w-full rounded-lg bg-slate-200/80 dark:bg-slate-800/80" />
      </div>
      <div className={`grid gap-4 ${columns}`}>
        {Array.from({ length: cards }).map((_, idx) => (
          <div
            key={idx}
            className="h-44 rounded-2xl border border-slate-200 bg-slate-100/80 p-5 dark:border-slate-800 dark:bg-slate-900/70"
          >
            <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="mt-4 h-5 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="mt-2 h-4 w-full rounded bg-slate-200/70 dark:bg-slate-800/70" />
            <div className="mt-6 h-9 w-28 rounded-xl bg-slate-200 dark:bg-slate-800" />
          </div>
        ))}
      </div>
    </div>
  );
}
