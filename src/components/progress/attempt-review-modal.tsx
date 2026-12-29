"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Loader2, X, XCircle } from "lucide-react";
import { getReviewExplanation } from "@/lib/review-explanation";
import { useAnnotationStorage, AnnotationSurface } from "@/components/exam/annotation-surface";
import { ExplanationMarkdown } from "@/components/exam/explanation-markdown";
import {
  formatStudyTime,
  getQuestionTypeLabel,
  type ProgressAttemptReviewPayload,
} from "@/lib/progress-shared";
import { buttonVariants } from "@/components/ui/button";
import { useDialogA11y } from "@/components/ui/accessible-dialog";

function cleanReviewPrompt(prompt: string): string {
  return prompt.replace(/\{\{\s*(\d+)\s*\}\}/g, "______").trim();
}

export interface AttemptReviewModalProps {
  reviewLoading: boolean;
  reviewData: ProgressAttemptReviewPayload | null;
  reviewError: string;
  isEn: boolean;
  fullReviewHref: string | null;
  onClose: () => void;
}

export function AttemptReviewModal({
  reviewLoading,
  reviewData,
  reviewError,
  isEn,
  fullReviewHref,
  onClose,
}: AttemptReviewModalProps) {
  const [onlyWrongForId, setOnlyWrongForId] = useState<string | null>(null);
  const reviewedAnnotations = useAnnotationStorage(
    `onielts_review_annotations_v1:${reviewData?.id ?? ""}`
  );
  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const isOpen = Boolean(reviewLoading || reviewData || reviewError);
  useDialogA11y({ open: isOpen, containerRef: modalRef, initialFocusRef: closeBtnRef, onClose });

  if (!isOpen) {
    return null;
  }

  const reviewOnlyWrong = reviewData !== null && onlyWrongForId === reviewData.id;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={reviewData?.title || (isEn ? "Attempt Review" : "Xem lại bài làm")}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="flex max-h-[90dvh] sm:max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-slate-900 dark:text-white">
              {reviewData?.title || (isEn ? "Attempt Review" : "Xem lại bài làm")}
            </h3>
            {reviewData && (
              <p className="text-xs text-slate-500 tabular-nums">
                {reviewData.rawScore !== undefined && reviewData.maxScore !== undefined
                  ? `${reviewData.rawScore}/${reviewData.maxScore} ${isEn ? "correct" : "câu đúng"} · `
                  : ""}
                {reviewData.bandScore !== null && reviewData.bandScore > 0
                  ? `Band ${reviewData.bandScore.toFixed(1)} · `
                  : ""}
                {formatStudyTime(reviewData.durationSeconds, isEn)}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {reviewData && fullReviewHref && (
              <Link
                href={fullReviewHref}
                onClick={onClose}
                className={buttonVariants({ size: "sm", className: "min-h-11" })}
              >
                {isEn ? "Open Full Review" : "Mở phòng chữa bài"}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label={isEn ? "Close" : "Đóng"}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {reviewLoading && (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
              {isEn ? "Loading detailed answers..." : "Đang tải đáp án & giải thích..."}
            </div>
          )}

          {reviewError && (
            <p className="rounded-xl bg-red-50 p-4 text-xs font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
              {reviewError}
            </p>
          )}

          {reviewedAnnotations.length > 0 && (
            <details className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <summary className="cursor-pointer text-xs font-semibold text-slate-800 dark:text-slate-100">
                {isEn ? "Highlights and notes from this attempt" : "Vùng tô và ghi chú của lượt làm"} ({reviewedAnnotations.length})
              </summary>
              <ul className="mt-2 space-y-2 text-xs">
                {reviewedAnnotations.map((item) => (
                  <li key={item.id} className="space-y-1">
                    <mark className="rounded bg-amber-100 px-1 py-0.5 text-slate-900 dark:bg-amber-900/60 dark:text-amber-100">
                      {item.text}
                    </mark>
                    {item.note && (
                      <p className="text-slate-600 dark:text-slate-300">{item.note}</p>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {/* Objective Test / Daily Exam Question-by-Question Review */}
          {reviewData?.questionDetails && (
            <div className="space-y-3">
              {(() => {
                const totalQ = reviewData.questionDetails.length;
                const wrongQ = reviewData.questionDetails.filter((q) => !q.isCorrect).length;
                const displayed = reviewOnlyWrong
                  ? reviewData.questionDetails.filter((q) => !q.isCorrect)
                  : reviewData.questionDetails;
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setOnlyWrongForId(null)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                            !reviewOnlyWrong
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {isEn ? `All (${totalQ})` : `Tất cả (${totalQ})`}
                        </button>
                        <button
                          type="button"
                          onClick={() => setOnlyWrongForId(reviewData.id)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                            reviewOnlyWrong
                              ? "bg-red-600 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {isEn ? `Wrong / Blank (${wrongQ})` : `Sai / Bỏ trống (${wrongQ})`}
                        </button>
                      </div>
                    </div>

                    {displayed.length === 0 ? (
                      <p className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-center text-xs font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
                        {isEn ? "Perfect score — no wrong answers!" : "Xuất sắc — không có câu sai nào!"}
                      </p>
                    ) : (
                      displayed.map((q) => {
                        const explanation = getReviewExplanation(q.explanationVi, q.explanationEn, isEn);
                        return (
                          <div
                            key={q.questionId}
                            className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                              q.isCorrect
                                ? "border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20"
                                : "border-red-200 bg-red-50/40 dark:border-red-900/60 dark:bg-red-950/20"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                                {q.isCorrect ? (
                                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                ) : (
                                  <XCircle className="h-4 w-4 text-red-600" />
                                )}
                                {isEn ? `Question ${q.number}` : `Câu ${q.number}`} · {getQuestionTypeLabel(q.type, isEn)}
                              </span>
                              {q.sectionRef && (
                                <span className="text-[11px] text-slate-500">{q.sectionRef}</span>
                              )}
                            </div>
                            {q.prompt && (
                              <AnnotationSurface contextId={`review:${reviewData.id}:${q.questionId}:prompt`} source={`${reviewData.title} · Q${q.number}`}>
                                <div className="text-slate-700 dark:text-slate-300">
                                  <ExplanationMarkdown content={cleanReviewPrompt(q.prompt)} />
                                </div>
                              </AnnotationSurface>
                            )}
                            <AnnotationSurface
                              contextId={`review:${reviewData.id}:${q.questionId}:answers`}
                              source={`${reviewData.title} · Q${q.number}`}
                              richText={false}
                            >
                              <div className="flex flex-wrap gap-4 pt-1">
                                <span>
                                  {isEn ? "Your answer:" : "Bạn chọn:"}{" "}
                                  <strong data-annotatable className={q.isCorrect ? "select-text text-emerald-700 dark:text-emerald-400" : "select-text text-red-700 dark:text-red-400"}>
                                    {q.userAnswer || (isEn ? "(blank)" : "(bỏ trống)")}
                                  </strong>
                                </span>
                                <span>
                                  {isEn ? "Correct key:" : "Đáp án đúng:"}{" "}
                                  <strong data-annotatable className="select-text text-emerald-700 dark:text-emerald-400">
                                    {q.acceptedAnswers.join(" / ")}
                                  </strong>
                                </span>
                              </div>
                            </AnnotationSurface>
                            {explanation && (
                              <AnnotationSurface contextId={`review:${reviewData.id}:${q.questionId}:explanation`} source={`${reviewData.title} · Q${q.number}`}>
                                <div className="rounded-lg bg-white/80 p-2.5 text-xs leading-relaxed text-slate-600 dark:bg-slate-950/60 dark:text-slate-300">
                                  <ExplanationMarkdown content={explanation} />
                                </div>
                              </AnnotationSurface>
                            )}
                          </div>
                        );
                      })
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* Writing Review */}
          {reviewData?.writingReview && (
            <div className="space-y-4 text-xs">
              <div className="rounded-xl bg-slate-50 p-3.5 space-y-2.5 dark:bg-slate-800/70">
                <p className="font-bold text-slate-900 dark:text-white">
                  {isEn ? "Prompt" : "Đề bài"} ({reviewData.writingReview.wordCount} {isEn ? "words" : "từ"})
                </p>
                <AnnotationSurface contextId={`review:${reviewData.id}:writing:prompt`} source={reviewData.title}>
                  <p className="text-slate-600 dark:text-slate-300">
                    {reviewData.writingReview.promptText}
                  </p>
                </AnnotationSurface>
                {reviewData.writingReview.chartImageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={reviewData.writingReview.chartImageUrl}
                    alt={isEn ? "Task 1 chart" : "Biểu đồ Task 1"}
                    className="max-h-64 w-auto rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700"
                  />
                )}
              </div>

              {reviewData.writingReview.summaryVi && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/25">
                  <p className="font-bold text-emerald-900 dark:text-emerald-200">
                    {isEn ? "Overall Feedback" : "Nhận xét tổng quan"}
                  </p>
                  <p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-200">
                    {reviewData.writingReview.summaryVi}
                  </p>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { label: "Task Response / Achievement", data: reviewData.writingReview.criteria.taskResponse },
                  { label: "Coherence & Cohesion", data: reviewData.writingReview.criteria.coherenceCohesion },
                  { label: "Lexical Resource", data: reviewData.writingReview.criteria.lexicalResource },
                  { label: "Grammatical Range", data: reviewData.writingReview.criteria.grammaticalRange },
                ].map((c) => (
                  <div key={c.label} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <div className="flex justify-between font-bold">
                      <span>{c.label}</span>
                      <span className="text-emerald-600">Band {c.data.band.toFixed(1)}</span>
                    </div>
                    <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">{c.data.feedbackVi}</p>
                  </div>
                ))}
              </div>

              {(reviewData.writingReview.strengthsVi?.length || reviewData.writingReview.improvementsVi?.length) ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {reviewData.writingReview.strengthsVi && reviewData.writingReview.strengthsVi.length > 0 && (
                    <div className="rounded-xl bg-emerald-50/60 p-3 dark:bg-emerald-950/30">
                      <p className="font-bold text-emerald-800 dark:text-emerald-300">
                        {isEn ? "Strengths" : "Điểm mạnh"}
                      </p>
                      <ul className="mt-1.5 list-disc pl-4 space-y-1 text-emerald-950 dark:text-emerald-200">
                        {reviewData.writingReview.strengthsVi.map((s, idx) => (
                          <li key={idx}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {reviewData.writingReview.improvementsVi && reviewData.writingReview.improvementsVi.length > 0 && (
                    <div className="rounded-xl bg-amber-50/70 p-3 dark:bg-amber-950/30">
                      <p className="font-bold text-amber-800 dark:text-amber-300">
                        {isEn ? "Key Improvements" : "Cần cải thiện"}
                      </p>
                      <ul className="mt-1.5 list-disc pl-4 space-y-1 text-amber-950 dark:text-amber-200">
                        {reviewData.writingReview.improvementsVi.map((imp, idx) => (
                          <li key={idx}>{imp}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : null}

              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <p className="font-bold text-slate-900 dark:text-white">
                  {isEn ? "Your Essay" : "Bài viết của bạn"}
                </p>
                <AnnotationSurface contextId={`review:${reviewData.id}:writing:essay`} source={reviewData.title}>
                  <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-300">
                    {reviewData.writingReview.essayText}
                  </p>
                </AnnotationSurface>
              </div>

              {reviewData.writingReview.band8Rewrite && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                  <p className="font-bold text-emerald-800 dark:text-emerald-300">
                    {isEn ? "Band 8+ Reference Version" : "Bài mẫu tham khảo Band 8+"}
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-200">
                    {reviewData.writingReview.band8Rewrite}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Speaking Review */}
          {reviewData?.speakingReview && (
            <div className="space-y-4 text-xs">
              <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/70">
                <p className="font-bold text-slate-900 dark:text-white">
                  {isEn ? "Prompt" : "Câu hỏi"}
                </p>
                <AnnotationSurface contextId={`review:${reviewData.id}:speaking:prompt`} source={reviewData.title}>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">
                    {reviewData.speakingReview.promptText}
                  </p>
                </AnnotationSurface>
              </div>

              {reviewData.speakingReview.criteria && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { label: "Fluency & Coherence", data: reviewData.speakingReview.criteria.fluencyCoherence },
                    { label: "Lexical Resource", data: reviewData.speakingReview.criteria.lexicalResource },
                    { label: "Grammatical Range", data: reviewData.speakingReview.criteria.grammaticalRange },
                    {
                      label: isEn ? "Pronunciation" : "Pronunciation (Phát âm)",
                      data: reviewData.speakingReview.criteria.pronunciation,
                    },
                  ].map((c) => (
                    <div key={c.label} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                      <div className="flex justify-between font-bold">
                        <span>{c.label}</span>
                        <span className="text-emerald-600">Band {c.data.band.toFixed(1)}</span>
                      </div>
                      <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">{c.data.feedbackVi}</p>
                    </div>
                  ))}
                </div>
              )}

              {reviewData.speakingReview.pronunciationDetails && (
                <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-slate-900 dark:text-white">
                      {isEn ? "Pronunciation Breakdown" : "Chi tiết phát âm"}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                        {isEn ? "Accuracy" : "Độ chuẩn"} {Math.round(reviewData.speakingReview.pronunciationDetails.accuracyScore)}%
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {isEn ? "Fluency" : "Trôi chảy"} {Math.round(reviewData.speakingReview.pronunciationDetails.fluencyScore)}%
                      </span>
                      {typeof reviewData.speakingReview.pronunciationDetails.prosodyScore === "number" && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {isEn ? "Prosody" : "Ngữ điệu"} {Math.round(reviewData.speakingReview.pronunciationDetails.prosodyScore)}%
                        </span>
                      )}
                    </div>
                  </div>
                  {reviewData.speakingReview.pronunciationDetails.words &&
                    reviewData.speakingReview.pronunciationDetails.words.length > 0 && (
                      <p className="leading-7 text-slate-800 dark:text-slate-200">
                        {reviewData.speakingReview.pronunciationDetails.words.map((w, idx) => (
                          <span
                            key={`${w.word}-${idx}`}
                            title={`${w.word}: ${Math.round(w.accuracyScore)}%${w.ipa ? ` /${w.ipa.replace(/^\/+|\/+$/g, "")}/` : ""}`}
                            className={
                              w.accuracyScore < 60
                                ? "mr-1 inline-block rounded bg-red-100 px-1 text-red-800 underline decoration-red-400 dark:bg-red-950/70 dark:text-red-200"
                                : w.accuracyScore < 80
                                ? "mr-1 inline-block rounded bg-amber-100 px-1 text-amber-900 underline decoration-amber-400 dark:bg-amber-950/70 dark:text-amber-200"
                                : "mr-1 inline-block"
                            }
                          >
                            {w.word}
                          </span>
                        ))}
                      </p>
                    )}
                </div>
              )}

              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <p className="font-bold text-slate-900 dark:text-white">
                  {isEn ? "Your Transcript" : "Nội dung bài nói"}
                </p>
                <AnnotationSurface contextId={`review:${reviewData.id}:speaking:transcript`} source={reviewData.title}>
                  <p className="mt-1 italic leading-relaxed text-slate-700 dark:text-slate-300">
                    “{reviewData.speakingReview.transcript}”
                  </p>
                </AnnotationSurface>
              </div>

              {reviewData.speakingReview.improvedAnswer && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                  <p className="font-bold text-emerald-800 dark:text-emerald-300">
                    {isEn ? "Upgraded Sample Response" : "Gợi ý diễn đạt nâng cao"}
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-200">
                    {reviewData.speakingReview.improvedAnswer}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
