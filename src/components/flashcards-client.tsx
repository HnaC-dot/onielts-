"use client";

import React, { useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";
import { useLocale } from "next-intl";
import {
  BookmarkPlus,
  CheckCircle2,
  Download,
  Flame,
  FolderPlus,
  HelpCircle,
  Layers,
  Loader2,
  Pencil,
  RotateCw,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import type { FlashcardItem, FlashcardSet } from "@/lib/types";
import { computeNextSm2 } from "@/lib/srs";
import { buildAnkiCsv } from "@/lib/flashcard-csv";
import {
  buildClozeQuestion,
  checkFlashcardClozeAnswer,
  resolveClozeSrsQuality,
} from "@/lib/flashcard-quiz";
import { speakEnglish } from "@/lib/audio-recorder";
import { openAddFlashcardModal } from "./flashcard-quick-add";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";

function isCardDueForReview(card: FlashcardItem, isPublic: boolean, nowMs: number): boolean {
  if (isPublic || nowMs <= 0) return true;
  if (!card.next_review_at || card.repetitions <= 0) return true;
  const dueAt = Date.parse(card.next_review_at);
  return Number.isNaN(dueAt) || dueAt <= nowMs;
}

export function FlashcardsClient({
  initialSets,
  initialCards,
  serverNowMs = 0,
}: {
  initialSets: FlashcardSet[];
  initialCards: FlashcardItem[];
  serverNowMs?: number;
}) {
  const locale = useLocale();
  const isEn = locale === "en";

  const [sets, setSets] = useState<FlashcardSet[]>(initialSets);
  const [cards, setCards] = useState<FlashcardItem[]>(initialCards);
  const [nowMs, setNowMs] = useState<number>(serverNowMs);
  const [selectedSetId, setSelectedSetId] = useState<string>("all");
  const [reviewMode, setReviewMode] = useState(false);
  const [clozeMode, setClozeMode] = useState(false);
  const [reviewQueue, setReviewQueue] = useState<string[]>([]);
  const [reviewIdx, setReviewIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [clozeInput, setClozeInput] = useState("");
  const [clozeHintShown, setClozeHintShown] = useState(false);
  const [clozeChecked, setClozeChecked] = useState<{
    isCorrect: boolean;
    quality: 1 | 3 | 4;
  } | null>(null);
  const [clozeScore, setClozeScore] = useState({ correct: 0, total: 0 });
  const [isGrading, setIsGrading] = useState(false);
  const [actionError, setActionError] = useState("");
  const [editingCard, setEditingCard] = useState<FlashcardItem | null>(null);
  const [editTerm, setEditTerm] = useState("");
  const [editPhonetic, setEditPhonetic] = useState("");
  const [editPos, setEditPos] = useState("");
  const [editDefVi, setEditDefVi] = useState("");
  const [editExample, setEditExample] = useState("");
  const [editSetId, setEditSetId] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [setModalMode, setSetModalMode] = useState<"create" | "rename" | null>(null);
  const [setTitleDraft, setSetTitleDraft] = useState("");
  const [savingSet, setSavingSet] = useState(false);
  const [confirmDeleteSet, setConfirmDeleteSet] = useState<FlashcardSet | null>(null);
  const [deletingSet, setDeletingSet] = useState(false);

  const userOwnedSets = useMemo(
    () => sets.filter((s) => s.user_id !== "public"),
    [sets]
  );

  const activeSet = useMemo(
    () => (selectedSetId === "all" ? null : sets.find((s) => s.id === selectedSetId) ?? null),
    [sets, selectedSetId]
  );
  const activeSetIsEditable = Boolean(activeSet && activeSet.user_id !== "public");

  const publicSetIds = useMemo(
    () => new Set(sets.filter((s) => s.user_id === "public").map((s) => s.id)),
    [sets]
  );

  const isPublicCard = useCallback(
    (card: FlashcardItem) => card.user_id === "public" || publicSetIds.has(card.set_id),
    [publicSetIds]
  );

  const visibleCards = useMemo(
    () =>
      selectedSetId === "all"
        ? cards
        : cards.filter((c) => c.set_id === selectedSetId),
    [cards, selectedSetId]
  );

  const dueCards = useMemo(() => {
    const due = visibleCards.filter((card) =>
      isCardDueForReview(card, isPublicCard(card), nowMs)
    );
    return [...due].sort((a, b) => {
      const aTime = Date.parse(a.next_review_at || "") || 0;
      const bTime = Date.parse(b.next_review_at || "") || 0;
      return aTime - bTime;
    });
  }, [visibleCards, isPublicCard, nowMs]);

  const cardsById = useMemo(
    () => new Map(cards.map((card) => [card.id, card])),
    [cards]
  );

  const refreshCards = useCallback(async () => {
    try {
      const res = await fetch("/api/flashcards");
      if (res.ok) {
        const d = await res.json().catch(() => ({}));
        setSets(d.sets ?? []);
        setCards(d.cards ?? []);
        setNowMs(Date.now());
        setActionError("");
      }
    } catch {
      setActionError(
        isEn
          ? "Could not refresh flashcards. Please try again."
          : "Không thể tải lại danh sách thẻ. Vui lòng thử lại."
      );
    }
  }, [isEn]);

  useEffect(() => {
    const onSaved = () => {
      void refreshCards();
    };
    window.addEventListener("onielts:flashcard-saved", onSaved);
    return () => window.removeEventListener("onielts:flashcard-saved", onSaved);
  }, [refreshCards]);

  const currentReviewCard = useMemo(() => {
    const id = reviewQueue[reviewIdx];
    return id ? cardsById.get(id) : undefined;
  }, [reviewQueue, reviewIdx, cardsById]);

  const startOrExitReview = () => {
    if (reviewMode) {
      setReviewMode(false);
      setReviewQueue([]);
      setReviewIdx(0);
      setFlipped(false);
      setActionError("");
      return;
    }
    const now = Date.now();
    setNowMs(now);
    const dueNow = visibleCards
      .filter((card) => isCardDueForReview(card, isPublicCard(card), now))
      .sort((a, b) => (Date.parse(a.next_review_at || "") || 0) - (Date.parse(b.next_review_at || "") || 0));
    const queue = (dueNow.length > 0 ? dueNow : visibleCards).map((card) => card.id);
    if (queue.length === 0) return;
    setReviewQueue(queue);
    setReviewIdx(0);
    setFlipped(false);
    setClozeMode(false);
    setClozeChecked(null);
    setActionError("");
    setReviewMode(true);
  };

  const startOrExitClozeQuiz = () => {
    if (clozeMode) {
      setClozeMode(false);
      setReviewQueue([]);
      setReviewIdx(0);
      setClozeChecked(null);
      setClozeInput("");
      return;
    }
    const now = Date.now();
    setNowMs(now);
    const dueNow = visibleCards.filter((card) =>
      isCardDueForReview(card, isPublicCard(card), now)
    );
    const pool = dueNow.length > 0 ? dueNow : visibleCards;
    const queue = pool.slice(0, 10).map((card) => card.id);
    if (queue.length === 0) return;
    setReviewMode(false);
    setReviewQueue(queue);
    setReviewIdx(0);
    setClozeInput("");
    setClozeHintShown(false);
    setClozeChecked(null);
    setClozeScore({ correct: 0, total: 0 });
    setActionError("");
    setClozeMode(true);
  };

  const advanceReview = () => {
    setFlipped(false);
    setClozeInput("");
    setClozeHintShown(false);
    setClozeChecked(null);
    if (reviewIdx + 1 < reviewQueue.length) {
      setReviewIdx(reviewIdx + 1);
    } else {
      setReviewMode(false);
      setClozeMode(false);
      setReviewQueue([]);
      setReviewIdx(0);
      setNowMs(Date.now());
    }
  };

  const handleGrade = async (quality: 1 | 3 | 4 | 5, shouldAdvance = true) => {
    const card = currentReviewCard;
    if (!card || isGrading) return;
    setActionError("");

    if (isPublicCard(card)) {
      const next = computeNextSm2(card, quality);
      setCards((prev) =>
        prev.map((c) => (c.id === card.id ? { ...c, ...next } : c))
      );
      if (shouldAdvance) advanceReview();
      return;
    }

    setIsGrading(true);
    try {
      const res = await fetch("/api/flashcards/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId: card.id, quality }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(
          data.error ||
            (isEn
              ? "Could not save review progress."
              : "Không thể lưu kết quả ôn tập. Vui lòng thử lại.")
        );
        return;
      }
      if (data.card) {
        setCards((prev) => prev.map((c) => (c.id === card.id ? data.card : c)));
      }
      if (shouldAdvance) advanceReview();
    } catch {
      setActionError(
        isEn
          ? "Network error while saving review."
          : "Lỗi kết nối máy chủ khi lưu tiến độ ôn thẻ."
      );
    } finally {
      setIsGrading(false);
    }
  };

  const handleCheckCloze = async (e: React.FormEvent) => {
    e.preventDefault();
    const card = currentReviewCard;
    if (!card || clozeChecked || isGrading) return;
    const isCorrect = checkFlashcardClozeAnswer(card.term, clozeInput);
    const quality = resolveClozeSrsQuality(isCorrect, clozeHintShown);
    setClozeChecked({ isCorrect, quality });
    setClozeScore((prev) => ({
      correct: prev.correct + (isCorrect ? 1 : 0),
      total: prev.total + 1,
    }));
    await handleGrade(quality, false);
  };

  const handleDelete = async (cardId: string) => {
    const target = cardsById.get(cardId);
    if (!target || isPublicCard(target)) return;
    setActionError("");
    try {
      const res = await fetch("/api/flashcards/review", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        setActionError(
          data.error ||
            (isEn ? "Could not delete flashcard." : "Không thể xóa thẻ lúc này.")
        );
        return;
      }
      setCards((prev) => prev.filter((c) => c.id !== cardId));
      setReviewQueue((prev) => prev.filter((id) => id !== cardId));
    } catch {
      setActionError(
        isEn
          ? "Network error while deleting flashcard."
          : "Lỗi kết nối máy chủ khi xóa thẻ."
      );
    }
  };

  const openEditModal = (card: FlashcardItem) => {
    if (isPublicCard(card)) return;
    setActionError("");
    setEditingCard(card);
    setEditTerm(card.term);
    setEditPhonetic(card.phonetic || "");
    setEditPos(card.part_of_speech || "");
    setEditDefVi(card.definition_vi || "");
    setEditExample(card.example_sentence || "");
    setEditSetId(card.set_id);
  };

  const handleSaveCardEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCard || savingEdit) return;
    const cleanTerm = editTerm.trim();
    const cleanDef = editDefVi.trim();
    if (!cleanTerm || !cleanDef) {
      setActionError(
        isEn
          ? "Please enter both the term and Vietnamese meaning."
          : "Vui lòng nhập đầy đủ từ vựng và nghĩa tiếng Việt."
      );
      return;
    }
    setSavingEdit(true);
    setActionError("");
    try {
      const res = await fetch(`/api/flashcards/${encodeURIComponent(editingCard.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: cleanTerm,
          phonetic: editPhonetic.trim(),
          part_of_speech: editPos.trim(),
          definition_vi: cleanDef,
          example_sentence: editExample.trim(),
          ...(editSetId && editSetId !== editingCard.set_id ? { set_id: editSetId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.card) {
        setActionError(
          data.error ||
            (isEn ? "Could not update flashcard." : "Không thể cập nhật thẻ lúc này.")
        );
        return;
      }
      setCards((prev) => prev.map((c) => (c.id === editingCard.id ? data.card : c)));
      setEditingCard(null);
    } catch {
      setActionError(
        isEn
          ? "Network error while updating flashcard."
          : "Lỗi kết nối máy chủ khi cập nhật thẻ."
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSubmitSetModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setModalMode || savingSet) return;
    const cleanTitle = setTitleDraft.trim();
    if (!cleanTitle) return;

    setSavingSet(true);
    setActionError("");
    try {
      const isCreate = setModalMode === "create";
      const res = await fetch("/api/flashcards/sets", {
        method: isCreate ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isCreate
            ? { title: cleanTitle }
            : { setId: activeSet?.id, title: cleanTitle }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.set) {
        setActionError(
          data.error ||
            (isEn ? "Could not save deck." : "Không thể lưu bộ thẻ lúc này.")
        );
        return;
      }
      if (isCreate) {
        setSets((prev) => [data.set, ...prev]);
        setSelectedSetId(data.set.id);
        setReviewMode(false);
        setReviewQueue([]);
      } else {
        setSets((prev) => prev.map((s) => (s.id === data.set.id ? data.set : s)));
      }
      setSetModalMode(null);
      setSetTitleDraft("");
    } catch {
      setActionError(
        isEn
          ? "Network error while saving deck."
          : "Lỗi kết nối máy chủ khi lưu bộ thẻ."
      );
    } finally {
      setSavingSet(false);
    }
  };

  const handleConfirmDeleteSet = async () => {
    if (!confirmDeleteSet || deletingSet) return;
    setDeletingSet(true);
    setActionError("");
    try {
      const res = await fetch("/api/flashcards/sets", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setId: confirmDeleteSet.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        setActionError(
          data.error ||
            (isEn ? "Could not delete deck." : "Không thể xóa bộ thẻ lúc này.")
        );
        return;
      }
      const deletedId = confirmDeleteSet.id;
      setSets((prev) => prev.filter((s) => s.id !== deletedId));
      setCards((prev) => prev.filter((c) => c.set_id !== deletedId));
      if (selectedSetId === deletedId) {
        setSelectedSetId("all");
      }
      setReviewMode(false);
      setReviewQueue([]);
      setConfirmDeleteSet(null);
    } catch {
      setActionError(
        isEn
          ? "Network error while deleting deck."
          : "Lỗi kết nối máy chủ khi xóa bộ thẻ."
      );
    } finally {
      setDeletingSet(false);
    }
  };

  const handleExportAnkiCsv = () => {
    if (visibleCards.length === 0 || typeof window === "undefined") return;
    const deckNamesById = new Map(sets.map((s) => [s.id, s.title]));
    const csv = buildAnkiCsv(visibleCards, deckNamesById);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const slug = (activeSet?.title ?? "all")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "deck";
    const link = document.createElement("a");
    link.href = url;
    link.download = `onielts-flashcards-${slug}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const onReviewKey = useEffectEvent((e: KeyboardEvent) => {
    if (!reviewMode || !currentReviewCard || editingCard || setModalMode || confirmDeleteSet) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const active = document.activeElement as HTMLElement | null;
    if (
      active &&
      (active.tagName === "INPUT" ||
        active.tagName === "TEXTAREA" ||
        active.tagName === "SELECT" ||
        active.isContentEditable)
    ) {
      return;
    }

    const key = e.key.toLowerCase();
    if (e.code === "Space" || key === " ") {
      e.preventDefault();
      setFlipped((f) => !f);
      return;
    }
    if (key === "a") {
      e.preventDefault();
      speakEnglish(currentReviewCard.term, "en-GB");
      return;
    }
    if (!flipped || isGrading) return;
    if (key === "1") {
      e.preventDefault();
      void handleGrade(1);
    } else if (key === "2") {
      e.preventDefault();
      void handleGrade(3);
    } else if (key === "3") {
      e.preventDefault();
      void handleGrade(4);
    } else if (key === "4") {
      e.preventDefault();
      void handleGrade(5);
    }
  });

  useEffect(() => {
    if (!reviewMode || typeof window === "undefined") return;
    const handler = (e: KeyboardEvent) => onReviewKey(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [reviewMode]);

  const reviewCountLabel = dueCards.length > 0 ? dueCards.length : visibleCards.length;

  return (
    <div className="space-y-6">
      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {actionError}
        </div>
      )}
      {/* Due Cards Streak Nudge Banner */}
      {dueCards.length > 0 && !reviewMode && !clozeMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50/90 via-white to-emerald-50/60 px-4 py-3 text-xs dark:border-amber-900/70 dark:from-amber-950/30 dark:via-slate-900 dark:to-emerald-950/20">
          <div className="flex items-center gap-2.5">
            <Flame className="h-5 w-5 shrink-0 text-amber-500" />
            <div>
              <p className="font-bold text-slate-900 dark:text-white">
                {isEn
                  ? `${dueCards.length} flashcards due today — keep your study streak alive!`
                  : `Có ${dueCards.length} thẻ đến hạn ôn hôm nay — giữ vững chuỗi Streak!`}
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                {isEn
                  ? "Take a 3-minute fill-in-the-blank Cloze Quiz to lock in context & US/UK pronunciation."
                  : "Làm nhanh Quiz điền từ trong ngữ cảnh (3 phút) kèm phát âm UK/US để nhớ sâu hơn gấp đôi."}
              </p>
            </div>
          </div>
          <Button type="button" size="sm" onClick={startOrExitClozeQuiz}>
            <Sparkles className="h-3.5 w-3.5" />
            {isEn ? "3-Min Cloze Quiz" : "Quiz điền từ 3 phút"}
          </Button>
        </div>
      )}

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedSetId("all");
              setReviewMode(false);
              setReviewQueue([]);
            }}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
              selectedSetId === "all"
                ? "bg-emerald-600 text-white"
                : "border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            }`}
          >
            {isEn ? `All Cards (${cards.length})` : `Tất cả thẻ (${cards.length})`}
          </button>
          {sets.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSelectedSetId(s.id);
                setReviewMode(false);
                setReviewQueue([]);
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
                selectedSetId === s.id
                  ? "bg-emerald-600 text-white"
                  : "border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {s.title}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setActionError("");
              setSetTitleDraft("");
              setSetModalMode("create");
            }}
          >
            <FolderPlus className="h-4 w-4 text-emerald-600" />
            {isEn ? "New Deck" : "Tạo bộ thẻ"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => openAddFlashcardModal("")}
          >
            <BookmarkPlus className="h-4 w-4 text-emerald-600" />
            {isEn ? "Add Card" : "Thêm thẻ mới"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={visibleCards.length === 0}
            onClick={handleExportAnkiCsv}
            title={
              isEn
                ? "Export current cards to UTF-8 CSV (Anki / Excel compatible)"
                : "Xuất bộ thẻ hiện tại ra file CSV UTF-8 (dùng được cho Anki & Excel)"
            }
          >
            <Download className="h-4 w-4 text-emerald-600" />
            {isEn ? "Export CSV" : "Xuất CSV (Anki)"}
          </Button>
          <Button
            type="button"
            variant={clozeMode ? "default" : "outline"}
            size="sm"
            disabled={visibleCards.length === 0}
            onClick={startOrExitClozeQuiz}
          >
            <Sparkles className="h-4 w-4" />
            {clozeMode
              ? isEn
                ? "Exit Cloze Quiz"
                : "Thoát Quiz điền từ"
              : isEn
              ? "Cloze Quiz"
              : "Quiz điền từ"}
          </Button>
          <Button
            type="button"
            id="start-srs-review-btn"
            size="sm"
            disabled={visibleCards.length === 0}
            onClick={startOrExitReview}
          >
            <Layers className="h-4 w-4" />
            {reviewMode
              ? isEn
                ? "Exit Review"
                : "Thoát chế độ ôn"
              : dueCards.length > 0 && dueCards.length < visibleCards.length
              ? isEn
                ? `Study Due Cards (${reviewCountLabel})`
                : `Ôn thẻ đến hạn (${reviewCountLabel})`
              : isEn
              ? `Study Spaced Repetition (${reviewCountLabel})`
              : `Ôn tập lặp lại ngắt quãng (${reviewCountLabel})`}
          </Button>
        </div>
      </div>

      {/* Selected Deck Management Strip (Rename / Delete user-owned deck) */}
      {activeSet && activeSetIsEditable && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-900 dark:text-white">
              {activeSet.title}
            </span>
            <Badge variant="secondary">
              {visibleCards.length} {isEn ? "cards" : "thẻ"}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActionError("");
                setSetTitleDraft(activeSet.title);
                setSetModalMode("rename");
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              {isEn ? "Rename Deck" : "Đổi tên bộ"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteSet(activeSet)}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {isEn ? "Delete Deck" : "Xóa bộ"}
            </button>
          </div>
        </div>
      )}

      {/* SM-2 SPACED REPETITION FLIP CARD ARENA */}
      {reviewMode && currentReviewCard ? (
        <Card className="mx-auto max-w-2xl p-6 sm:p-8 text-center space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <Badge>
              SM-2 · {reviewIdx + 1} / {reviewQueue.length}
            </Badge>
            <span>
              {isPublicCard(currentReviewCard)
                ? isEn
                  ? "Public deck · local practice"
                  : "Bộ mẫu · luyện tập tại chỗ"
                : `${isEn ? "Interval" : "Chu kỳ"}: ${currentReviewCard.interval_days}d · EF ${currentReviewCard.ease_factor}`}
            </span>
          </div>

          <div
            onClick={() => setFlipped((f) => !f)}
            className="min-h-[220px] flex flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50/40 p-6 transition hover:bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30 cursor-pointer"
          >
            <p className="break-words text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              {currentReviewCard.term}
            </p>
            <p className="mt-1 text-sm font-mono text-emerald-700 dark:text-emerald-400">
              {currentReviewCard.phonetic}{" "}
              {currentReviewCard.part_of_speech && `(${currentReviewCard.part_of_speech})`}
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  speakEnglish(currentReviewCard.term, "en-GB");
                }}
                className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-semibold text-emerald-700 shadow-xs hover:bg-emerald-50 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" />
                UK
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  speakEnglish(currentReviewCard.term, "en-US");
                }}
                className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-semibold text-sky-700 shadow-xs hover:bg-sky-50 dark:bg-slate-900 dark:text-sky-300 cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" />
                US
              </button>
            </div>

            {flipped ? (
              <div className="mt-5 border-t border-emerald-200 pt-4 text-sm space-y-2 dark:border-emerald-800">
                <p className="font-bold text-slate-900 dark:text-white">
                  {currentReviewCard.definition_vi}
                </p>
                {currentReviewCard.example_sentence && (
                  <p className="text-xs italic text-slate-600 dark:text-slate-300">
                    “{currentReviewCard.example_sentence}”
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-6 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <RotateCw className="h-3.5 w-3.5" />
                {isEn ? "Tap card to reveal Vietnamese meaning & example" : "Nhấn vào thẻ để lật xem nghĩa tiếng Việt & ví dụ"}
              </p>
            )}
          </div>

          {flipped && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Button variant="destructive" size="sm" disabled={isGrading} onClick={() => handleGrade(1)}>
                <span>{isEn ? "Again (1d)" : "Quên (1 ngày)"}</span>
                <kbd className="hidden sm:inline rounded bg-black/15 px-1.5 py-0.5 text-[10px] font-mono">1</kbd>
              </Button>
              <Button variant="outline" size="sm" disabled={isGrading} onClick={() => handleGrade(3)}>
                <span>{isEn ? "Hard" : "Khó"}</span>
                <kbd className="hidden sm:inline rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-mono dark:bg-slate-800">2</kbd>
              </Button>
              <Button variant="secondary" size="sm" disabled={isGrading} onClick={() => handleGrade(4)}>
                <span>{isEn ? "Good" : "Nhớ tốt"}</span>
                <kbd className="hidden sm:inline rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-mono dark:bg-slate-800">3</kbd>
              </Button>
              <Button size="sm" disabled={isGrading} onClick={() => handleGrade(5)}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{isEn ? "Easy" : "Rất dễ"}</span>
                <kbd className="hidden sm:inline rounded bg-black/15 px-1.5 py-0.5 text-[10px] font-mono">4</kbd>
              </Button>
            </div>
          )}

          <p className="hidden sm:block text-[11px] text-slate-400">
            {isEn
              ? "Shortcuts: Space to flip · A to play audio · 1–4 to rate"
              : "Phím tắt: Space lật thẻ · A nghe phát âm · 1–4 đánh giá độ nhớ"}
          </p>
        </Card>
      ) : clozeMode && currentReviewCard ? (
        (() => {
          const cloze = buildClozeQuestion(currentReviewCard);
          return (
            <Card className="mx-auto max-w-2xl p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <Badge className="gap-1">
                  <Sparkles className="h-3 w-3" />
                  {isEn ? "Cloze Quiz" : "Quiz điền từ"} · {reviewIdx + 1} / {reviewQueue.length}
                </Badge>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {isEn ? "Score" : "Đúng"}: {clozeScore.correct}/{clozeScore.total}
                </span>
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                {cloze.maskedSentence ? (
                  <p className="text-base font-bold leading-relaxed text-slate-900 dark:text-white">
                    “{cloze.maskedSentence}”
                  </p>
                ) : (
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    {isEn
                      ? "Type the English vocabulary word matching this meaning:"
                      : "Gõ từ tiếng Anh tương ứng với nghĩa bên dưới:"}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-emerald-800 dark:text-emerald-300">
                    {cloze.definitionVi}
                  </span>
                  {cloze.partOfSpeech && (
                    <Badge variant="secondary">{cloze.partOfSpeech}</Badge>
                  )}
                  {cloze.phonetic && (
                    <span className="font-mono text-slate-500">{cloze.phonetic}</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => speakEnglish(currentReviewCard.term, "en-GB")}
                    className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-emerald-700 shadow-2xs hover:bg-emerald-50 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    UK
                  </button>
                  <button
                    type="button"
                    onClick={() => speakEnglish(currentReviewCard.term, "en-US")}
                    className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-sky-700 shadow-2xs hover:bg-sky-50 dark:bg-slate-900 dark:text-sky-300 cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    US
                  </button>
                  {!clozeHintShown && !clozeChecked && (
                    <button
                      type="button"
                      onClick={() => setClozeHintShown(true)}
                      className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 cursor-pointer"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      {isEn ? "Letter hint" : "Gợi ý chữ cái"}
                    </button>
                  )}
                </div>

                {clozeHintShown && !clozeChecked && (
                  <p className="font-mono text-sm font-bold tracking-wider text-amber-700 dark:text-amber-300">
                    {cloze.maskHint}
                  </p>
                )}
              </div>

              <form onSubmit={handleCheckCloze} className="space-y-3">
                <input
                  type="text"
                  value={clozeInput}
                  disabled={Boolean(clozeChecked)}
                  onChange={(e) => setClozeInput(e.target.value)}
                  placeholder={
                    isEn ? "Type the missing English word..." : "Gõ từ tiếng Anh còn thiếu..."
                  }
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />

                {!clozeChecked ? (
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={advanceReview}>
                      {isEn ? "Skip" : "Bỏ qua"}
                    </Button>
                    <Button type="submit" size="sm" disabled={!clozeInput.trim() || isGrading}>
                      {isEn ? "Check & update SRS" : "Kiểm tra & lưu SRS"}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div
                      className={`rounded-xl border p-3.5 text-xs ${
                        clozeChecked.isCorrect
                          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                          : "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
                      }`}
                    >
                      <p className="font-bold">
                        {clozeChecked.isCorrect
                          ? isEn
                            ? "Correct! SRS review interval updated."
                            : "Chính xác! Đã tự động cập nhật lịch ôn SRS."
                          : isEn
                          ? `Not quite — correct word: "${currentReviewCard.term}"`
                          : `Chưa đúng — đáp án là "${currentReviewCard.term}" (đặt lại nhắc ôn sau 1 ngày).`}
                      </p>
                      {currentReviewCard.example_sentence && (
                        <p className="mt-1 italic opacity-90">
                          “{currentReviewCard.example_sentence}”
                        </p>
                      )}
                    </div>
                    <div className="flex justify-end">
                      <Button type="button" size="sm" onClick={advanceReview}>
                        {reviewIdx + 1 < reviewQueue.length
                          ? isEn
                            ? "Next card →"
                            : "Thẻ tiếp theo →"
                          : isEn
                          ? "Finish Quiz"
                          : "Hoàn thành Quiz"}
                      </Button>
                    </div>
                  </div>
                )}
              </form>
            </Card>
          );
        })()
      ) : visibleCards.length === 0 ? (
        <Card className="p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {isEn
              ? "No flashcards in this deck yet."
              : "Chưa có thẻ từ vựng nào trong bộ này."}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isEn
              ? "Add your first IELTS vocabulary card or highlight any English word while practicing."
              : "Hãy thêm thẻ từ vựng đầu tiên hoặc bôi đen bất kỳ từ tiếng Anh nào trong lúc làm bài."}
          </p>
          <div className="pt-1">
            <Button type="button" size="sm" onClick={() => openAddFlashcardModal("")}>
              <BookmarkPlus className="h-4 w-4" />
              {isEn ? "Add Card" : "Thêm thẻ mới"}
            </Button>
          </div>
        </Card>
      ) : (
        /* Card Grid */
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleCards.map((card) => {
            const cardIsPublic = isPublicCard(card);
            return (
              <Card key={card.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                        {card.term}
                      </h2>
                      <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                        {card.phonetic} {card.part_of_speech && `· ${card.part_of_speech}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => speakEnglish(card.term)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800 cursor-pointer"
                        aria-label={isEn ? "Listen" : "Nghe phát âm"}
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                      {!cardIsPublic && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(card)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/30 cursor-pointer"
                            aria-label={isEn ? "Edit card" : "Sửa thẻ"}
                            title={isEn ? "Edit card" : "Sửa thẻ"}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(card.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 cursor-pointer"
                            aria-label={isEn ? "Delete" : "Xóa thẻ"}
                            title={isEn ? "Delete" : "Xóa thẻ"}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
                    {card.definition_vi}
                  </p>
                  {card.example_sentence && (
                    <p className="mt-2 rounded-xl bg-slate-50 p-2.5 text-xs italic text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                      “{card.example_sentence}”
                    </p>
                  )}
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800">
                  <span>
                    {cardIsPublic
                      ? isEn
                        ? "Sample deck"
                        : "Bộ thẻ mẫu"
                      : isEn
                      ? `Next review: ${card.interval_days}d`
                      : `Ôn lại sau: ${card.interval_days} ngày`}
                  </span>
                  <span>
                    {isEn ? `Reps: ${card.repetitions}` : `Lần lặp: ${card.repetitions}`}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Edit Flashcard Modal */}
      {editingCard && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-flashcard-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => !savingEdit && setEditingCard(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
              <h2 id="edit-flashcard-title" className="text-base font-bold text-slate-900 dark:text-white">
                {isEn ? "Edit Flashcard" : "Chỉnh sửa thẻ Flashcard"}
              </h2>
              <button
                type="button"
                onClick={() => setEditingCard(null)}
                aria-label={isEn ? "Close" : "Đóng"}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCardEdit} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isEn ? "Term *" : "Từ vựng *"}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={editTerm}
                  onChange={(e) => setEditTerm(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    IPA
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={editPhonetic}
                    onChange={(e) => setEditPhonetic(e.target.value)}
                    placeholder="/.../"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isEn ? "Part of speech" : "Từ loại"}
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={editPos}
                    onChange={(e) => setEditPos(e.target.value)}
                    placeholder="noun / verb / adj"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isEn ? "Vietnamese meaning *" : "Nghĩa tiếng Việt *"}
                </label>
                <input
                  type="text"
                  required
                  maxLength={400}
                  value={editDefVi}
                  onChange={(e) => setEditDefVi(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isEn ? "Example sentence" : "Câu ví dụ"}
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={editExample}
                  onChange={(e) => setEditExample(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              {userOwnedSets.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isEn ? "Deck" : "Bộ thẻ"}
                  </label>
                  <select
                    value={editSetId}
                    onChange={(e) => setEditSetId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {userOwnedSets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingCard(null)}>
                  {isEn ? "Cancel" : "Hủy"}
                </Button>
                <Button type="submit" disabled={savingEdit}>
                  {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isEn ? "Save Changes" : "Lưu thay đổi"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Rename Deck Modal */}
      {setModalMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="deck-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => !savingSet && setSetModalMode(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 id="deck-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
                {setModalMode === "create"
                  ? isEn
                    ? "Create Flashcard Deck"
                    : "Tạo bộ thẻ mới"
                  : isEn
                  ? "Rename Flashcard Deck"
                  : "Đổi tên bộ thẻ"}
              </h2>
              <button
                type="button"
                onClick={() => setSetModalMode(null)}
                aria-label={isEn ? "Close" : "Đóng"}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitSetModal} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isEn ? "Deck name *" : "Tên bộ thẻ *"}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={setTitleDraft}
                  onChange={(e) => setSetTitleDraft(e.target.value)}
                  placeholder={isEn ? "e.g., Reading Passage 1 Vocabulary" : "VD: Từ vựng IELTS Reading Cam 21"}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setSetModalMode(null)}>
                  {isEn ? "Cancel" : "Hủy"}
                </Button>
                <Button type="submit" disabled={savingSet || !setTitleDraft.trim()}>
                  {savingSet && <Loader2 className="h-4 w-4 animate-spin" />}
                  {setModalMode === "create"
                    ? isEn
                      ? "Create Deck"
                      : "Tạo bộ thẻ"
                    : isEn
                    ? "Save Name"
                    : "Lưu tên mới"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Deck Modal */}
      {confirmDeleteSet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-deck-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => !deletingSet && setConfirmDeleteSet(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="delete-deck-title" className="text-base font-bold text-slate-900 dark:text-white">
              {isEn ? "Delete this flashcard deck?" : "Xóa bộ thẻ Flashcard này?"}
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {isEn
                ? `Deck "${confirmDeleteSet.title}" and all ${cards.filter((c) => c.set_id === confirmDeleteSet.id).length} cards inside it will be permanently deleted.`
                : `Bộ thẻ "${confirmDeleteSet.title}" cùng toàn bộ ${cards.filter((c) => c.set_id === confirmDeleteSet.id).length} thẻ bên trong sẽ bị xóa vĩnh viễn.`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setConfirmDeleteSet(null)}>
                {isEn ? "Cancel" : "Hủy"}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={deletingSet}
                onClick={() => void handleConfirmDeleteSet()}
              >
                {deletingSet && <Loader2 className="h-4 w-4 animate-spin" />}
                {isEn ? "Delete Deck" : "Xóa vĩnh viễn"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
