"use client";
/* eslint-disable @next/next/no-html-link-for-pages */

import React, { useEffect } from "react";
import {
  normalizeUnknownError,
  reportClientBoundaryError,
} from "@/lib/client-error-reporter";
import "./globals.css";

/**
 * Root-level App Router error boundary (`global-error.tsx`).
 * Catches fatal errors thrown inside `src/app/layout.tsx` itself without relying
 * on layout providers, themes, or i18n context. Includes inline fallback styling
 * and hard navigation `<a>` links to `/tests` and `/`.
 */
export default function RootGlobalError({
  error,
  reset,
  retry,
}: {
  error: unknown;
  reset: () => void;
  retry?: () => void;
}) {
  const normalized = normalizeUnknownError(error);
  const digest =
    error && typeof error === "object" && "digest" in error && typeof (error as { digest?: unknown }).digest === "string"
      ? (error as { digest: string }).digest
      : undefined;

  useEffect(() => {
    console.error("[root-global-error]", {
      name: normalized.name,
      digest: digest ?? null,
      message: normalized.message,
    });
    reportClientBoundaryError("root-global-error", normalized);
  }, [normalized, digest]);

  return (
    <html lang="vi">
      <head>
        <style>{`
          :root {
            --ge-bg: #f8fafc;
            --ge-fg: #0f172a;
            --ge-card-bg: #ffffff;
            --ge-card-border: #e2e8f0;
            --ge-muted: #475569;
            --ge-btn-sec-bg: #ecfdf5;
            --ge-btn-sec-fg: #065f46;
            --ge-btn-sec-border: #a7f3d0;
            --ge-btn-home-bg: #ffffff;
            --ge-btn-home-fg: #334155;
            --ge-btn-home-border: #e2e8f0;
          }
          @media (prefers-color-scheme: dark) {
            :root {
              --ge-bg: #020617;
              --ge-fg: #f8fafc;
              --ge-card-bg: #0f172a;
              --ge-card-border: #1e293b;
              --ge-muted: #94a3b8;
              --ge-btn-sec-bg: #064e3b;
              --ge-btn-sec-fg: #a7f3d0;
              --ge-btn-sec-border: #065f46;
              --ge-btn-home-bg: #1e293b;
              --ge-btn-home-fg: #e2e8f0;
              --ge-btn-home-border: #334155;
            }
          }
        `}</style>
      </head>
      <body
        className="min-h-screen bg-slate-50 text-slate-900 antialiased flex items-center justify-center p-4 dark:bg-slate-950 dark:text-slate-50"
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "var(--ge-bg)",
          color: "var(--ge-fg)",
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
          padding: "16px",
        }}
      >
        <div
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-5 dark:border-slate-800 dark:bg-slate-900"
          style={{
            width: "100%",
            maxWidth: "448px",
            backgroundColor: "var(--ge-card-bg)",
            border: "1px solid var(--ge-card-border)",
            borderRadius: "16px",
            padding: "32px",
            textAlign: "center",
          }}
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 text-xl font-bold dark:bg-amber-950/60 dark:text-amber-300">
            !
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Hệ thống đang gặp sự cố tạm thời (500)
            </h1>
            <p
              className="text-sm text-slate-600 leading-relaxed dark:text-slate-300"
              style={{ color: "var(--ge-muted)" }}
            >
              Không thể khởi tạo giao diện lúc này. Vui lòng thử tải lại trang, vào kho đề thi IELTS hoặc quay về trang chủ sau ít giây.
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
            <button
              type="button"
              onClick={() => (retry ? retry() : reset())}
              className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
              style={{
                backgroundColor: "#047857",
                color: "#ffffff",
                border: "none",
                borderRadius: "12px",
                padding: "10px 16px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Thử tải lại
            </button>
            <a
              href="/tests"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200 dark:hover:bg-emerald-900"
              style={{
                backgroundColor: "var(--ge-btn-sec-bg)",
                color: "var(--ge-btn-sec-fg)",
                border: "1px solid var(--ge-btn-sec-border)",
                borderRadius: "12px",
                padding: "10px 16px",
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              Kho đề thi IELTS
            </a>
            <a
              href="/"
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              style={{
                backgroundColor: "var(--ge-btn-home-bg)",
                color: "var(--ge-btn-home-fg)",
                border: "1px solid var(--ge-btn-home-border)",
                borderRadius: "12px",
                padding: "10px 16px",
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              Về trang chủ
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
