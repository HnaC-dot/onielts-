"use client";

import React, { useState } from "react";
import {
  BookOpenCheck,
  Check,
  Compass,
  Copy,
  Database,
  Flag,
  Layers,
  Lightbulb,
  PenLine,
  Sparkles,
} from "lucide-react";
import { AnnotationSurface } from "@/components/exam/annotation-surface";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type {
  WritingTask2BodyMethod,
  WritingTask2Guide,
} from "@/lib/writing-task2-guide";

interface WritingTask2GuideViewProps {
  guide: WritingTask2Guide;
  cached?: boolean;
  cacheSlug?: string;
  compact?: boolean;
}

const METHOD_BADGE_STYLES: Record<WritingTask2BodyMethod, string> = {
  "Cause → Effect → Wider Impact":
    "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/80 dark:bg-sky-950/60 dark:text-sky-200",
  "Concession → Rebuttal":
    "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-200",
  "Scenario → Generalisation":
    "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800/80 dark:bg-violet-950/60 dark:text-violet-200",
  "Problem → Solution → Result":
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-200",
};

function renderParagraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function WritingTask2GuideView({
  guide,
  cached = false,
  cacheSlug,
  compact = false,
}: WritingTask2GuideViewProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");

  const pad = compact ? "p-4 sm:p-5" : "p-5 sm:p-6";
  const essayParagraphs = renderParagraphs(guide.full_essay);
  const contextSeed = cacheSlug || guide.question_analysis.question_type;

  const handleCopyEssay = async () => {
    setCopyError("");
    try {
      await navigator.clipboard.writeText(guide.full_essay);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyError("Không thể sao chép tự động. Vui lòng bôi đen để sao chép thủ công.");
    }
  };

  const renderBodyCard = (
    stepNum: 3 | 4,
    label: string,
    body: WritingTask2Guide["body_1"],
    roleVi: string
  ) => {
    const methodClass =
      METHOD_BADGE_STYLES[body.method_used] ??
      "border-slate-200 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";

    return (
      <Card className={`${pad} space-y-4`}>
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-xs font-bold text-white dark:bg-emerald-600">
              {stepNum}
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{label}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{roleVi}</p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${methodClass}`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            {body.method_used}
          </span>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
          <span className="font-bold text-slate-900 dark:text-white">
            Ý chính cốt lõi (1 ý duy nhất):{" "}
          </span>
          {body.core_idea_vi}
        </div>

        <AnnotationSurface
          contextId={`wt2-guide:${contextSeed}:body-${stepNum}`}
          source={`Writing Task 2 — ${label}`}
        >
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-7 text-slate-900 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-100">
            <p>{body.full_paragraph}</p>
          </div>
        </AnnotationSurface>

        <div className="rounded-xl border border-amber-200/90 bg-amber-50/70 p-4 dark:border-amber-900/70 dark:bg-amber-950/30">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-900 dark:text-amber-300">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            Vì sao đạt Band 8.0+
          </div>
          <p className="mt-1.5 text-xs leading-6 text-amber-950/90 dark:text-amber-100/90">
            {body.why_band_8_vi}
          </p>
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Card 1: Question Analysis & Body Allocation */}
      <Card className={`${pad} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-xs font-bold text-white">
              1
            </span>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Phân tích dạng đề &amp; Bố cục
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="default" className="gap-1">
              <Compass className="h-3 w-3" />
              {guide.question_analysis.question_type}
            </Badge>
            {cached && (
              <Badge variant="outline" className="gap-1 text-[11px]">
                <Database className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                Đã lưu cache DB
              </Badge>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 space-y-2 text-xs dark:border-slate-800 dark:bg-slate-900/70">
          <p className="text-slate-600 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-white">Dấu hiệu nhận biết từ đề: </strong>
            <span className="italic">&ldquo;{guide.question_analysis.signals_detected}&rdquo;</span>
          </p>
          <p className="leading-relaxed text-slate-700 dark:text-slate-200">
            <strong className="text-slate-900 dark:text-white">Chiến lược xử lý: </strong>
            {guide.question_analysis.strategy_vi}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
            <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
              Nhiệm vụ Thân bài 1
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              {guide.question_analysis.body_allocation.body_1_role_vi}
            </p>
          </div>
          <div className="rounded-xl border border-sky-200/70 bg-sky-50/40 p-3.5 dark:border-sky-900/60 dark:bg-sky-950/20">
            <p className="text-[11px] font-bold uppercase tracking-wide text-sky-800 dark:text-sky-300">
              Nhiệm vụ Thân bài 2
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              {guide.question_analysis.body_allocation.body_2_role_vi}
            </p>
          </div>
        </div>
      </Card>

      {/* Card 2: Introduction + Thesis Formula */}
      <Card className={`${pad} space-y-4`}>
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-xs font-bold text-white dark:bg-emerald-600">
            2
          </span>
          <div className="flex items-center gap-2">
            <PenLine className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Mở bài (Introduction)
            </h3>
          </div>
        </div>

        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-7 dark:border-slate-800 dark:bg-slate-950/60">
          <div>
            <span className="mr-2 inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              Câu 1 · Hook
            </span>
            <span className="text-slate-800 dark:text-slate-200">
              {guide.introduction.hook_sentence}
            </span>
          </div>
          <div className="rounded-lg bg-emerald-50/80 px-3 py-2 dark:bg-emerald-950/40">
            <span className="mr-2 inline-block rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-bold uppercase text-white">
              Câu 2 · Thesis
            </span>
            <span className="font-medium text-slate-900 dark:text-emerald-50">
              {guide.introduction.thesis_statement}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3.5 text-xs leading-6 text-emerald-950 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:text-emerald-100">
          <div className="flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
            <Lightbulb className="h-3.5 w-3.5 shrink-0" />
            Chú thích khung tư duy Thesis (Câu 2)
          </div>
          <p className="mt-1">{guide.introduction.thesis_formula_vi}</p>
        </div>
      </Card>

      {/* Card 3 & Card 4: Body 1 & Body 2 */}
      {renderBodyCard(
        3,
        "Thân bài 1 (Body Paragraph 1)",
        guide.body_1,
        guide.question_analysis.body_allocation.body_1_role_vi
      )}
      {renderBodyCard(
        4,
        "Thân bài 2 (Body Paragraph 2)",
        guide.body_2,
        guide.question_analysis.body_allocation.body_2_role_vi
      )}

      {/* Card 5: 2-Step Conclusion */}
      <Card className={`${pad} space-y-4`}>
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-xs font-bold text-white dark:bg-emerald-600">
            5
          </span>
          <div className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Kết bài 2 bước (Conclusion)
            </h3>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-sm leading-7 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              Bước 1 · Paraphrase Thesis
            </p>
            <p className="text-slate-800 dark:text-slate-100">
              {guide.conclusion.restatement_sentence}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-sm leading-7 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-sky-700 dark:text-sky-400">
              Bước 2 · Hệ quả / Triển vọng
            </p>
            <p className="text-slate-800 dark:text-slate-100">
              {guide.conclusion.implication_sentence}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 text-xs leading-6 text-slate-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
          <strong className="text-slate-900 dark:text-white">
            Kỹ thuật paraphrase Mở bài:{" "}
          </strong>
          {guide.conclusion.technique_note_vi}
        </div>
      </Card>

      {/* Card 6: Full Model Essay */}
      <Card className={`${pad} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-xs font-bold text-white">
              6
            </span>
            <div className="flex items-center gap-2">
              <BookOpenCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Bài mẫu hoàn chỉnh (Band 8.0–8.5)
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="default">{guide.word_count} words</Badge>
            <Button type="button" variant="outline" size="sm" onClick={handleCopyEssay}>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Đã sao chép" : "Sao chép bài mẫu"}
            </Button>
          </div>
        </div>

        {copyError && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400">{copyError}</p>
        )}

        <AnnotationSurface
          contextId={`wt2-guide:${contextSeed}:full-essay`}
          source="Writing Task 2 Band 8.5 Model Essay"
        >
          <div className="space-y-3.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/35 p-5 text-sm leading-7 text-slate-900 dark:border-emerald-900/70 dark:bg-emerald-950/25 dark:text-slate-100">
            {essayParagraphs.map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>
        </AnnotationSurface>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Mẹo: Bôi đen bất kỳ cụm từ học thuật nào trong bài mẫu để lưu nhanh vào bộ Flashcard cá nhân.
        </p>
      </Card>
    </div>
  );
}
