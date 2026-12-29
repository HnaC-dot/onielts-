"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileCheck2,
  Headphones,
  Mic,
  PenTool,
  Printer,
  Sparkles,
} from "lucide-react";
import {
  buildPredictedTrf,
  type FullMockBundle,
  type PredictedIeltsTrf,
} from "@/lib/mock-trf";
import { copyTextToClipboard } from "@/lib/clipboard";
import type { IeltsSkill } from "@/lib/types";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button, buttonVariants } from "./ui/button";
import {
  PUBLIC_SKILL_META,
  PublicBreadcrumb,
  PublicPageHeader,
  PublicPageShell,
} from "./public/page-shell";

const SKILL_CARDS_META: Array<{
  skill: IeltsSkill;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultMinutes: number;
}> = [
  { skill: "listening", label: "Listening", icon: Headphones, defaultMinutes: 30 },
  { skill: "reading", label: "Reading", icon: BookOpen, defaultMinutes: 60 },
  { skill: "writing", label: "Writing", icon: PenTool, defaultMinutes: 60 },
  { skill: "speaking", label: "Speaking", icon: Mic, defaultMinutes: 14 },
];

export function MockTestClient({
  isEn,
  isAuthenticated,
  bundles,
  overallTrf,
}: {
  isEn: boolean;
  isAuthenticated: boolean;
  bundles: FullMockBundle[];
  overallTrf: PredictedIeltsTrf;
}) {
  const [activeTab, setActiveTab] = useState<"bundles" | "trf">("bundles");
  const [selectedBundleId, setSelectedBundleId] = useState<string>("overall");
  const [copied, setCopied] = useState(false);

  const activeTrf = useMemo(() => {
    if (selectedBundleId === "overall") return overallTrf;
    const bundle = bundles.find((b) => b.id === selectedBundleId);
    if (!bundle) return overallTrf;
    return buildPredictedTrf({
      learnerName: overallTrf.learnerName,
      issuedDate: overallTrf.issuedDate,
      targetBand: overallTrf.targetBand,
      bands: {
        listening: bundle.slots.listening?.bandScore ?? null,
        reading: bundle.slots.reading?.bandScore ?? null,
        writing: bundle.slots.writing?.bandScore ?? null,
        speaking: bundle.slots.speaking?.bandScore ?? null,
      },
    });
  }, [selectedBundleId, bundles, overallTrf]);

  const handleCopyShare = async () => {
    const ok = await copyTextToClipboard(
      isEn ? activeTrf.shareTextEn : activeTrf.shareTextVi
    );
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <PublicPageShell pattern="workspace">
      <div className="print:hidden">
        <PublicBreadcrumb
          items={[
            { label: isEn ? "Home" : "Trang chủ", href: "/" },
            { label: isEn ? "IELTS Tests" : "Kho đề IELTS", href: "/tests" },
            { label: isEn ? "4-Skill Mock Test" : "Thi thử 4 kỹ năng" },
          ]}
        />
      </div>

      {/* Header (hidden when printing TRF certificate) */}
      <div className="print:hidden">
        <PublicPageHeader
          title={
            isEn
              ? "IELTS 4-Skill Mock Exams & Predicted TRF"
              : "Thi thử IELTS 4 kỹ năng & Phiếu điểm TRF"
          }
          description={
            isEn
              ? "Complete Listening, Reading, Writing, and Speaking together from the same Cambridge set and print your Predicted IELTS Test Report Form (TRF)."
              : "Ghép trọn bộ Listening, Reading, Writing và Speaking theo cùng 1 đề chuẩn thi máy (2h45p) và xuất Phiếu điểm dự kiến (Predicted TRF PDF)."
          }
          headingClassName="ht-tests-h1 text-2xl sm:text-3xl font-bold"
          actions={
            <div
              role="tablist"
              aria-label={isEn ? "Mock test view" : "Chế độ xem Thi thử"}
              className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "bundles"}
                onClick={() => setActiveTab("bundles")}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer tabular-nums ${
                  activeTab === "bundles"
                    ? "bg-emerald-700 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {isEn ? "4-Skill Sets" : "Bộ đề 4 kỹ năng"} ({bundles.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "trf"}
                onClick={() => setActiveTab("trf")}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                  activeTab === "trf"
                    ? "bg-emerald-700 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                {isEn ? "Predicted TRF PDF" : "Phiếu điểm TRF"}
              </button>
            </div>
          }
        />
      </div>

      {/* Tab 1: Full Mock Bundles */}
      {activeTab === "bundles" && (
        <div className="print:hidden space-y-4">
          {/* 3-step mock process guide */}
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              {
                step: "1",
                vi: "Chọn 1 bộ đề chuẩn Cambridge",
                en: "Pick a 4-skill Cambridge set",
                descVi: "Listening (30p), Reading (60p), Writing (60p) và Speaking (14p) được nhóm sẵn theo cùng bộ sách.",
                descEn: "Listening (30m), Reading (60m), Writing (60m) and Speaking (14m) grouped by collection.",
              },
              {
                step: "2",
                vi: "Làm từng kỹ năng và lưu tiến độ",
                en: "Complete skills at your own pace",
                descVi: "Điểm Band từng môn tự động đồng bộ và đánh dấu hoàn thành ngay trên thẻ bộ đề.",
                descEn: "Band scores sync automatically with completion badges on each skill slot.",
              },
              {
                step: "3",
                vi: "Xuất Phiếu điểm dự kiến TRF",
                en: "Export your Predicted TRF PDF",
                descVi: "Tính Overall chuẩn làm tròn .25/.75 và in hoặc chia sẻ kết quả theo thang CEFR.",
                descEn: "Official .25/.75 rounding with CEFR level ready to print or share.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-xs font-bold text-emerald-800 tabular-nums dark:bg-emerald-950/70 dark:text-emerald-300">
                  {item.step}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {isEn ? item.en : item.vi}
                  </p>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {isEn ? item.descEn : item.descVi}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {!isAuthenticated && (
            <Card className="flex flex-wrap items-center justify-between gap-3 border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-sm text-slate-700 dark:text-slate-300">
                {isEn
                  ? "Sign in to automatically track completion checkmarks and generate your personal Predicted IELTS TRF."
                  : "Đăng nhập để tự động lưu dấu tích hoàn thành từng kỹ năng và xuất Phiếu điểm dự kiến TRF mang tên bạn."}
              </p>
              <Link
                href="/auth?next=/mock-test"
                rel="nofollow"
                prefetch={false}
                className={buttonVariants({ size: "sm", className: "min-h-11" })}
              >
                {isEn ? "Sign in" : "Đăng nhập ngay"}
              </Link>
            </Card>
          )}

          {bundles.length === 0 ? (
            <Card className="p-8 text-center text-sm text-slate-500">
              {isEn
                ? "No multi-skill Cambridge mock sets are published yet."
                : "Chưa có bộ đề ghép đủ nhiều kỹ năng nào được xuất bản."}
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {bundles.map((bundle) => (
                <Card
                  key={bundle.id}
                  className="flex flex-col justify-between p-5 space-y-4 transition hover:border-emerald-400"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge className="tabular-nums">
                          {bundle.availableSkillsCount}/4{" "}
                          {isEn ? "skills" : "kỹ năng"}
                        </Badge>
                        {bundle.completedSkillsCount > 0 && (
                          <Badge variant="amber" className="tabular-nums">
                            {bundle.completedSkillsCount}/{bundle.availableSkillsCount}{" "}
                            {isEn ? "done" : "đã làm"}
                          </Badge>
                        )}
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />~{bundle.totalMinutes}{" "}
                        {isEn ? "min" : "phút"}
                      </span>
                    </div>

                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        {isEn ? bundle.titleEn : bundle.titleVi}
                      </h2>
                      {bundle.predictedOverall !== null && (
                        <p className="mt-0.5 text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                          {isEn
                            ? `Current Mock Overall: Band ${bundle.predictedOverall.toFixed(1)}`
                            : `Điểm Overall bộ đề này: Band ${bundle.predictedOverall.toFixed(1)}`}
                        </p>
                      )}
                    </div>

                    {/* 4-skill color-coded checklist */}
                    <div className="grid grid-cols-2 gap-2">
                      {SKILL_CARDS_META.map(({ skill, label, icon: Icon }) => {
                        const slot = bundle.slots[skill];
                        const meta = PUBLIC_SKILL_META[skill];
                        if (!slot) {
                          return (
                            <div
                              key={skill}
                              className="flex min-h-11 items-center justify-between rounded-xl border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-400 dark:border-slate-800"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                                {label}
                              </span>
                              <span>—</span>
                            </div>
                          );
                        }
                        return (
                          <Link
                            key={skill}
                            href={slot.href}
                            className={`flex min-h-11 items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                              slot.completed
                                ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:border-emerald-400 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                                : `border-slate-200 bg-white text-slate-700 ${meta.borderHoverCls} dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200`
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              {slot.completed ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                              ) : (
                                <Icon className={`h-3.5 w-3.5 ${meta.accentTextCls}`} aria-hidden="true" />
                              )}
                              {label}
                            </span>
                            <span className="font-bold tabular-nums">
                              {slot.bandScore !== null
                                ? slot.bandScore.toFixed(1)
                                : `${slot.durationMinutes}p`}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBundleId(bundle.id);
                        setActiveTab("trf");
                      }}
                      className="inline-flex min-h-11 items-center text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-400 cursor-pointer"
                    >
                      {isEn ? "View TRF for this set" : "Xem phiếu điểm TRF bộ này"}
                    </button>
                    <Link
                      href={bundle.nextSkillHref}
                      className={buttonVariants({ size: "sm", className: "min-h-11" })}
                    >
                      {isEn ? bundle.nextSkillLabelEn : bundle.nextSkillLabelVi}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2 (and always rendered when printing!): Predicted IELTS TRF Certificate */}
      <div className={activeTab === "trf" ? "space-y-4" : "hidden print:block"}>
        <div className="print:hidden flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex w-full min-w-0 flex-col gap-1.5 sm:w-auto sm:flex-row sm:items-center sm:gap-2">
            <label
              htmlFor="mock-trf-source-select"
              className="shrink-0 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              {isEn ? "Score source:" : "Nguồn điểm:"}
            </label>
            <select
              id="mock-trf-source-select"
              value={selectedBundleId}
              onChange={(e) => setSelectedBundleId(e.target.value)}
              className="h-10 w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900 sm:h-9 sm:w-auto sm:max-w-md dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="overall">
                {isEn
                  ? "My Overall Estimated Bands (All recent tests)"
                  : "Điểm ước tính tổng hợp của tôi (Tất cả bài gần nhất)"}
              </option>
              {bundles
                .filter((b) => b.completedSkillsCount > 0 || b.id === selectedBundleId)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {isEn ? b.titleEn : b.titleVi}{" "}
                    {b.completedSkillsCount > 0
                      ? `(${b.completedSkillsCount}/${b.availableSkillsCount})`
                      : isEn
                      ? "(Not attempted yet)"
                      : "(Chưa có điểm)"}
                  </option>
                ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleCopyShare} className="min-h-11">
              {copied ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copied
                ? isEn
                  ? "Copied summary!"
                  : "Đã sao chép kết quả!"
                : isEn
                ? "Copy share summary"
                : "Sao chép chia sẻ"}
            </Button>
            <Button type="button" size="sm" onClick={() => window.print()} className="min-h-11">
              <Printer className="h-4 w-4" />
              {isEn ? "Print / Export TRF PDF" : "In / Xuất Phiếu điểm PDF"}
            </Button>
          </div>
        </div>

        {/* Official-Style Printable TRF Certificate */}
        <div className="mx-auto max-w-3xl overflow-hidden rounded-3xl border-2 border-emerald-700/80 bg-white shadow-sm dark:border-emerald-700 dark:bg-slate-950 print:border-slate-900 print:shadow-none">
          <div className="bg-emerald-900 px-6 py-5 text-white print:bg-emerald-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-200">
                  Ôn IELTS · Onie Academic Practice
                </p>
                <h2 className="mt-1 text-xl font-extrabold tracking-tight sm:text-2xl">
                  PREDICTED IELTS TEST REPORT FORM (TRF)
                </h2>
              </div>
              <span className="rounded-xl border border-emerald-400/40 bg-white/10 px-3 py-1.5 text-xs font-extrabold">
                CEFR {activeTrf.cefr.level}
              </span>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            {/* Candidate Metadata */}
            <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900/60">
              <div>
                <p className="font-semibold uppercase tracking-wide text-slate-500">
                  {isEn ? "Candidate Name" : "Họ tên thí sinh"}
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                  {activeTrf.learnerName}
                </p>
              </div>
              <div>
                <p className="font-semibold uppercase tracking-wide text-slate-500">
                  {isEn ? "Report Date" : "Ngày xuất phiếu"}
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                  {activeTrf.issuedDate}
                </p>
              </div>
              <div>
                <p className="font-semibold uppercase tracking-wide text-slate-500">
                  {isEn ? "Target Band" : "Mục tiêu Band"}
                </p>
                <p className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  Band {activeTrf.targetBand.toFixed(1)}
                </p>
              </div>
            </div>

            {/* 4 Skills + Overall Box */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {(
                [
                  ["Listening", activeTrf.bands.listening],
                  ["Reading", activeTrf.bands.reading],
                  ["Writing", activeTrf.bands.writing],
                  ["Speaking", activeTrf.bands.speaking],
                ] as const
              ).map(([label, score]) => (
                <div
                  key={label}
                  className="rounded-2xl border border-slate-200 p-4 text-center dark:border-slate-800"
                >
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    {label}
                  </p>
                  <p className="mt-2 text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {score !== null ? score.toFixed(1) : "—"}
                  </p>
                </div>
              ))}

              <div className="col-span-2 rounded-2xl bg-emerald-700 p-4 text-center text-white sm:col-span-1">
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-100">
                  OVERALL
                </p>
                <p className="mt-2 text-4xl font-extrabold tabular-nums">
                  {activeTrf.overallBand !== null
                    ? activeTrf.overallBand.toFixed(1)
                    : "—"}
                </p>
              </div>
            </div>

            {/* CEFR & Commentary */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-1.5 dark:border-emerald-900/70 dark:bg-emerald-950/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                  {isEn ? activeTrf.cefr.labelEn : activeTrf.cefr.labelVi}
                </p>
                {activeTrf.targetGap !== null && (
                  <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    {activeTrf.targetGap <= 0
                      ? isEn
                        ? "Target Band achieved!"
                        : "Đã đạt mục tiêu Band!"
                      : isEn
                      ? `${activeTrf.targetGap.toFixed(1)} Band to target`
                      : `Còn cách mục tiêu ${activeTrf.targetGap.toFixed(1)} Band`}
                  </span>
                )}
              </div>
              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {isEn ? activeTrf.cefr.summaryEn : activeTrf.cefr.summaryVi}
              </p>
              {!activeTrf.isOfficialFourSkill && (
                <p className="pt-1 text-[11px] italic text-amber-800 dark:text-amber-300">
                  {isEn
                    ? `Note: Only ${activeTrf.completedSkillsCount}/4 skills are scored so far. Complete all 4 skills for an official 4-skill IELTS average.`
                    : `Lưu ý: Mới có điểm ${activeTrf.completedSkillsCount}/4 kỹ năng. Hoàn thành đủ cả 4 kỹ năng để tính Overall chuẩn IELTS (.25 → .5, .75 → .0).`}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-[11px] text-slate-500 dark:border-slate-800">
              <span>
                {isEn
                  ? "Practice estimate generated by Ôn IELTS (onielts.vn) — not an official British Council, IDP, or Cambridge certificate."
                  : "Phiếu điểm luyện tập dự kiến từ Ôn IELTS (onielts.vn) — KHÔNG phải chứng chỉ IELTS chính thức của British Council, IDP hay Cambridge."}
              </span>
              <span className="font-mono font-semibold">onielts.vn/mock-test</span>
            </div>
          </div>
        </div>
      </div>
    </PublicPageShell>
  );
}
