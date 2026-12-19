"use client";

import React, { useImperativeHandle, useState } from "react";
import { useLocale } from "next-intl";
import { Download, Flame, Loader2, Sparkles } from "lucide-react";
import { renderRoastCardPng, shareOrDownloadPngBlob } from "@/lib/share-card";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

export interface OnieRoastResult {
  roastHeadline: string;
  roastPoints: string[];
  seriousFix: string;
}

export interface OnieRoastPanelHandle {
  triggerRoast: () => void;
}

interface OnieRoastPanelProps {
  skill: "writing" | "speaking";
  promptText: string;
  answerText: string;
  bandScore: number;
  panelId?: string;
  actionRef?: React.RefObject<OnieRoastPanelHandle | null>;
}

export function OnieRoastPanel({
  skill,
  promptText,
  answerText,
  bandScore,
  panelId,
  actionRef,
}: OnieRoastPanelProps) {
  const locale = useLocale();
  const isEn = locale === "en";

  const [loading, setLoading] = useState(false);
  const [roast, setRoast] = useState<OnieRoastResult | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [downloading, setDownloading] = useState(false);

  const canRoast = answerText.trim().length >= 10;

  const handleTriggerRoast = async () => {
    if (!canRoast || loading) return;
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/onie/roast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skill,
          promptText: (promptText || `IELTS ${skill} task`).slice(0, 3000),
          answerText: answerText.slice(0, 8000),
          bandScore,
          locale: isEn ? "en" : "vi",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.roast) {
        setErrorMsg(
          data.error ||
            (isEn
              ? "Onie could not roast this response right now."
              : "Onie chưa thể Roast bài này lúc này. Vui lòng thử lại sau.")
        );
        return;
      }
      setRoast(data.roast);
    } catch {
      setErrorMsg(
        isEn
          ? "Network error while asking Onie for a Roast."
          : "Lỗi kết nối máy chủ khi gọi Onie Roast."
      );
    } finally {
      setLoading(false);
    }
  };

  useImperativeHandle(actionRef, () => ({
    triggerRoast: () => {
      if (!roast && !loading && canRoast) {
        void handleTriggerRoast();
      }
    },
  }));

  if (!canRoast) return null;

  const handleDownloadCard = async () => {
    if (!roast || downloading) return;
    setDownloading(true);
    try {
      const blob = await renderRoastCardPng({
        skill,
        quote: roast.roastHeadline,
        bandTip: roast.seriousFix,
        bandScore,
      });
      await shareOrDownloadPngBlob(
        blob,
        `onie-roast-${skill}-band-${bandScore.toFixed(1)}.png`,
        {
          title: isEn ? "Onie Examiner Roast" : "Onie Giám khảo Roast",
          text: roast.roastHeadline,
        }
      );
    } catch {
      setErrorMsg(
        isEn
          ? "Could not generate share card image."
          : "Không thể xuất ảnh thẻ Roast trên trình duyệt này."
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Card
      id={panelId}
      className="scroll-mt-24 overflow-hidden border-amber-200/90 bg-gradient-to-br from-amber-50/70 via-white to-emerald-50/40 p-4 sm:p-5 dark:border-amber-900/60 dark:from-amber-950/25 dark:via-slate-900 dark:to-emerald-950/20"
    >
      {!roast ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600 dark:bg-amber-950/70 dark:text-amber-400">
              <Flame className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {isEn ? "Onie Examiner Roast Mode" : "Chế độ Onie Giám khảo Roast"}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {isEn
                  ? "Want witty, sharp feedback on clichés & word repetition plus a shareable 4:5 card?"
                  : "Thử nghe Onie cà khịa cực duyên đúng lỗi lặp từ, mở bài sáo rỗng và tặng bản nâng cấp Band 7.5–8.0."}
              </p>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            disabled={loading}
            onClick={() => void handleTriggerRoast()}
            className="shrink-0 bg-amber-600 text-white hover:bg-amber-700"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Flame className="h-4 w-4" />
            )}
            {loading
              ? isEn
                ? "Onie is sharpening comments..."
                : "Onie đang soi bài..."
              : isEn
              ? "🔥 Roast My Answer"
              : "🔥 Nhờ Onie Roast bài này"}
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                <Flame className="h-3 w-3" />
                {isEn ? "Onie Examiner Roast" : "Onie Giám khảo Roast"} · Band {bandScore.toFixed(1)}
              </span>
              <h3 className="text-base sm:text-lg font-extrabold leading-snug text-slate-900 dark:text-white">
                “{roast.roastHeadline}”
              </h3>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={downloading}
              onClick={() => void handleDownloadCard()}
              className="shrink-0"
            >
              {downloading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {isEn ? "Download Roast Card (4:5)" : "Tải thẻ Roast (4:5)"}
            </Button>
          </div>

          <ul className="space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
            {roast.roastPoints.map((pt, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 rounded-xl border border-amber-200/70 bg-white/90 px-3.5 py-2.5 dark:border-amber-900/50 dark:bg-slate-950/60"
              >
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-[11px] font-extrabold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                  {idx + 1}
                </span>
                <span className="leading-relaxed">{pt}</span>
              </li>
            ))}
          </ul>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs sm:text-sm space-y-1 dark:border-emerald-900 dark:bg-emerald-950/40">
            <p className="inline-flex items-center gap-1.5 font-extrabold text-emerald-800 dark:text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              {isEn ? "Band 7.5–8.0 Serious Fix" : "Bản nâng cấp nghiêm túc Band 7.5–8.0"}
            </p>
            <p className="leading-relaxed text-slate-800 dark:text-slate-100">
              {roast.seriousFix}
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <p className="mt-2.5 text-xs font-medium text-red-600 dark:text-red-400">
          {errorMsg}
        </p>
      )}
    </Card>
  );
}
