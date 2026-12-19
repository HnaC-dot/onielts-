"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Flame,
  Loader2,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import {
  buildSampleWrappedData,
  type MonthlyWrappedData,
  type WrappedSkillKey,
} from "@/lib/wrapped-shared";
import { renderWrappedSlidePng, shareOrDownloadPngBlob } from "@/lib/share-card";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

interface WrappedClientProps {
  data: MonthlyWrappedData;
  isAuthenticated: boolean;
  userName?: string | null;
}

const SKILL_LABELS: Record<WrappedSkillKey, { vi: string; en: string }> = {
  reading: { vi: "Reading", en: "Reading" },
  listening: { vi: "Listening", en: "Listening" },
  writing: { vi: "Writing", en: "Writing" },
  speaking: { vi: "Speaking", en: "Speaking" },
  vocab: { vi: "VocabLoop", en: "VocabLoop" },
};

interface StorySlideSpec {
  id: string;
  accent: string;
  gradient: string;
  eyebrow: string;
  headline: string;
  bigStat: string;
  subtext: string;
  detailLine?: string;
  mascotSrc: string;
}

export function WrappedClient({
  data,
  isAuthenticated,
  userName,
}: WrappedClientProps) {
  const locale = useLocale();
  const isEn = locale === "en";

  const [previewSample, setPreviewSample] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const touchStartXRef = useRef<number | null>(null);

  const activeData = previewSample ? buildSampleWrappedData(data.monthKey) : data;
  const showEmptyInvite = !activeData.hasRealData;

  const monthLabel = isEn ? activeData.monthLabelEn : activeData.monthLabelVi;
  const strongestLabel = isEn
    ? SKILL_LABELS[activeData.strongestSkill].en
    : SKILL_LABELS[activeData.strongestSkill].vi;

  const slides: StorySlideSpec[] = [
    {
      id: "peak-time",
      accent: "#059669",
      gradient: "from-emerald-950 via-emerald-900 to-slate-950",
      eyebrow: isEn ? `Slide 1/4 · ${monthLabel}` : `Slide 1/4 · ${monthLabel}`,
      headline: isEn ? activeData.peakTitleEn : activeData.peakTitleVi,
      bigStat: isEn
        ? `${activeData.totalTestsAndSkills} tests`
        : `${activeData.totalTestsAndSkills} bài luyện`,
      subtext: isEn
        ? `Peak study window: ${activeData.peakWindowLabelEn} · ${activeData.totalActivities} total learning actions this month.`
        : `Khung giờ vàng: ${activeData.peakWindowLabelVi} · Tổng ${activeData.totalActivities} lượt luyện đề & sạc từ trong tháng.`,
      detailLine: userName
        ? isEn
          ? `Prepared by Onie for ${userName}`
          : `Onie tổng kết riêng cho ${userName}`
        : undefined,
      mascotSrc:
        activeData.peakBucket === "night_owl"
          ? "/images/mascot/sleep.webp?v=3"
          : "/images/mascot/reading.webp?v=3",
    },
    {
      id: "strongest-skill",
      accent: "#0d9488",
      gradient: "from-teal-950 via-emerald-900 to-slate-950",
      eyebrow: isEn ? "Slide 2/4 · Top Skill & Band" : "Slide 2/4 · Kỹ năng & Band",
      headline: isEn
        ? `Top Skill: ${strongestLabel}`
        : `Kỹ năng cày mạnh nhất: ${strongestLabel}`,
      bigStat:
        activeData.averageBand !== null
          ? `Band ${activeData.averageBand.toFixed(1)}`
          : `${activeData.strongestSkillCount}x`,
      subtext:
        activeData.averageBand !== null
          ? isEn
            ? `Average Band across your graded tests & submissions (${activeData.strongestSkillCount} sessions in ${strongestLabel}).`
            : `Band trung bình các bài đã chấm trong tháng (${activeData.strongestSkillCount} lượt cày ${strongestLabel}).`
          : isEn
          ? `You focused ${activeData.strongestSkillCount} times on ${strongestLabel} — complete a timed test to unlock your monthly Band average!`
          : `Bạn đã cày ${activeData.strongestSkillCount} lượt ${strongestLabel} — làm thêm 1 đề chấm điểm để mở khóa Band trung bình tháng!`,
      mascotSrc: "/images/mascot/football.webp?v=3",
    },
    {
      id: "vocab-stubborn",
      accent: "#d97706",
      gradient: "from-slate-950 via-emerald-950 to-amber-950",
      eyebrow: isEn ? "Slide 3/4 · VocabLoop Charging" : "Slide 3/4 · Trạm Sạc Từ",
      headline: activeData.stubbornWord
        ? isEn
          ? `Most Stubborn Word: "${activeData.stubbornWord.term}"`
          : `Từ "cứng đầu" nhất tháng: "${activeData.stubbornWord.term}"`
        : isEn
        ? "Vocabulary Energy Charged"
        : "Tổng từ vựng đã sạc trong tháng",
      bigStat: isEn
        ? `${activeData.totalVocabReviewed} cards`
        : `${activeData.totalVocabReviewed} lượt sạc`,
      subtext: activeData.stubbornWord
        ? isEn
          ? `"${activeData.stubbornWord.term}" (${activeData.stubbornWord.definitionVi}) tripped you up ${activeData.stubbornWord.lapses}x — Onie has queued Keyword rescue!`
          : `"${activeData.stubbornWord.term}" (${activeData.stubbornWord.definitionVi}) làm khó bạn ${activeData.stubbornWord.lapses} lần — vào VocabLoop giải cứu ngay!`
        : isEn
        ? `Current vocab streak: ${activeData.vocabStreak} days · ${activeData.vocabXp} XP earned.`
        : `Chuỗi sạc từ: ${activeData.vocabStreak} ngày · Tổng ${activeData.vocabXp} XP.`,
      mascotSrc: "/images/mascot/milk-tea.webp?v=3",
    },
    {
      id: "recap-card",
      accent: "#059669",
      gradient: "from-emerald-900 via-emerald-950 to-slate-950",
      eyebrow: isEn ? `Slide 4/4 · Monthly Recap` : `Slide 4/4 · Thẻ tổng kết tháng`,
      headline: isEn
        ? `${activeData.peakTitleEn} · ${strongestLabel}`
        : `${activeData.peakTitleVi} · Top ${strongestLabel}`,
      bigStat:
        activeData.averageBand !== null
          ? `Band ${activeData.averageBand.toFixed(1)}`
          : `${activeData.totalActivities} lượt`,
      subtext: isEn
        ? `${activeData.totalTestsAndSkills} IELTS tasks · ${activeData.totalVocabReviewed} VocabLoop charges · ${activeData.vocabStreak}-day streak on onielts.vn.`
        : `${activeData.totalTestsAndSkills} bài luyện IELTS · ${activeData.totalVocabReviewed} lượt sạc từ · Chuỗi ${activeData.vocabStreak} ngày trên onielts.vn.`,
      mascotSrc: "/images/mascot/celebrate.webp?v=3",
    },
  ];

  // Keyboard navigation Left/Right
  useEffect(() => {
    if (showEmptyInvite) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setSlideIdx((i) => Math.min(3, i + 1));
      if (e.key === "ArrowLeft") setSlideIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showEmptyInvite]);

  const currentSlide = slides[slideIdx] ?? slides[0];

  const handleDownloadSlide = async () => {
    if (downloading) return;
    setDownloading(true);
    setDownloadError("");
    try {
      const exportMonthLabel = activeData.isSample
        ? `${monthLabel} (${isEn ? "Sample" : "Bản mẫu"})`
        : monthLabel;
      const blob = await renderWrappedSlidePng({
        monthLabel: exportMonthLabel,
        headline: currentSlide.headline,
        bigStat: currentSlide.bigStat,
        subtext: currentSlide.subtext,
        accent: currentSlide.accent,
      });
      await shareOrDownloadPngBlob(
        blob,
        `ielts-wrapped-${activeData.monthKey}-slide-${slideIdx + 1}.png`,
        {
          title: `IELTS Wrapped · ${monthLabel}`,
          text: `${currentSlide.headline} — onielts.vn/wrapped`,
        }
      );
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

  if (showEmptyInvite) {
    return (
      <Card className="mx-auto max-w-lg p-7 sm:p-9 text-center space-y-5 border-emerald-200 dark:border-emerald-900">
        <div className="mx-auto h-24 w-24 overflow-hidden rounded-3xl border border-emerald-200 bg-emerald-50/70 p-2 dark:border-emerald-800 dark:bg-emerald-950/40">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/mascot/reading.webp?v=3"
            alt="Onie"
            className="h-full w-full object-contain"
          />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            IELTS Wrapped · {monthLabel}
          </span>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            {isEn
              ? "Complete 1 practice session to unlock your Wrapped!"
              : "Hoàn thành 1 bài luyện tập để mở khóa IELTS Wrapped tháng này!"}
          </h2>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {isAuthenticated
              ? isEn
                ? "Finish any Reading, Listening, Writing, Speaking task or a 3-minute VocabLoop charge to generate your real monthly Story recap."
                : "Chỉ cần hoàn thành 1 bài Reading, Listening, Writing, Speaking hoặc 1 phiên sạc từ VocabLoop là Onie sẽ tự tổng hợp bộ 4 slide Story 9:16 của riêng bạn."
              : isEn
              ? "Sign in and complete 1 practice session to generate your personal Wrapped — or preview a live sample Story right now!"
              : "Đăng nhập và hoàn thành 1 bài luyện tập để nhận bảng tổng kết thật — hoặc bấm xem thử bản mẫu 4 slide Story ngay bên dưới!"}
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Button
            type="button"
            onClick={() => {
              setSlideIdx(0);
              setPreviewSample(true);
            }}
          >
            <Eye className="h-4 w-4" />
            {isEn ? "Preview Sample Story" : "Xem thử bản mẫu"}
          </Button>
          <Link
            href={isAuthenticated ? "/tests" : "/auth?next=/wrapped"}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-800 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {isAuthenticated
              ? isEn
                ? "Start 1 Practice Test"
                : "Làm ngay 1 đề luyện tập"
              : isEn
              ? "Sign in"
              : "Đăng nhập"}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      {activeData.isSample && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <span>
            {isEn
              ? "Previewing Sample Wrapped Story"
              : "Đang xem thử Bản mẫu IELTS Wrapped"}
          </span>
          <button
            type="button"
            onClick={() => setPreviewSample(false)}
            className="font-extrabold underline cursor-pointer"
          >
            {isEn ? "Exit sample" : "Thoát bản mẫu"}
          </button>
        </div>
      )}

      {/* 9:16 Vertical Story Card Frame (tap left/right half or swipe like Instagram/TikTok Stories) */}
      <div
        onClick={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest("button, a")) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = e.clientX - rect.left;
          if (relX < rect.width * 0.35) {
            setSlideIdx((i) => Math.max(0, i - 1));
          } else {
            setSlideIdx((i) => Math.min(3, i + 1));
          }
        }}
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const startX = touchStartXRef.current;
          touchStartXRef.current = null;
          if (startX === null) return;
          const endX = e.changedTouches[0]?.clientX ?? startX;
          const dx = endX - startX;
          if (Math.abs(dx) < 42) return;
          if (dx < 0) {
            setSlideIdx((i) => Math.min(3, i + 1));
          } else {
            setSlideIdx((i) => Math.max(0, i - 1));
          }
        }}
        className={`relative flex aspect-[9/16] max-h-[76dvh] w-full flex-col justify-between overflow-hidden rounded-[2rem] border border-emerald-500/30 bg-gradient-to-br ${currentSlide.gradient} p-6 text-white shadow-2xl select-none cursor-pointer`}
      >
        {/* Top Story Segmented Progress Bars */}
        <div className="space-y-4 z-10">
          <div className="grid grid-cols-4 gap-1.5">
            {slides.map((sl, idx) => (
              <button
                key={sl.id}
                type="button"
                aria-label={`Slide ${idx + 1}`}
                onClick={() => setSlideIdx(idx)}
                className="h-1.5 overflow-hidden rounded-full bg-white/25 cursor-pointer"
              >
                <span
                  className={`block h-full rounded-full bg-white transition-all duration-300 ${
                    idx <= slideIdx ? "w-full" : "w-0"
                  }`}
                />
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-200">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1">
              <Sparkles className="h-3 w-3 text-emerald-300" />
              {currentSlide.eyebrow}
            </span>
            <span className="font-mono opacity-80">onielts.vn</span>
          </div>
        </div>

        {/* Center Hero Content */}
        <div className="z-10 my-auto space-y-5 text-center">
          <div className="mx-auto h-24 w-24 overflow-hidden rounded-3xl border border-white/20 bg-white/95 p-1.5 shadow-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={currentSlide.mascotSrc}
              alt="Onie"
              className="h-full w-full object-contain"
            />
          </div>

          <h2 className="text-balance text-2xl font-extrabold leading-tight tracking-tight">
            {currentSlide.headline}
          </h2>

          <div className="rounded-3xl border border-white/15 bg-white/95 p-5 text-slate-900 shadow-lg">
            <p className="text-3xl sm:text-4xl font-black tracking-tight text-emerald-800">
              {currentSlide.bigStat}
            </p>
            <p className="mt-2.5 text-xs sm:text-sm font-medium leading-relaxed text-slate-600">
              {currentSlide.subtext}
            </p>
          </div>

          {slideIdx === 3 && (
            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold text-emerald-100">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1">
                <Trophy className="h-3 w-3 text-amber-300" />
                {strongestLabel}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1">
                <Flame className="h-3 w-3 text-amber-300" />
                {activeData.vocabStreak} {isEn ? "days" : "ngày"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1">
                <Zap className="h-3 w-3 text-emerald-300" />
                {activeData.vocabXp} XP
              </span>
            </div>
          )}

          {currentSlide.detailLine && (
            <p className="text-xs font-medium text-emerald-200/80">
              {currentSlide.detailLine}
            </p>
          )}
        </div>

        {/* Bottom Navigation Bar inside Story */}
        <div className="z-10 flex items-center justify-between gap-2 pt-2">
          <button
            type="button"
            disabled={slideIdx === 0}
            onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
            aria-label={isEn ? "Previous slide" : "Slide trước"}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-35 cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          {slideIdx === 3 ? (
            <Button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadSlide()}
              className="flex-1 bg-white text-emerald-900 hover:bg-emerald-50 font-extrabold"
            >
              {downloading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {isEn ? "Download Story (9:16)" : "Tải ảnh Story 9:16"}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => setSlideIdx((i) => Math.min(3, i + 1))}
              className="flex-1 bg-emerald-500 text-white hover:bg-emerald-400 font-extrabold"
            >
              {isEn ? "Next Slide" : "Slide tiếp theo"}
              <ChevronRight className="h-4 w-4" />
            </Button>
          )}

          <button
            type="button"
            disabled={slideIdx === 3}
            onClick={() => setSlideIdx((i) => Math.min(3, i + 1))}
            aria-label={isEn ? "Next slide" : "Slide tiếp"}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-35 cursor-pointer"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Download current slide shortcut + Quick Next CTA */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={downloading}
          onClick={() => void handleDownloadSlide()}
        >
          {downloading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4 text-emerald-600" />
          )}
          {isEn
            ? `Save Slide ${slideIdx + 1} PNG`
            : `Tải ảnh Slide ${slideIdx + 1} (9:16)`}
        </Button>

        <Link
          href="/flashcards"
          className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-400"
        >
          {isEn ? "Charge VocabLoop" : "Vào Trạm Sạc Từ VocabLoop"}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {downloadError && (
        <p className="text-center text-xs font-medium text-red-600 dark:text-red-400">
          {downloadError}
        </p>
      )}
    </div>
  );
}
