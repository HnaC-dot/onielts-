"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  Loader2,
  RotateCcw,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  classifyIeltsPersona,
  IELTS_PERSONAS,
  isValidPersonaId,
  PERSONA_QUESTIONS,
  type PersonaId,
  type PersonaOption,
} from "@/lib/ielts-persona";
import { renderPersonaCardPng, shareOrDownloadPngBlob } from "@/lib/share-card";
import { reportMascotActivity, reportMascotAnswer } from "@/lib/mascot-activity";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";

interface HeIeltsQuizClientProps {
  invitedByPersona?: string | null;
}

export function HeIeltsQuizClient({ invitedByPersona }: HeIeltsQuizClientProps) {
  const locale = useLocale();
  const isEn = locale === "en";

  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [finished, setFinished] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");

  const friendPersona = isValidPersonaId(invitedByPersona)
    ? IELTS_PERSONAS[invitedByPersona as PersonaId]
    : null;

  const currentQuestion = PERSONA_QUESTIONS[step];
  const selectedForCurrent = currentQuestion ? answers[currentQuestion.id] : undefined;
  const selectedOptionObj = currentQuestion?.options.find(
    (o) => o.id === selectedForCurrent
  );

  const result = useMemo(
    () => (finished ? classifyIeltsPersona(answers) : null),
    [finished, answers]
  );

  const handleSelectOption = (option: PersonaOption) => {
    // Each choice reveals feedback immediately. Revisiting it isn't a new attempt.
    if (!selectedForCurrent) reportMascotAnswer(option.isTrapCorrect);
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: option.id }));
  };

  const handleNext = () => {
    if (!selectedForCurrent) return;
    if (step + 1 < PERSONA_QUESTIONS.length) {
      setStep((s) => s + 1);
    } else {
      setFinished(true);
      reportMascotActivity("complete");
    }
  };

  const handleRestart = () => {
    setAnswers({});
    setStep(0);
    setFinished(false);
    setCopied(false);
    setDownloadError("");
  };

  const handleDownloadStory = async () => {
    if (!result || downloading) return;
    setDownloading(true);
    setDownloadError("");
    try {
      const blob = await renderPersonaCardPng({
        title: isEn ? result.persona.titleEn : result.persona.titleVi,
        tagline: isEn ? result.persona.taglineEn : result.persona.taglineVi,
        badge: isEn ? result.persona.badgeEn : result.persona.badgeVi,
        blindSpot: isEn ? result.persona.blindSpotEn : result.persona.blindSpotVi,
        stats: result.stats.map((s) => ({
          label: isEn ? s.labelEn : s.labelVi,
          value: s.value,
        })),
      });
      await shareOrDownloadPngBlob(blob, `he-ielts-${result.persona.id}.png`, {
        title: isEn ? result.persona.titleEn : result.persona.titleVi,
        text: isEn
          ? `${result.persona.titleEn} — discover yours at onielts.vn/he-ielts`
          : `Mình thuộc ${result.persona.titleVi}! Test thử hệ của bạn tại onielts.vn/he-ielts`,
      });
    } catch {
      setDownloadError(
        isEn
          ? "Could not export Story PNG on this browser."
          : "Không thể xuất ảnh Story 9:16 trên trình duyệt này."
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!result || typeof window === "undefined") return;
    const shareUrl = `${window.location.origin}/he-ielts?ref=${result.persona.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback prompt if clipboard API unavailable
      window.prompt(isEn ? "Copy link to invite friends:" : "Copy link rủ bạn test:", shareUrl);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Friend Invite Banner if opened via shared link */}
      {friendPersona && !finished && (
        <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
          <Sparkles className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <p className="text-slate-700 dark:text-slate-200">
            {isEn ? (
              <>
                Your friend scored{" "}
                <strong className="text-emerald-800 dark:text-emerald-300">
                  {friendPersona.titleEn}
                </strong>{" "}
                — take this 90-second quiz to see your IELTS archetype!
              </>
            ) : (
              <>
                Bạn của bạn vừa ra{" "}
                <strong className="text-emerald-800 dark:text-emerald-300">
                  {friendPersona.titleVi}
                </strong>{" "}
                — làm nhanh 6 câu (90 giây) xem bạn thuộc hệ nào nhé!
              </>
            )}
          </p>
        </div>
      )}

      {!finished && currentQuestion ? (
        <Card className="p-5 sm:p-8 space-y-6 border-slate-200/90 dark:border-slate-800">
          {/* Progress indicator */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-bold">
              <Badge variant="default">
                {isEn ? currentQuestion.badgeEn : currentQuestion.badgeVi}
              </Badge>
              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                {Math.round(((step + 1) / PERSONA_QUESTIONS.length) * 100)}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{
                  width: `${Math.round(((step + 1) / PERSONA_QUESTIONS.length) * 100)}%`,
                }}
              />
            </div>
          </div>

          {/* Optional TFNG Evidence Snippet */}
          {(currentQuestion.contextVi || currentQuestion.contextEn) && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs sm:text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
              {isEn ? currentQuestion.contextEn : currentQuestion.contextVi}
            </div>
          )}

          {/* Question Prompt */}
          <h2 className="text-lg sm:text-xl font-extrabold leading-snug text-slate-900 dark:text-white">
            {isEn ? currentQuestion.promptEn : currentQuestion.promptVi}
          </h2>

          {/* Options */}
          <div className="space-y-2.5">
            {currentQuestion.options.map((opt, idx) => {
              const isSelected = selectedForCurrent === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectOption(opt)}
                  className={`flex w-full items-start gap-3 rounded-2xl border p-4 text-left text-xs sm:text-sm font-semibold transition cursor-pointer ${
                    isSelected
                      ? "border-emerald-600 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-500/30 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-100"
                      : "border-slate-200 bg-white text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/30 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                  }`}
                >
                  <span
                    className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${
                      isSelected
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {String.fromCharCode(65 + idx)}
                  </span>
                  <span className="leading-relaxed">
                    {isEn ? opt.labelEn : opt.labelVi}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Instant Onie Micro-Reaction + Thumb-Reachable Continue CTA */}
          {selectedOptionObj && (
            <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-semibold text-emerald-900 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-white p-0.5 dark:bg-slate-950">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      selectedOptionObj.isTrapCorrect === false
                        ? "/images/mascot/milk-tea.webp?v=4"
                        : "/images/mascot/blush.webp?v=4"
                    }
                    alt="Onie"
                    className="h-full w-full object-contain"
                  />
                </div>
                <p className="leading-relaxed">
                  {isEn ? selectedOptionObj.reactionEn : selectedOptionObj.reactionVi}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={handleNext}
                className="shrink-0 w-full sm:w-auto"
              >
                {step + 1 < PERSONA_QUESTIONS.length
                  ? isEn
                    ? "Next →"
                    : "Tiếp theo →"
                  : isEn
                  ? "See Result →"
                  : "Xem kết quả →"}
              </Button>
            </div>
          )}

          {/* Navigation Controls */}
          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              <ArrowLeft className="h-4 w-4" />
              {isEn ? "Back" : "Câu trước"}
            </Button>

            <Button
              type="button"
              disabled={!selectedForCurrent}
              onClick={handleNext}
            >
              {step + 1 < PERSONA_QUESTIONS.length
                ? isEn
                  ? "Next Question"
                  : "Câu tiếp theo"
                : isEn
                ? "Reveal My IELTS Persona"
                : "Xem hệ IELTS của tôi"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </Card>
      ) : result ? (
        /* Persona Result Showcase */
        <Card className="overflow-hidden border-emerald-200 shadow-lg dark:border-emerald-900">
          <div className="bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 p-6 sm:p-8 text-center text-white space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1 text-xs font-bold text-emerald-100">
              <Zap className="h-3.5 w-3.5 text-amber-300" />
              {isEn ? result.persona.badgeEn : result.persona.badgeVi}
            </span>

            <div className="mx-auto h-28 w-28 overflow-hidden rounded-3xl border border-white/20 bg-white/95 p-2 shadow-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={result.persona.mascotSrc}
                alt="Onie"
                className="h-full w-full object-contain"
              />
            </div>

            <div className="space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                {isEn ? result.persona.titleEn : result.persona.titleVi}
              </h2>
              <p className="mx-auto max-w-lg text-sm leading-relaxed text-emerald-50/90">
                {isEn ? result.persona.taglineEn : result.persona.taglineVi}
              </p>
            </div>

            <div className="inline-flex flex-wrap items-center justify-center gap-2 pt-1 text-xs font-bold">
              <span className="rounded-full bg-white/15 px-3 py-1">
                TFNG: {result.trapCorrectCount}/2
              </span>
              <span className="rounded-full bg-white/15 px-3 py-1">
                Band 8.0 Upgrade: {result.upgradeCorrectCount}/2
              </span>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-6 bg-white dark:bg-slate-900">
            {/* 3 Fun Stat Bars */}
            <div className="space-y-3.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isEn ? "Your 3 IELTS Signature Stats" : "3 chỉ số vui hệ ôn IELTS của bạn"}
              </h3>
              {result.stats.map((st, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex items-center justify-between text-xs sm:text-sm font-bold">
                    <span className="text-slate-800 dark:text-slate-100">
                      {isEn ? st.labelEn : st.labelVi}
                    </span>
                    <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                      {st.value}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-emerald-600"
                      style={{ width: `${st.value}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Biggest Blind Spot */}
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-1.5 dark:border-amber-900/60 dark:bg-amber-950/30">
              <p className="text-xs font-extrabold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                {isEn ? "Biggest Blind Spot to Fix" : "Điểm mù lớn nhất cần gỡ ngay"}
              </p>
              <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {isEn ? result.persona.blindSpotEn : result.persona.blindSpotVi}
              </p>
            </div>

            {/* Primary Skill CTA + Share Actions */}
            <div className="space-y-3">
              <Link
                href={result.persona.ctaHref}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700"
              >
                {isEn ? result.persona.ctaLabelEn : result.persona.ctaLabelVi}
                <ArrowRight className="h-4 w-4" />
              </Link>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={downloading}
                  onClick={() => void handleDownloadStory()}
                  className="min-h-11"
                >
                  {downloading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4 text-emerald-600" />
                  )}
                  {isEn ? "Download Story (9:16)" : "Tải ảnh Story 9:16"}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handleCopyInviteLink()}
                  className="min-h-11"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Copy className="h-4 w-4 text-emerald-600" />
                  )}
                  {copied
                    ? isEn
                      ? "Invite Link Copied!"
                      : "Đã copy link rủ bạn!"
                    : isEn
                    ? "Copy Link to Challenge Friends"
                    : "Copy link rủ bạn test"}
                </Button>
              </div>

              {downloadError && (
                <p className="text-center text-xs font-medium text-red-600 dark:text-red-400">
                  {downloadError}
                </p>
              )}

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={handleRestart}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-700 dark:text-slate-400 dark:hover:text-emerald-400 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {isEn ? "Retake 90s quiz" : "Làm lại mini-test"}
                </button>
              </div>
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
