"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BookmarkPlus, BookOpen, Languages, Loader2, X } from "lucide-react";
import { type FlashcardSelection } from "@/lib/flashcard-selection";
import { lookupFreeDictionary } from "@/lib/dictionary-autofill";
import { SelectionTranslatePopover } from "./selection-translate-popover";
import {
  getSelectionPosition,
  getTextSelectionRange,
  useSelectionViewportChange,
  useTextSelectionChange,
  type SelectionPosition,
} from "./text-selection";
import { Button } from "./ui/button";

interface FlashcardSetOption {
  id: string;
  title: string;
  user_id?: string;
}

const pendingKey = "onielts_pending_flashcard";
type PendingFlashcard = FlashcardSelection & { term: string };

export function openAddFlashcardModal(term: string, selection?: FlashcardSelection) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("onielts:add-flashcard", { detail: { term, ...selection } })
    );
  }
}

export function GlobalFlashcardModal({ authenticated }: { authenticated?: boolean }) {
  const isEn = useLocale() === "en";
  const t = useTranslations("flashcardModal");
  const [floatingBtn, setFloatingBtn] = useState<{
    text: string;
    position: SelectionPosition | null;
    canTranslate: boolean;
    canFlashcard: boolean;
  } | null>(null);
  const [translatePopover, setTranslatePopover] = useState<{
    text: string;
    x: number;
    y: number;
    placeBelow: boolean;
  } | null>(null);
  const translatePopoverRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const [term, setTerm] = useState("");
  const [phonetic, setPhonetic] = useState("");
  const [partOfSpeech, setPartOfSpeech] = useState("");
  const [definitionVi, setDefinitionVi] = useState("");
  const [definitionEn, setDefinitionEn] = useState("");
  const [exampleSentence, setExampleSentence] = useState("");
  const [sets, setSets] = useState<FlashcardSetOption[]>([]);
  const [selectedSetId, setSelectedSetId] = useState<string>("");
  const [newSetTitle, setNewSetTitle] = useState("");

  const [isAutofilling, setIsAutofilling] = useState(false);
  const [autofillNotice, setAutofillNotice] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<{ cardId?: string; duplicate?: boolean } | null>(null);
  const [selection, setSelection] = useState<FlashcardSelection | null>(null);
  const [signInUrl, setSignInUrl] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const autofillReqIdRef = useRef(0);
  const autofillAbortRef = useRef<AbortController | null>(null);

  const loadSets = useCallback(async () => {
    try {
      const res = await fetch("/api/flashcards");
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      const loaded: FlashcardSetOption[] = (data.sets ?? []).filter((set: FlashcardSetOption) => set.user_id !== "public");
      setSets(loaded);
      setSelectedSetId((prev) => prev || loaded[0]?.id || "__new__");
    } catch {
      // ignore
    }
  }, []);

  const runAutofill = useCallback(
    async (word: string) => {
      const cleaned = word.trim();
      if (!cleaned) return;
      const reqId = ++autofillReqIdRef.current;
      autofillAbortRef.current?.abort();
      const controller = new AbortController();
      autofillAbortRef.current = controller;
      setIsAutofilling(true);
      setAutofillNotice("");
      setErrorMsg("");
      try {
        let ipa = "";
        let pos = "";
        let meaningVi = "";
        let example = "";
        let serverFailed = false;

        try {
          const res = await fetch("/api/flashcards/autofill", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ word: cleaned }),
            signal: controller.signal,
          });
          if (res.ok) {
            const data = (await res.json().catch(() => ({}))) as {
              ipa?: string;
              partOfSpeech?: string;
              meaningVi?: string;
              example?: string;
            };
            ipa = typeof data.ipa === "string" ? data.ipa.trim() : "";
            pos = typeof data.partOfSpeech === "string" ? data.partOfSpeech.trim() : "";
            meaningVi = typeof data.meaningVi === "string" ? data.meaningVi.trim() : "";
            example = typeof data.example === "string" ? data.example.trim() : "";
          } else {
            serverFailed = true;
          }
        } catch {
          serverFailed = true;
        }

        if (reqId !== autofillReqIdRef.current) return;

        // Only trigger direct browser CORS fallback if server failed, meaning is missing,
        // or a single-word lookup is missing IPA (multi-word phrases normally have no IPA).
        const isSingleWord = !/\s/.test(cleaned);
        if (serverFailed || !meaningVi || (isSingleWord && !ipa)) {
          const direct = await lookupFreeDictionary(cleaned).catch(() => null);
          if (reqId !== autofillReqIdRef.current) return;
          if (direct) {
            if (!ipa && direct.ipa) ipa = direct.ipa.trim();
            if (!pos && direct.partOfSpeech) pos = direct.partOfSpeech.trim();
            if (!meaningVi && direct.meaningVi) meaningVi = direct.meaningVi.trim();
            if (!example && direct.example) example = direct.example.trim();
          }
        }

        if (reqId !== autofillReqIdRef.current) return;

        if (!ipa && !pos && !meaningVi && !example) {
          setAutofillNotice(t("notFoundNotice"));
          return;
        }

        setPhonetic(ipa);
        setPartOfSpeech(pos);
        setDefinitionVi(meaningVi);
        setDefinitionEn("");
        setExampleSentence((prev) => (prev.trim() ? prev : example));
      } catch {
        if (reqId === autofillReqIdRef.current) {
          setAutofillNotice(t("notFoundNotice"));
        }
      } finally {
        if (reqId === autofillReqIdRef.current) {
          setIsAutofilling(false);
        }
      }
    },
    [t]
  );

  const openModalWithTerm = useCallback(
    (initialTerm: string, detail?: FlashcardSelection) => {
      autofillReqIdRef.current += 1;
      autofillAbortRef.current?.abort();
      setIsAutofilling(false);
      const cleaned = initialTerm.trim().slice(0, 100);
      setFloatingBtn(null);
      setTranslatePopover(null);
      setTerm(cleaned);
      setPhonetic(detail?.ipa?.trim() ?? "");
      setPartOfSpeech(detail?.partOfSpeech?.trim() ?? "");
      setDefinitionVi(detail?.meaningVi?.trim() ?? "");
      setDefinitionEn("");
      setExampleSentence(
        (detail?.context || detail?.example || "").slice(0, 500)
      );
      setSelection(detail?.context ? detail : null);
      setSignInUrl("");
      setNewSetTitle("");
      setNotice(null);
      setAutofillNotice("");
      setErrorMsg("");
      setIsOpen(true);
      void loadSets();
      if (detail?.context && authenticated === false) {
        try { sessionStorage.setItem(pendingKey, JSON.stringify({ term: cleaned, ...detail })); } catch {}
        setSignInUrl(`/auth?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      }
    },
    [loadSets, authenticated]
  );

  // Listen for custom event from anywhere in the app (videos, reading, header)
  useEffect(() => {
    const handler = (e: Event) => {
      const custom = e as CustomEvent<PendingFlashcard>;
      openModalWithTerm(custom.detail?.term ?? "", custom.detail);
    };
    window.addEventListener("onielts:add-flashcard", handler);
    return () => window.removeEventListener("onielts:add-flashcard", handler);
  }, [openModalWithTerm]);

  useEffect(() => {
    if (!authenticated) return;
    const timer = window.setTimeout(() => {
      try {
        const raw = sessionStorage.getItem(pendingKey);
        if (!raw) return;
        const pending = JSON.parse(raw) as PendingFlashcard;
        sessionStorage.removeItem(pendingKey);
        if (pending.term) openModalWithTerm(pending.term, pending);
      } catch { /* Browsers can disable storage. */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [authenticated, openModalWithTerm]);

  // Dismiss global translate popover when clicking outside
  useEffect(() => {
    if (!translatePopover) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (translatePopoverRef.current && target && translatePopoverRef.current.contains(target)) {
        return;
      }
      setTranslatePopover(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [translatePopover]);

  function updateFloatingSelection() {
    const range = getTextSelectionRange();
    if (!range) {
      setFloatingBtn(null);
      return;
    }
    const text = range.toString().replace(/\s+/g, " ").trim();
    if (text.length < 2 || text.length > 500 || !/[a-zA-Z]/.test(text)) {
      setFloatingBtn(null);
      return;
    }
    const endpoints = [range.startContainer, range.endContainer].map(
      (node) => node instanceof Element ? node : node.parentElement
    );
    if (endpoints.some((element) =>
      element?.closest("input, textarea, [contenteditable=true], [data-no-flashcard-popup]")
    )) {
      setFloatingBtn(null);
      return;
    }
    const canTranslate = !endpoints.some((element) =>
      element?.closest("[data-disable-translate='true']")
    );
    const canFlashcard = text.length <= 60;
    setFloatingBtn(canTranslate || canFlashcard
      ? { text, position: getSelectionPosition(range, 220), canTranslate, canFlashcard }
      : null);
  }

  const watchesSelection = !isOpen && !translatePopover;
  useTextSelectionChange(updateFloatingSelection, watchesSelection);
  useSelectionViewportChange(() => {
    const range = getTextSelectionRange();
    const position = range ? getSelectionPosition(range, 220) : null;
    setFloatingBtn((previous) => previous && range ? { ...previous, position } : null);
  }, watchesSelection && floatingBtn !== null);

  useEffect(() => {
    if (!floatingBtn && !isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (isOpen) setIsOpen(false);
        else setFloatingBtn(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [floatingBtn, isOpen]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!term.trim() || (!selection && !definitionVi.trim())) {
      setErrorMsg(
        isEn
          ? "Please enter a word and its Vietnamese meaning."
          : "Vui lòng nhập từ vựng và nghĩa tiếng Việt."
      );
      return;
    }
    setIsSaving(true);
    setErrorMsg("");
    try {
      const cleanContext = exampleSentence.split("\n\n— ")[0].trim();
      const pageHeading =
        typeof document !== "undefined"
          ? document.querySelector("main h1, h1")?.textContent?.replace(/\s+/g, " ").trim() ?? ""
          : "";
      const fallbackTitle =
        typeof document !== "undefined"
          ? document.title.replace(/\s*\|\s*Ôn IELTS.*$/i, "").trim()
          : "";
      const inferredSource =
        selection?.source?.trim() ||
        (typeof window !== "undefined" &&
        /^\/(tests|luyen-nghe|videos|dictation|writing|speaking)\b/.test(window.location.pathname)
          ? (pageHeading && pageHeading.length <= 90 ? pageHeading : fallbackTitle).slice(0, 120)
          : "");
      const payload = {
        term: term.trim(),
        phonetic: phonetic.trim(),
        part_of_speech: partOfSpeech.trim(),
        definition_vi: definitionVi.trim(),
        definition_en: definitionEn.trim(),
        example_sentence: cleanContext,
        ...(inferredSource ? { source_ref: inferredSource.slice(0, 200) } : {}),
        ...(selection ? { from_selection: true } : {}),
        set_id: selectedSetId === "__new__" ? undefined : selectedSetId,
        new_set_title: selectedSetId === "__new__" ? newSetTitle.trim() : undefined,
      };
      const res = await fetch("/api/flashcards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        if (res.status === 401 && selection) {
          try { sessionStorage.setItem(pendingKey, JSON.stringify({ term, ...selection, context: exampleSentence })); } catch {}
          setSignInUrl(`/auth?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        }
        setErrorMsg(d.error || (isEn ? "Failed to save flashcard." : "Lưu thất bại"));
        return;
      }
      const data = await res.json().catch(() => ({}));
      setNotice({ cardId: data.duplicate ? undefined : data.card?.id, duplicate: data.duplicate });
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("onielts:flashcard-saved", { detail: data }));
      }
      setIsOpen(false);
    } catch {
      setErrorMsg(isEn ? "Server connection error." : "Lỗi kết nối máy chủ.");
    } finally {
      setIsSaving(false);
    }
  };

  const undoSave = async (cardId: string) => {
    try {
      const res = await fetch("/api/flashcards/review", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId }),
      });
      if (res.ok && (await res.json()).ok) setNotice(null);
      else setErrorMsg(isEn ? "Could not undo the save." : "Chưa thể hoàn tác thao tác lưu.");
    } catch { setErrorMsg(isEn ? "Could not undo the save." : "Chưa thể hoàn tác thao tác lưu."); }
  };

  return (
    <>
      {notice && !isOpen && (
        <div role="status" className="fixed bottom-4 right-4 z-[75] rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          {notice.duplicate ? (isEn ? "Already saved" : "Thẻ đã có") : (isEn ? "Saved" : "Đã lưu")}
          {notice.cardId && <button type="button" className="ml-3 min-h-11 underline" onClick={() => void undoSave(notice.cardId!)}>
            {isEn ? "Undo" : "Hoàn tác"}</button>}
          <button type="button" aria-label={isEn ? "Dismiss" : "Đóng"} className="ml-3 min-h-11 min-w-8" onClick={() => setNotice(null)}>×</button>
          {errorMsg && <p className="text-xs text-red-700 dark:text-red-400">{errorMsg}</p>}
        </div>
      )}
      {floatingBtn?.position && !isOpen && !translatePopover && (
        <div
          data-no-flashcard-popup="true"
          style={{
            top: `${floatingBtn.position.y}px`,
            left: `${floatingBtn.position.x}px`,
            transform: floatingBtn.position.placeBelow ? "translate(-50%, 0)" : "translate(-50%, -100%)",
          }}
          className="fixed z-50 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          {floatingBtn.canTranslate && (
            <button
              type="button"
              id="floating-translate-selection-btn"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (!floatingBtn.position) return;
                window.getSelection()?.removeAllRanges();
                setTranslatePopover({ text: floatingBtn.text, ...floatingBtn.position });
                setFloatingBtn(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-emerald-50 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-300 cursor-pointer"
            >
              <Languages className="h-3.5 w-3.5" />
              {isEn ? "Translate" : "Dịch"}
            </button>
          )}
          {floatingBtn.canFlashcard && (
            <button
              type="button"
              id="floating-save-flashcard-btn"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                window.getSelection()?.removeAllRanges();
                openModalWithTerm(floatingBtn.text);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 cursor-pointer"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              {t("quickAdd")}
            </button>
          )}
        </div>
      )}

      {translatePopover && !isOpen && (
        <SelectionTranslatePopover
          popoverRef={translatePopoverRef}
          text={translatePopover.text}
          position={translatePopover}
          isEn={isEn}
          onClose={() => setTranslatePopover(null)}
          onSaveFlashcard={(translated) =>
            openModalWithTerm(translated.text, {
              ipa: translated.ipa,
              partOfSpeech: translated.partOfSpeech,
              meaningVi: translated.translation,
              example: translated.example,
            })
          }
        />
      )}

      {isOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="flashcard-modal-title"
          data-no-flashcard-popup="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false);
          }}
        >
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="flashcard-modal-title"
                  className="text-lg font-bold text-slate-900 dark:text-white"
                >
                  {t("title")}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t("subtitle")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label={t("cancel")}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("termLabel")}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={term}
                    onChange={(e) => {
                      setTerm(e.target.value);
                      if (autofillNotice) setAutofillNotice("");
                    }}
                    placeholder="e.g. mitigate"
                    required
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isAutofilling || !term.trim()}
                    onClick={() => runAutofill(term)}
                    className="h-auto shrink-0 whitespace-nowrap px-3"
                  >
                    {isAutofilling ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <BookOpen className="h-4 w-4" />
                    )}
                    <span>
                      {isAutofilling ? t("dictFilling") : t("dictFill")}
                    </span>
                  </Button>
                </div>
                {autofillNotice && (
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    {autofillNotice}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t("phoneticLabel")}
                  </label>
                  <input
                    type="text"
                    value={phonetic}
                    onChange={(e) => setPhonetic(e.target.value)}
                    placeholder="/ˈmɪtɪɡeɪt/"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t("posLabel")}
                  </label>
                  <input
                    type="text"
                    value={partOfSpeech}
                    onChange={(e) => setPartOfSpeech(e.target.value)}
                    placeholder="verb / noun"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("defViLabel")}
                </label>
                <input
                  type="text"
                  value={definitionVi}
                  onChange={(e) => setDefinitionVi(e.target.value)}
                  required={!selection}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("exampleLabel")}
                </label>
                <textarea
                  rows={2}
                  value={exampleSentence}
                  onChange={(e) => setExampleSentence(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t("setLabel")}
                </label>
                <select
                  value={selectedSetId}
                  onChange={(e) => setSelectedSetId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  {sets.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                  <option value="__new__">{t("newSetOption")}</option>
                </select>
                {selectedSetId === "__new__" && (
                  <input
                    type="text"
                    value={newSetTitle}
                    onChange={(e) => setNewSetTitle(e.target.value)}
                    placeholder={t("newSetPlaceholder")}
                    required
                    className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                )}
              </div>

              {selection?.source && <p className="text-xs text-slate-600 dark:text-slate-300">{isEn ? "Source" : "Nguồn"} · {selection.source}</p>}
              {signInUrl && <a className="text-sm font-semibold underline" href={signInUrl}>{isEn ? "Sign in to save this selection" : "Đăng nhập để lưu chữ đã chọn"}</a>}
              {errorMsg && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">
                  {errorMsg}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setIsOpen(false)}
                >
                  {t("cancel")}
                </Button>
                <Button type="submit" disabled={isSaving || Boolean(signInUrl)}>
                  {isSaving ? <><Loader2 className="h-4 w-4 animate-spin" />{t("saving")}</> : t("save")}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
