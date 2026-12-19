"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { useAuthHint, useAuthOwnerId } from "@/components/auth-hint-context";
import type { CompletedTestBadgeInfo } from "@/lib/progress-shared";

type CompletedMap = Record<string, CompletedTestBadgeInfo>;

const CACHE_TTL_MS = 120_000;
let cachedOwnerId: string | null = null;
let cachedMap: CompletedMap | null = null;
let cachedAt = 0;
let inflightOwnerId: string | null = null;
let inflightRequest: Promise<CompletedMap> | null = null;

/**
 * Clears the client-side completed-tests cache after a new submission or logout
 * so catalog badges never leak across accounts A -> B.
 */
export function invalidateCompletedTestsCache() {
  cachedOwnerId = null;
  cachedMap = null;
  cachedAt = 0;
  inflightOwnerId = null;
  inflightRequest = null;
}

export function loadCompletedTestsMap(ownerId: string): Promise<CompletedMap> {
  if (!ownerId || ownerId === "guest") {
    invalidateCompletedTestsCache();
    return Promise.resolve({});
  }
  const now = Date.now();
  if (cachedOwnerId === ownerId && cachedMap && now - cachedAt < CACHE_TTL_MS) {
    return Promise.resolve(cachedMap);
  }
  if (inflightOwnerId === ownerId && inflightRequest) {
    return inflightRequest;
  }
  if (cachedOwnerId && cachedOwnerId !== ownerId) {
    invalidateCompletedTestsCache();
  }
  inflightOwnerId = ownerId;
  const reqOwner = ownerId;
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
      if (inflightOwnerId === reqOwner) {
        cachedOwnerId = reqOwner;
        cachedMap = map;
        cachedAt = Date.now();
        inflightOwnerId = null;
        inflightRequest = null;
      }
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
  const ownerId = useAuthOwnerId();
  const [entryState, setEntryState] = useState<{
    ownerId: string;
    slug: string;
    info: CompletedTestBadgeInfo | null;
  }>({ ownerId: "", slug: "", info: null });

  useEffect(() => {
    if (!authenticated || ownerId === "guest") {
      invalidateCompletedTestsCache();
    }
    if (!authenticated) return;
    if (ownerId === "guest") return;
    let active = true;
    void loadCompletedTestsMap(ownerId).then((map) => {
      if (active) {
        setEntryState({ ownerId, slug, info: map[slug] ?? null });
      }
    });
    return () => {
      active = false;
    };
  }, [slug, authenticated, ownerId]);

  const entry =
    authenticated &&
    entryState.ownerId === ownerId &&
    entryState.slug === slug
      ? entryState.info
      : null;

  if (!authenticated || !entry) return null;

  const scoreText =
    typeof entry.bandScore === "number" && Number.isFinite(entry.bandScore) && entry.bandScore >= 0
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
