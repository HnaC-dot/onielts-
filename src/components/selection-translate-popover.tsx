"use client";

import React, { useEffect, useState, type Ref } from "react";
import { BookmarkPlus, Check, Copy, Languages, Loader2, X } from "lucide-react";
import {
  isShortDictionaryQuery,
  normalizeTranslateInput,
  translateSelectionText,
  type SelectionTranslateResult,
} from "@/lib/text-translate";

interface SelectionTranslatePopoverProps {
  popoverRef?: Ref<HTMLDivElement>;
  text: string;
  position: { x: number; y: number; placeBelow: boolean };
  isEn?: boolean;
  onClose: () => void;
  onSaveFlashcard?: (result: SelectionTranslateResult) => void;
}

export function SelectionTranslatePopover({
  popoverRef,
  text,
  position,
  isEn = false,
  onClose,
  onSaveFlashcard,
}: SelectionTranslatePopoverProps) {
  const [lookupState, setLookupState] = useState<{
    query: string;
    result: SelectionTranslateResult | null;
  }>({ query: "", result: null });
  const [copied, setCopied] = useState(false);

  const normalized = normalizeTranslateInput(text);
  const loading = Boolean(normalized) && lookupState.query !== normalized;
  const result = lookupState.query === normalized ? lookupState.result : null;

  useEffect(() => {
    if (!normalized) return;

    let cancelled = false;

    const run = async () => {
      let merged: SelectionTranslateResult = {
        text: normalized,
        mode: isShortDictionaryQuery(normalized) ? "word" : "sentence",
        translation: "",
      };

      try {
        const res = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: normalized }),
        });
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as Partial<SelectionTranslateResult> | null;
          if (data) {
            merged = {
              text: normalized,
              mode: data.mode === "sentence" ? "sentence" : merged.mode,
              translation: typeof data.translation === "string" ? data.translation.trim() : "",
              ...(typeof data.ipa === "string" && data.ipa.trim() ? { ipa: data.ipa.trim() } : {}),
              ...(typeof data.partOfSpeech === "string" && data.partOfSpeech.trim()
                ? { partOfSpeech: data.partOfSpeech.trim() }
                : {}),
              ...(typeof data.example === "string" && data.example.trim()
                ? { example: data.example.trim() }
                : {}),
            };
          }
        }
      } catch {
        // Fall through to direct browser CORS fallback
      }

      const isSingleWord = !/\s/.test(normalized);
      const needsFallback =
        !merged.translation || (merged.mode === "word" && isSingleWord && !merged.ipa);

      if (needsFallback) {
        const direct = await translateSelectionText(normalized).catch(() => null);
        if (direct) {
          if (!merged.translation && direct.translation) {
            merged.translation = direct.translation;
          }
          if (!merged.ipa && direct.ipa) {
            merged.ipa = direct.ipa;
          }
          if (!merged.partOfSpeech && direct.partOfSpeech) {
            merged.partOfSpeech = direct.partOfSpeech;
          }
          if (!merged.example && direct.example) {
            merged.example = direct.example;
          }
        }
      }

      if (!cancelled) {
        setLookupState({ query: normalized, result: merged });
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [normalized]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleCopy = async () => {
    const value = result?.translation;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const canSaveFlashcard =
    Boolean(onSaveFlashcard) && normalized.length >= 2 && normalized.length <= 60;

  const clampedX =
    typeof window !== "undefined"
      ? Math.min(window.innerWidth - 172, Math.max(172, position.x))
      : position.x;

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={isEn ? "Quick translation" : "Dịch nhanh đoạn đã chọn"}
      data-no-flashcard-popup="true"
      data-annotation-ui="true"
      style={{
        left: `${clampedX}px`,
        top: `${position.y}px`,
        transform: position.placeBelow
          ? "translate(-50%, 0)"
          : "translate(-50%, -100%)",
      }}
      className="fixed z-[65] w-80 max-w-[calc(100vw-24px)] rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-2xl dark:border-slate-700 dark:bg-slate-900 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
          <Languages className="h-3.5 w-3.5" />
          {isEn ? "Quick Translate" : "Dịch nhanh"}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={isEn ? "Close" : "Đóng"}
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Source text & word metadata */}
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline gap-1.5">
          <p
            className={`${
              result?.mode === "sentence" || !isShortDictionaryQuery(normalized)
                ? "line-clamp-3 text-xs text-slate-500 dark:text-slate-400"
                : "text-sm font-bold text-slate-900 dark:text-white"
            }`}
          >
            {normalized}
          </p>
          {result?.ipa && (
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {result.ipa}
            </span>
          )}
          {result?.partOfSpeech && (
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {result.partOfSpeech}
            </span>
          )}
        </div>
      </div>

      {/* Translation output */}
      <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 px-3 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
            <span>{isEn ? "Translating..." : "Đang dịch..."}</span>
          </div>
        ) : result?.translation ? (
          <p className="text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100">
            {result.translation}
          </p>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isEn
              ? "No translation found for this selection."
              : "Chưa tìm thấy bản dịch cho đoạn này."}
          </p>
        )}
      </div>

      {/* Footer actions */}
      {!loading && (result?.translation || canSaveFlashcard) && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          {result?.translation ? (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{isEn ? "Copied" : "Đã chép"}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>{isEn ? "Copy" : "Sao chép"}</span>
                </>
              )}
            </button>
          ) : (
            <span />
          )}

          {canSaveFlashcard && result && (
            <button
              type="button"
              onClick={() => onSaveFlashcard?.(result)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 cursor-pointer"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              <span>{isEn ? "Save Flashcard" : "Lưu Flashcard"}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
