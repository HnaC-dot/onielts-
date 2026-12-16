"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale } from "next-intl";
import {
  BookmarkPlus,
  CheckCircle2,
  Layers,
  RotateCw,
  Trash2,
  Volume2,
} from "lucide-react";
import type { FlashcardItem, FlashcardSet } from "@/lib/types";
import { computeNextSm2 } from "@/lib/srs";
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
  const [reviewQueue, setReviewQueue] = useState<string[]>([]);
  const [reviewIdx, setReviewIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [isGrading, setIsGrading] = useState(false);
  const [actionError, setActionError] = useState("");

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
    setActionError("");
    setReviewMode(true);
  };

  const advanceReview = () => {
    setFlipped(false);
    if (reviewIdx + 1 < reviewQueue.length) {
      setReviewIdx(reviewIdx + 1);
    } else {
      setReviewMode(false);
      setReviewQueue([]);
      setReviewIdx(0);
      setNowMs(Date.now());
    }
  };

  const handleGrade = async (quality: 1 | 3 | 4 | 5) => {
    const card = currentReviewCard;
    if (!card || isGrading) return;
    setActionError("");

    if (isPublicCard(card)) {
      const next = computeNextSm2(card, quality);
      setCards((prev) =>
        prev.map((c) => (c.id === card.id ? { ...c, ...next } : c))
      );
      advanceReview();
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
      advanceReview();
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
            onClick={() => openAddFlashcardModal("")}
          >
            <BookmarkPlus className="h-4 w-4 text-emerald-600" />
            {isEn ? "Add Card" : "Thêm thẻ mới"}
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

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                speakEnglish(currentReviewCard.term);
              }}
              className="mt-3 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-semibold text-emerald-700 shadow-xs hover:bg-emerald-50 dark:bg-slate-900 dark:text-emerald-300 cursor-pointer"
            >
              <Volume2 className="h-3.5 w-3.5" />
              {isEn ? "Pronounce" : "Nghe phát âm"}
            </button>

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
                {isEn ? "Again (1d)" : "Quên (1 ngày)"}
              </Button>
              <Button variant="outline" size="sm" disabled={isGrading} onClick={() => handleGrade(3)}>
                {isEn ? "Hard" : "Khó"}
              </Button>
              <Button variant="secondary" size="sm" disabled={isGrading} onClick={() => handleGrade(4)}>
                {isEn ? "Good" : "Nhớ tốt"}
              </Button>
              <Button size="sm" disabled={isGrading} onClick={() => handleGrade(5)}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                {isEn ? "Easy" : "Rất dễ"}
              </Button>
            </div>
          )}
        </Card>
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
                        <button
                          type="button"
                          onClick={() => handleDelete(card.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 cursor-pointer"
                          aria-label={isEn ? "Delete" : "Xóa thẻ"}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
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
    </div>
  );
}
