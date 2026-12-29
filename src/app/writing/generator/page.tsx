"use client";

import type { UsageCheckResult } from "@/lib/usage-limits";
import { reportMascotActivity } from "@/lib/mascot-activity";
import { AnnotationSurface } from "@/components/exam/annotation-surface";
import React, { useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { Check, Copy, Loader2, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PaywallModal } from "@/components/paywall-modal";
import { WritingTask2GuideView } from "@/components/writing/WritingTask2GuideView";
import type { WritingTask2Guide } from "@/lib/writing-task2-guide";
import { PublicBreadcrumb, PublicPageHeader, PublicPageShell, publicPageStyles as ps } from "@/components/public/page-shell";

interface GeneratedSample {
  title: string;
  outlineVi: string[];
  sampleEssay: string;
  wordCount: number;
  keyVocab: { phrase: string; meaningVi: string }[];
  examinerNoteVi: string;
}

export default function WritingGeneratorPage() {
  const locale = useLocale();
  const isEn = locale === "en";

  const [taskType, setTaskType] = useState<"academic_t1" | "general_t1" | "task_2">("task_2");
  const [topic, setTopic] = useState(
    "Artificial intelligence is increasingly used in classrooms and universities. Do the benefits outweigh the drawbacks?"
  );
  const [stance, setStance] = useState("balanced");
  const [sample, setSample] = useState<GeneratedSample | null>(null);
  const [task2Guide, setTask2Guide] = useState<WritingTask2Guide | null>(null);
  const [task2Cached, setTask2Cached] = useState(false);
  const [task2CacheSlug, setTask2CacheSlug] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [loginRequired, setLoginRequired] = useState(false);
  const [copied, setCopied] = useState(false);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [blockedUsage, setBlockedUsage] = useState<UsageCheckResult | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    reportMascotActivity("working");
    setLoading(true);
    setError("");
    setLoginRequired(false);
    try {
      if (taskType === "task_2") {
        const res = await fetch("/api/writing/task2-guide", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: topic }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 402 || data.limitReached) {
          setBlockedUsage(data.usage ?? null);
          setPaywallOpen(true);
          return;
        }
        if (!res.ok) {
          if (res.status === 401 || data.loginRequired) {
            setLoginRequired(true);
          }
          setError(data.error || "Không thể tạo bài hướng dẫn & bài mẫu Task 2.");
          return;
        }
        setSample(null);
        setTask2Guide(data.guide);
        if (data.guide) reportMascotActivity("complete");
        setTask2Cached(Boolean(data.cached));
        setTask2CacheSlug(typeof data.cacheSlug === "string" ? data.cacheSlug : undefined);
        return;
      }

      const res = await fetch("/api/writing/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskType, topic, stance }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 402 || data.limitReached) {
        setBlockedUsage(data.usage ?? null);
        setPaywallOpen(true);
        return;
      }
      if (!res.ok) {
        if (res.status === 401 || data.loginRequired) {
          setLoginRequired(true);
        }
        setError(data.error || "Không thể tạo bài mẫu.");
        return;
      }
      setTask2Guide(null);
      setSample(data.sample);
      if (data.sample) reportMascotActivity("complete");
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicPageShell width="medium" pattern="workspace">
      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: "Writing", href: "/writing" },
          { label: isEn ? "Band 9 Generator" : "Tạo bài mẫu Band 9" },
        ]}
      />

      <PublicPageHeader
        title={isEn ? "Band 9 IELTS Writing Sample Generator" : "Trình tạo bài mẫu Writing Band 9.0"}
        description={
          isEn
            ? "Generate an original Band 9 model essay with Vietnamese outline, C1/C2 vocabulary list, and examiner notes."
            : "Tạo bài mẫu gốc chuẩn Band 9.0 kèm dàn ý tiếng Việt, bảng cụm từ C1/C2 và nhận xét giám khảo."
        }
        headingClassName="ht-pages-h1 text-2xl sm:text-3xl font-bold"
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/writing" className={ps.utilityLink}>
              {isEn ? "Writing Tests" : "Kho đề Writing"}
            </Link>
            <Link href="/writing/exercises" className={ps.utilityLink}>
              {isEn ? "Sentence Exercises" : "Nâng cấp câu"}
            </Link>
          </div>
        }
      />

      <Card className="p-5 sm:p-6">
        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isEn ? "Task Type" : "Dạng bài"}
              </label>
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as typeof taskType)}
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="task_2">Writing Task 2 (Essay)</option>
                <option value="academic_t1">Academic Writing Task 1 (Chart/Process)</option>
                <option value="general_t1">General Training Task 1 (Letter)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isEn ? "Perspective / Tone" : "Lập trường / Sắc thái"}
              </label>
              <select
                value={stance}
                onChange={(e) => setStance(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="balanced">Cân bằng có lập trường rõ (Balanced)</option>
                <option value="strongly_agree">Đồng tình mạnh mẽ (Strongly Agree)</option>
                <option value="critical">Phản biện chuyên sâu (Critical)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
              {isEn ? "Writing Topic / Prompt" : "Nhập đề bài Writing"}
            </label>
            <textarea
              rows={3}
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          {error && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              <span>{error}</span>
              {loginRequired && (
                <Link
                  href="/auth?next=%2Fwriting%2Fgenerator"
                  rel="nofollow"
                  prefetch={false}
                  className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  {isEn ? "Sign in now" : "Đăng nhập ngay"}
                </Link>
              )}
            </div>
          )}

          <Button type="submit" size="lg" id="generate-band9-btn" disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {isEn ? "Generate Band 9 Sample" : "Tạo bài mẫu Band 9.0"}
          </Button>
        </form>
      </Card>

      {task2Guide && (
        <WritingTask2GuideView
          guide={task2Guide}
          cached={task2Cached}
          cacheSlug={task2CacheSlug}
        />
      )}

      {sample && (
        <div className="space-y-5">
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">{sample.title}</h2>
                <Badge>{sample.wordCount} words</Badge>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(sample.sampleEssay);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  } catch {
                    setError(
                      isEn
                        ? "Could not access clipboard."
                        : "Không thể truy cập clipboard. Vui lòng sao chép thủ công."
                    );
                  }
                }}
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Đã sao chép" : "Sao chép"}
              </Button>
            </div>

            <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
              <p className="text-xs font-bold uppercase text-slate-500">
                {isEn ? "Essay Outline" : "Dàn ý triển khai"}
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-700 dark:text-slate-300">
                {sample.outlineVi.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
            </div>

            <AnnotationSurface contextId={`writing:sample:${sample.title}:${sample.sampleEssay.slice(0, 90)}`} source={sample.title}>
              <div className="whitespace-pre-line rounded-xl border border-emerald-200 bg-emerald-50/40 p-5 text-sm leading-7 text-slate-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-slate-100">
              <p>{sample.sampleEssay}</p>
              </div>
            </AnnotationSurface>

            <div className="rounded-xl bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-950 dark:bg-amber-950/40 dark:text-amber-200">
              <strong>{isEn ? "Examiner Note: " : "Ghi chú từ giám khảo: "}</strong>
              {sample.examinerNoteVi}
            </div>
          </Card>

          <Card className="p-6">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isEn ? "Band 8–9 Vocabulary & Collocations" : "Từ vựng & Collocations ăn điểm (bôi đen để lưu Flashcard)"}
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {sample.keyVocab.map((v, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  <p className="font-bold text-emerald-700 dark:text-emerald-400">{v.phrase}</p>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-400">{v.meaningVi}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      <PaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)}
        skill="generator" usage={blockedUsage} />
    </PublicPageShell>
  );
}
