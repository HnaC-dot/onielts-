"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { useAuthHint } from "@/components/auth-hint-context";
import type { CompletedTestBadgeInfo } from "@/lib/progress-shared";

type CompletedMap = Record<string, CompletedTestBadgeInfo>;

const CACHE_TTL_MS = 120_000;
let cachedMap: CompletedMap | null = null;
let cachedAt = 0;
let inflightRequest: Promise<CompletedMap> | null = null;

/**
 * Clears the client-side completed-tests cache after a new Reading, Listening,
 * Writing, or Speaking submission so catalog badges refresh immediately.
 */
export function invalidateCompletedTestsCache() {
  cachedMap = null;
  cachedAt = 0;
  inflightRequest = null;
}

function loadCompletedTestsMap(): Promise<CompletedMap> {
  const now = Date.now();
  if (cachedMap && now - cachedAt < CACHE_TTL_MS) {
    return Promise.resolve(cachedMap);
  }
  if (inflightRequest) {
    return inflightRequest;
  }
  inflightRequest = fetch("/api/progress/completed-slugs", {
    credentials: "same-origin",
    cache: "no-store",
  })
    .then(async (res) => {
      if (!res.ok) return {};
      const data = (await res.json().catch(() => ({}))) as {
        completed?: CompletedMap;
      };
      return data?.completed && typeof data.completed === "object"
        ? data.completed
        : {};
    })
    .catch(() => ({}))
    .then((map) => {
      cachedMap = map;
      cachedAt = Date.now();
      inflightRequest = null;
      return map;
    });
  return inflightRequest;
}

export function CompletedTestBadge({
  slug,
  isEn = false,
}: {
  slug: string;
  isEn?: boolean;
}) {
  const authenticated = useAuthHint();
  const [entry, setEntry] = useState<CompletedTestBadgeInfo | null>(null);

  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    void loadCompletedTestsMap().then((map) => {
      if (active) {
        setEntry(map[slug] ?? null);
      }
    });
    return () => {
      active = false;
    };
  }, [slug, authenticated]);

  if (!authenticated || !entry) return null;

  const scoreText =
    typeof entry.bandScore === "number" && entry.bandScore > 0
      ? `Band ${entry.bandScore.toFixed(1)}`
      : typeof entry.rawScore === "number" && typeof entry.maxScore === "number"
      ? `${entry.rawScore}/${entry.maxScore}`
      : null;

  const label = isEn
    ? scoreText
      ? `Done · ${scoreText}`
      : "Done"
    : scoreText
    ? `Đã làm · ${scoreText}`
    : "Đã làm";

  const pillCls =
    "inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/70 dark:text-emerald-300";

  if (
    entry.latestAttemptId &&
    (entry.skill === "reading" || entry.skill === "listening")
  ) {
    return (
      <Link
        href={`/tests/${encodeURIComponent(slug)}?attemptId=${encodeURIComponent(entry.latestAttemptId)}`}
        prefetch={false}
        title={isEn ? "Review your latest attempt" : "Xem lại bài làm gần nhất"}
        className={`${pillCls} transition hover:border-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/70`}
      >
        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </Link>
    );
  }

  if (
    entry.latestAttemptId &&
    (entry.skill === "writing" || entry.skill === "speaking")
  ) {
    return (
      <Link
        href={`/progress?reviewKind=${entry.skill}&reviewId=${encodeURIComponent(entry.latestAttemptId)}`}
        prefetch={false}
        title={isEn ? "Review your latest graded attempt" : "Xem lại kết quả chấm gần nhất"}
        className={`${pillCls} transition hover:border-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/70`}
      >
        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </Link>
    );
  }

  return (
    <span className={pillCls}>
      <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
