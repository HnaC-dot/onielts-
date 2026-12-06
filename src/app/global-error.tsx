"use client";
/* eslint-disable @next/next/no-html-link-for-pages */

import React, { useEffect } from "react";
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
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[root-global-error]", {
      name: error.name,
      digest: error.digest ?? null,
      message: error.message,
    });
  }, [error]);

  return (
    <html lang="vi">
      <body
        className="min-h-screen bg-slate-50 text-slate-900 antialiased flex items-center justify-center p-4"
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#f8fafc",
          color: "#0f172a",
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
          padding: "16px",
        }}
      >
        <div
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-5"
          style={{
            width: "100%",
            maxWidth: "448px",
            backgroundColor: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "16px",
            padding: "32px",
            textAlign: "center",
          }}
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 text-xl font-bold">
            !
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900">
              Hệ thống đang gặp sự cố tạm thời (500)
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Không thể khởi tạo giao diện lúc này. Vui lòng thử tải lại trang, vào kho đề thi IELTS hoặc quay về trang chủ sau ít giây.
            </p>
            {error.digest && (
              <p className="text-xs text-slate-500">
                Mã tham chiếu:{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
                  {error.digest}
                </code>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => reset()}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 cursor-pointer"
              style={{
                backgroundColor: "#059669",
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
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
              style={{
                backgroundColor: "#ecfdf5",
                color: "#065f46",
                border: "1px solid #a7f3d0",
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
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              style={{
                backgroundColor: "#ffffff",
                color: "#334155",
                border: "1px solid #e2e8f0",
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
