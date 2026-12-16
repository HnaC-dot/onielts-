"use client";

import React, { useEffect, useState } from "react";
import { Check, Share2, Swords, Trophy } from "lucide-react";
import { copyTextToClipboard } from "@/lib/clipboard";
import {
  buildChallengeInviteMessage,
  buildExamChallengeUrl,
  compareAgainstChallenge,
  parseExamChallengeParams,
  type ExamChallengePayload,
} from "@/lib/exam-challenge";
import { Button } from "@/components/ui/button";

export function ChallengeInviteButton({
  pathname,
  testTitle,
  bandScore,
  rawScore,
  maxScore,
  durationSeconds,
  isEn = false,
  className = "",
  variant = "outline",
}: {
  pathname: string;
  testTitle: string;
  bandScore?: number | null;
  rawScore?: number | null;
  maxScore?: number | null;
  durationSeconds?: number | null;
  isEn?: boolean;
  className?: string;
  variant?: "outline" | "default" | "secondary";
}) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleCopyChallenge = async () => {
    if (busy || typeof window === "undefined") return;
    setBusy(true);
    try {
      let challengerName = isEn ? "Your friend" : "Bạn của bạn";
      let referralCode: string | null = null;
      try {
        const res = await fetch("/api/auth/session", { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            user?: { full_name?: string; referral_code?: string } | null;
          };
          if (data.user?.full_name) challengerName = data.user.full_name;
          if (data.user?.referral_code) referralCode = data.user.referral_code;
        }
      } catch {
        // Proceed with anonymous challenge link if session lookup fails
      }

      const url = buildExamChallengeUrl({
        origin: window.location.origin,
        pathname,
        challengerName,
        bandScore,
        rawScore,
        maxScore,
        durationSeconds,
        referralCode,
      });
      const message = buildChallengeInviteMessage({
        testTitle,
        url,
        bandScore,
        rawScore,
        maxScore,
        durationSeconds,
        isEn,
      });
      const ok = await copyTextToClipboard(message);
      if (ok) {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 3000);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      size="sm"
      variant={variant}
      disabled={busy}
      onClick={() => void handleCopyChallenge()}
      className={className}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-600" />
      ) : (
        <Swords className="h-3.5 w-3.5" />
      )}
      {copied
        ? isEn
          ? "Challenge link copied!"
          : "Đã chép link thách đấu!"
        : isEn
        ? "Challenge a friend"
        : "Thách đấu bạn bè"}
    </Button>
  );
}

export function ChallengeIncomingBanner({
  isEn = false,
  myResult = null,
}: {
  isEn?: boolean;
  myResult?: {
    bandScore?: number | null;
    rawScore?: number | null;
    maxScore?: number | null;
    durationSeconds?: number | null;
  } | null;
}) {
  const [challenge, setChallenge] = useState<ExamChallengePayload | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const parsed = parseExamChallengeParams(window.location.search);
    if (!parsed) return;
    if (parsed.referralCode) {
      document.cookie = `onielts_ref=${encodeURIComponent(
        parsed.referralCode.toUpperCase()
      )}; path=/; max-age=2592000; samesite=lax`;
    }
    const timer = window.setTimeout(() => setChallenge(parsed), 0);
    return () => window.clearTimeout(timer);
  }, []);

  if (!challenge) return null;

  if (myResult) {
    const cmp = compareAgainstChallenge(challenge, myResult);
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
          cmp.outcome === "win"
            ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100"
            : cmp.outcome === "lose"
            ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100"
            : "border-sky-300 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100"
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Trophy className="h-5 w-5 shrink-0 text-amber-500" />
          <div>
            <p className="font-extrabold">
              {isEn ? cmp.headlineEn : cmp.headlineVi}
            </p>
            <p className="opacity-90">{isEn ? cmp.detailEn : cmp.detailVi}</p>
          </div>
        </div>
      </div>
    );
  }

  const benchmarkText = [
    challenge.bandScore !== null ? `Band ${challenge.bandScore.toFixed(1)}` : null,
    challenge.rawScore !== null && challenge.maxScore !== null
      ? `${challenge.rawScore}/${challenge.maxScore}`
      : null,
    challenge.durationSeconds !== null
      ? `${Math.floor(challenge.durationSeconds / 60)}p ${String(
          challenge.durationSeconds % 60
        ).padStart(2, "0")}s`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300/90 bg-gradient-to-r from-amber-50 via-white to-emerald-50/70 px-4 py-2.5 text-xs dark:border-amber-800/80 dark:from-amber-950/40 dark:via-slate-900 dark:to-emerald-950/30">
      <div className="flex items-center gap-2">
        <Share2 className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="font-semibold text-slate-800 dark:text-slate-100">
          {isEn ? (
            <>
              <strong>{challenge.challengerName}</strong> challenged you on this test (
              <strong className="text-emerald-700 dark:text-emerald-400">{benchmarkText}</strong>) —
              submit to compare scores!
            </>
          ) : (
            <>
              <strong>{challenge.challengerName}</strong> thách đấu bạn ở đề này (
              <strong className="text-emerald-700 dark:text-emerald-400">{benchmarkText}</strong>) —
              nộp bài để so điểm trực tiếp!
            </>
          )}
        </p>
      </div>
    </div>
  );
}
