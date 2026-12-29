"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Check, ChevronLeft, ChevronRight, Headphones, MapPin, X } from "lucide-react";
import { condenseReviewExplanation, parseStructuredExplanation } from "@/lib/exam-evidence";
import { getReviewExplanation } from "@/lib/review-explanation";
import type { QuestionGradeDetail } from "@/lib/test-grader";
import { ExplanationMarkdown, renderExplanationInline } from "./explanation-markdown";

export interface ExplanationDrawerProps {
  detail: QuestionGradeDetail | null;
  allDetails: QuestionGradeDetail[];
  isEn: boolean;
  onClose: () => void;
  onSelectDetail: (detail: QuestionGradeDetail) => void;
  onLocateEvidence?: (detail: QuestionGradeDetail) => void;
  onSyncReadingEvidence?: (detail: QuestionGradeDetail) => void;
  onListenEvidence?: (
    detail: QuestionGradeDetail,
    evidence: NonNullable<QuestionGradeDetail["evidence"]>[number]
  ) => void;
  matchedEvidenceQuestionIds?: Set<string>;
  desktopWidthPercent?: number;
  focusMode?: boolean;
  standalone?: boolean;
}

export function ExplanationDrawer({
  detail,
  allDetails,
  isEn,
  onClose,
  onSelectDetail,
  onLocateEvidence,
  onSyncReadingEvidence,
  onListenEvidence,
  matchedEvidenceQuestionIds,
  desktopWidthPercent,
  focusMode = false,
  standalone = false,
}: ExplanationDrawerProps) {
  const [langOverride, setLangOverride] = useState<"vi" | "en" | null>(null);
  const currentIndex = detail
    ? allDetails.findIndex((item) => item.questionId === detail.questionId)
    : -1;
  const prevDetail = currentIndex > 0 ? allDetails[currentIndex - 1] : null;
  const nextDetail =
    currentIndex >= 0 && currentIndex < allDetails.length - 1
      ? allDetails[currentIndex + 1]
      : null;

  useEffect(() => {
    if (!detail) return;
    const isOverlay = window.innerWidth < 1024;
    const prevOverflow = document.body.style.overflow;
    if (isOverlay) {
      document.body.style.overflow = "hidden";
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditingField = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
      );
      if (event.key === "Escape") {
        // Yield to a higher modal (e.g. GlobalFlashcardModal) if one is currently open
        if (document.querySelector('[aria-modal="true"]')) return;
        event.preventDefault();
        onClose();
      } else if (!isEditingField && event.key === "ArrowLeft" && prevDetail) {
        event.preventDefault();
        onSelectDetail(prevDetail);
      } else if (!isEditingField && event.key === "ArrowRight" && nextDetail) {
        event.preventDefault();
        onSelectDetail(nextDetail);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      if (isOverlay) {
        document.body.style.overflow = prevOverflow;
      }
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [detail, prevDetail, nextDetail, onClose, onSelectDetail]);

  useEffect(() => {
    if (!detail || detail.sectionId || !onSyncReadingEvidence) return;
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      onSyncReadingEvidence(detail);
    }
    // Sync only when active question changes so we don't re-scroll on unrelated re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.questionId]);

  if (!detail) return null;

  const isListening = Boolean(detail.sectionId);
  const hasViExplanation = Boolean(detail.explanation_vi?.trim());
  const hasEnExplanation = Boolean(detail.explanation_en?.trim());
  const hasBilingualExplanation = hasViExplanation && hasEnExplanation;
  const explainEn = langOverride ? langOverride === "en" : isEn;
  const rawExplanation = getReviewExplanation(detail.explanation_vi, detail.explanation_en, explainEn);
  const activeLang = explainEn && hasEnExplanation ? "en" : "vi";

  const hasInlineMatch = Boolean(matchedEvidenceQuestionIds?.has(detail.questionId));
  const readingExplanation =
    !isListening && rawExplanation
      ? condenseReviewExplanation(rawExplanation, hasInlineMatch)
      : "";
  const structuredReading = !isListening && readingExplanation
    ? parseStructuredExplanation(readingExplanation)
    : null;

  const answerText = detail.acceptedAnswers.join(" / ");
  const userAnswerText = detail.userAnswer?.trim()
    ? detail.userAnswer
    : isEn
    ? "Unanswered"
    : "Bỏ trống";

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end justify-end bg-slate-950/40 backdrop-blur-[1px] lg:pointer-events-none lg:items-stretch lg:bg-transparent lg:backdrop-blur-none ${
        focusMode || standalone ? "" : "lg:top-16"
      }`}
      role="dialog"
      aria-modal="false"
      aria-labelledby="explanation-drawer-title"
      onClick={() => {
        if (window.innerWidth < 1024) onClose();
      }}
    >
      <div
        style={
          desktopWidthPercent
            ? ({ "--drawer-desktop-w": `${desktopWidthPercent}vw` } as CSSProperties)
            : undefined
        }
        className={`pointer-events-auto flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950 lg:h-full lg:max-h-none lg:max-w-[540px] lg:rounded-none lg:border-l lg:border-t-0 ${
          desktopWidthPercent
            ? "lg:w-[var(--drawer-desktop-w)] lg:min-w-[380px] lg:max-w-none"
            : ""
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile/tablet drag handle */}
        <div className="flex justify-center pt-2.5 pb-1 lg:hidden">
          <span className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="shrink-0 border-b border-slate-200 bg-slate-50/90 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/90 sm:px-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id="explanation-drawer-title"
                className="text-sm font-bold text-slate-900 dark:text-white sm:text-base"
              >
                {isEn ? `Question ${detail.number}` : `Câu ${detail.number}`}
              </h3>
              {detail.isCorrect ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                  <Check className="h-3 w-3 stroke-[2.75]" />
                  {isEn ? "Correct" : "Chính xác"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800 dark:bg-red-950/80 dark:text-red-300">
                  <X className="h-3 w-3 stroke-[2.75]" />
                  {isEn ? "Incorrect" : "Chưa đúng"}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {hasBilingualExplanation && (
                <div
                  role="group"
                  aria-label={isEn ? "Explanation language" : "Ngôn ngữ giải thích"}
                  className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    aria-pressed={activeLang === "vi"}
                    onClick={() => setLangOverride("vi")}
                    className={`rounded-md px-2 py-1 transition cursor-pointer ${
                      activeLang === "vi"
                        ? "bg-emerald-600 text-white"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                    }`}
                  >
                    VI
                  </button>
                  <button
                    type="button"
                    aria-pressed={activeLang === "en"}
                    onClick={() => setLangOverride("en")}
                    className={`rounded-md px-2 py-1 transition cursor-pointer ${
                      activeLang === "en"
                        ? "bg-emerald-600 text-white"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                    }`}
                  >
                    EN
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={isEn ? "Close explanation" : "Đóng giải thích"}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Compact answer comparison bar */}
          <div className="mt-2.5 grid grid-cols-1 gap-1.5 rounded-lg border border-slate-200/90 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/80 sm:grid-cols-2">
            <div className="min-w-0">
              <span className="text-slate-500 dark:text-slate-400">
                {isEn ? "Your answer: " : "Bạn trả lời: "}
              </span>
              <span
                className={
                  detail.isCorrect
                    ? "font-semibold text-emerald-700 dark:text-emerald-400"
                    : "font-semibold text-red-700 dark:text-red-400"
                }
              >
                {userAnswerText}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-slate-500 dark:text-slate-400">
                {isEn ? "Correct answer: " : "Đáp án đúng: "}
              </span>
              <span className="font-bold text-slate-900 dark:text-white select-text">
                {answerText}
              </span>
            </div>
          </div>

          {/* Prev / Next question navigation */}
          {allDetails.length > 1 && (
            <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                disabled={!prevDetail}
                onClick={() => prevDetail && onSelectDetail(prevDetail)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                {isEn ? "Previous" : "Câu trước"}
              </button>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {currentIndex + 1} / {allDetails.length}
              </span>
              <button
                type="button"
                disabled={!nextDetail}
                onClick={() => nextDetail && onSelectDetail(nextDetail)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                {isEn ? "Next" : "Câu sau"}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 text-sm leading-relaxed text-slate-700 space-y-4 dark:text-slate-300 sm:px-5">
          {isListening ? (
            <>
              {detail.evidence && detail.evidence.length > 0 && (
                <div className="space-y-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 dark:border-emerald-900/70 dark:bg-emerald-950/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      {isEn ? "Audio Evidence" : "Dẫn chứng băng nghe"}
                    </span>
                  </div>
                  {detail.evidence.map((ev) => (
                    <div key={ev.transcriptId} className="space-y-1.5 text-xs">
                      <p className="italic text-slate-800 dark:text-slate-200" data-annotatable>
                        “{ev.text}”
                      </p>
                      {onListenEvidence && (
                        <button
                          type="button"
                          onClick={() => {
                            onListenEvidence(detail, ev);
                            if (window.innerWidth < 1024) onClose();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200 dark:hover:bg-emerald-900/70 cursor-pointer"
                        >
                          <Headphones className="h-3.5 w-3.5" />
                          {isEn ? "Listen to Evidence" : "Nghe dẫn chứng"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {rawExplanation ? (
                <div lang={activeLang} className="space-y-1.5">
                  <ExplanationMarkdown content={rawExplanation} />
                </div>
              ) : (
                <p className="text-xs italic text-slate-500">
                  {isEn ? "No detailed explanation available." : "Chưa có giải thích chi tiết."}
                </p>
              )}

              {detail.distractors && detail.distractors.length > 0 && (
                <div className="space-y-1.5 rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
                  <p className="font-bold text-amber-900 dark:text-amber-300">
                    {isEn ? "Distractors" : "Bẫy cần tránh"}
                  </p>
                  {detail.distractors.map((option, i) => {
                    const distractorText = getReviewExplanation(
                      option.explanation_vi,
                      option.explanation_en,
                      explainEn
                    );
                    const distractorLang = explainEn && option.explanation_en?.trim() ? "en" : "vi";
                    return (
                      <div key={i} data-annotatable>
                        <strong className="text-slate-900 dark:text-white">{option.value}</strong>
                        {distractorText ? (
                          <>
                            {" · "}
                            <span lang={distractorLang}>
                              {renderExplanationInline(distractorText)}
                            </span>
                          </>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              {detail.sectionRef && !onLocateEvidence && (
                <p data-annotatable className="text-xs text-emerald-800 dark:text-emerald-300">
                  <strong>{isEn ? "Evidence:" : "Đoạn chứa đáp án:"}</strong> {detail.sectionRef}
                </p>
              )}

              {structuredReading?.quote ? (
                <div className="space-y-3" data-annotatable>
                  <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 text-xs text-slate-800 dark:border-emerald-900/80 dark:bg-emerald-950/40 dark:text-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-emerald-800 dark:text-emerald-300">
                        {isEn
                          ? structuredReading.paragraphLabel
                            ? `Evidence (${structuredReading.paragraphLabel}):`
                            : "Evidence in passage:"
                          : structuredReading.paragraphLabel
                          ? `Dẫn chứng (${structuredReading.paragraphLabel}):`
                          : "Dẫn chứng trong bài:"}
                      </strong>
                      {onLocateEvidence && (
                        <button
                          type="button"
                          onClick={() => {
                            onLocateEvidence(detail);
                            if (window.innerWidth < 1024) onClose();
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200 dark:hover:bg-emerald-900/70 cursor-pointer"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          {isEn ? "Locate in passage" : "Xem trong bài đọc"}
                        </button>
                      )}
                    </div>
                    <p className="mt-1.5 italic text-slate-700 dark:text-slate-200">
                      “{renderExplanationInline(structuredReading.quote)}”
                    </p>
                  </div>
                  {structuredReading.reasoning && (
                    <div lang={activeLang} className="space-y-1.5">
                      <ExplanationMarkdown content={structuredReading.reasoning} />
                    </div>
                  )}
                </div>
              ) : readingExplanation ? (
                <div className="space-y-3">
                  {onLocateEvidence && (
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          onLocateEvidence(detail);
                          if (window.innerWidth < 1024) onClose();
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-emerald-900/70 cursor-pointer"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        {isEn ? "Locate in passage" : "Xem trong bài đọc"}
                      </button>
                    </div>
                  )}
                  <div lang={activeLang} className="space-y-1.5">
                    <ExplanationMarkdown content={readingExplanation} />
                  </div>
                </div>
              ) : (
                <p className="text-xs italic text-slate-500">
                  {isEn ? "No detailed explanation available." : "Chưa có giải thích chi tiết."}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
