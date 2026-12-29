"use client";

import type { UsageCheckResult } from "@/lib/usage-limits";
import { reportMascotActivity } from "@/lib/mascot-activity";
import { AnnotationSurface } from "@/components/exam/annotation-surface";
import React, { useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { AlertTriangle, BookmarkCheck, Lightbulb, Loader2, Sparkles, Volume2 } from "lucide-react";
import { speakEnglish } from "@/lib/audio-recorder";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PaywallModal } from "@/components/paywall-modal";
import { PublicBreadcrumb, PublicPageHeader, PublicPageShell, publicPageStyles as ps } from "@/components/public/page-shell";

interface SpeakingGenResult {
  partTitle: string;
  cueCardBullets?: string[];
  items: {
    question: string;
    strategy_vi: string;
    idea_bullets_vi: string[];
    sample_answer_en: string;
    spoken_phrases: {
      phrase: string;
      usage_note_vi: string;
    }[];
    avoid_trap_vi: string;
  }[];
}

export default function SpeakingGeneratorPage() {
  const locale = useLocale();
  const isEn = locale === "en";

  const [part, setPart] = useState<"part_1" | "part_2" | "part_3">("part_2");
  const [topic, setTopic] = useState("Learning a practical new skill");
  const [result, setResult] = useState<SpeakingGenResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [loginRequired, setLoginRequired] = useState(false);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [blockedUsage, setBlockedUsage] = useState<UsageCheckResult | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    reportMascotActivity("working");
    setLoading(true);
    setError("");
    setLoginRequired(false);
    try {
      const res = await fetch("/api/speaking/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ part, topic }),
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
        setError(
          data.error ||
            (isEn ? "Speaking sample generator is temporarily unavailable." : "Không thể tạo bộ câu hỏi mẫu lúc này.")
        );
        return;
      }
      setResult(data.result);
      if (data.result) reportMascotActivity("complete");
    } catch {
      setError(isEn ? "Network connection error." : "Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicPageShell width="medium" pattern="workspace">
      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: "Speaking", href: "/speaking" },
          { label: isEn ? "Sample Generator" : "Tạo câu trả lời mẫu" },
        ]}
      />

      <PublicPageHeader
        title={isEn ? "Speaking samples and cue cards by Onie" : "Trình tạo đề & câu trả lời mẫu Speaking Parts 1–3"}
        description={
          isEn
            ? "Create original Part 1 Q&As, Part 2 Cue Cards, and Part 3 discussions with Band 8.5 answers and audio playback."
            : "Tạo câu hỏi Part 1, thẻ Cue Card Part 2 và câu hỏi thảo luận Part 3 chuẩn Band 8.5 kèm giọng đọc mẫu."
        }
        headingClassName="ht-pages-h1 text-2xl sm:text-3xl font-bold"
        actions={
          <Link href="/speaking" className={ps.utilityLink}>
            {isEn ? "Speaking Tests" : "Kho đề Speaking"}
          </Link>
        }
      />

      <Card className="p-5 sm:p-6">
        <form onSubmit={handleGenerate} className="grid gap-4 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-4">
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
              Speaking Part
            </label>
            <select
              value={part}
              onChange={(e) => setPart(e.target.value as typeof part)}
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="part_1">Part 1 — Everyday Q&A</option>
              <option value="part_2">Part 2 — Cue Card (2 mins)</option>
              <option value="part_3">Part 3 — Abstract Discussion</option>
            </select>
          </div>
          <div className="sm:col-span-5">
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
              {isEn ? "Topic" : "Chủ đề muốn luyện"}
            </label>
            <input
              type="text"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="sm:col-span-3">
            <Button type="submit" size="lg" id="generate-speaking-btn" disabled={loading} className="min-h-11 w-full">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {isEn ? "Generate" : "Tạo mẫu"}
            </Button>
          </div>
        </form>
      </Card>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <span>{error}</span>
          {loginRequired && (
            <Link
              href="/auth?next=%2Fspeaking%2Fgenerator"
              rel="nofollow"
              prefetch={false}
              className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              {isEn ? "Sign in now" : "Đăng nhập ngay"}
            </Link>
          )}
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">{result.partTitle}</h2>

          {result.cueCardBullets && result.cueCardBullets.length > 0 && (
            <AnnotationSurface contextId={`speaking:cue:${result.partTitle}:${result.cueCardBullets[0]}`} source={result.partTitle}>
              <Card className="border-emerald-200 bg-emerald-50/40 p-5 dark:border-emerald-900 dark:bg-emerald-950/30">
              <p className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
                Cue Card — You should say:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-800 dark:text-slate-200">
                {result.cueCardBullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
              </Card>
            </AnnotationSurface>
          )}

          {result.items.map((item, idx) => (
            <AnnotationSurface
              key={idx}
              contextId={`speaking:sample:${item.question}:${item.sample_answer_en.slice(0, 80)}`}
              source={`${result.partTitle} · Q${idx + 1}`}
            >
              <Card className="p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Q{idx + 1}: {item.question}
                  </h3>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => speakEnglish(item.sample_answer_en)}
                  >
                    <Volume2 className="h-3.5 w-3.5 text-emerald-600" />
                    {isEn ? "Listen" : "Nghe đọc mẫu"}
                  </Button>
                </div>

                {/* Strategy + Idea Bullets */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-3.5 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/20">
                    <p className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                      <Lightbulb className="h-3.5 w-3.5 shrink-0" />
                      {isEn ? "Answer Strategy" : "Chiến lược trả lời"}
                    </p>
                    <p className="mt-1.5 leading-relaxed text-slate-700 dark:text-slate-200">
                      {item.strategy_vi}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
                    <p className="font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                      {isEn ? "Idea Bullets (Practice First)" : "Gợi ý ý tưởng để tự nói"}
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                      {item.idea_bullets_vi.map((bullet, bIdx) => (
                        <li key={bIdx}>{bullet}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Natural Band 8.0+ Spoken Sample */}
                <div className="rounded-xl border border-emerald-200/80 bg-white p-4 text-sm leading-7 text-slate-800 dark:border-emerald-900/50 dark:bg-slate-950 dark:text-slate-200">
                  <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                    {isEn ? "Band 8.0+ Natural Spoken Answer" : "Bài mẫu văn nói Band 8.0+ tự nhiên"}
                  </p>
                  <p>{item.sample_answer_en}</p>
                </div>

                {/* Spoken Phrases with Usage Notes */}
                {item.spoken_phrases.length > 0 && (
                  <div className="space-y-2">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                      <BookmarkCheck className="h-3.5 w-3.5 shrink-0" />
                      {isEn
                        ? "Natural Spoken Phrases"
                        : "Cụm từ văn nói ăn điểm (bôi đen để lưu Flashcard)"}
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {item.spoken_phrases.map((sp, sIdx) => (
                        <div
                          key={`${sp.phrase}-${sIdx}`}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/50"
                        >
                          <p className="font-bold text-emerald-700 dark:text-emerald-400">
                            {sp.phrase}
                          </p>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                            {sp.usage_note_vi}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Avoid Trap Callout */}
                <div className="flex items-start gap-2 rounded-xl border border-amber-200/90 bg-amber-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-100">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <p>
                    <strong className="font-bold">
                      {isEn ? "Avoid this trap: " : "Lỗi hay mắc cần tránh: "}
                    </strong>
                    {item.avoid_trap_vi}
                  </p>
                </div>
              </Card>
            </AnnotationSurface>
          ))}
        </div>
      )}

      <PaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)}
        skill="generator" usage={blockedUsage} />
    </PublicPageShell>
  );
}
