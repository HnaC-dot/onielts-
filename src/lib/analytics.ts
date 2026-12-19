"use client";

import { hasAnalyticsConsent } from "./cookie-consent";

export type AnalyticsEventName =
  | "page_view"
  | "view_test"
  | "view_pricing"
  | "view_result"
  | "resume_study"
  | "start_test"
  | "submit_test"
  | "sign_up"
  | "login"
  | "login_start"
  | "home_cta_click"
  | "demo_impression"
  | "demo_open"
  | "demo_interact"
  | "demo_cta_click"
  | "first_evaluation"
  | "free_quota_exhausted"
  | "study_upgrade_click"
  | "plan_recommendation"
  | "purchase"
  | "premium_plan_select"
  | "premium_login_start"
  | "begin_checkout";

type EventValue = string | number | boolean | {
  item_id: string; item_name: string; price: number; quantity: number;
}[];
export type AnalyticsEventParams = Record<string, EventValue | undefined>;

declare global {
  interface Window {
    gtag?: (
      command: "event" | "config" | "js",
      eventName: string | Date,
      params?: Record<string, unknown>
    ) => void;
    dataLayer?: unknown[];
  }
}

/**
 * Consent-gated client-side GA4 event dispatcher (MASTER-052).
 * Silently no-ops on SSR, when analytics consent is not granted, when GA4 is not
 * configured, or when blocked by ad-blockers.
 */
export function trackEvent(
  eventName: AnalyticsEventName,
  params?: AnalyticsEventParams
): void {
  if (typeof window === "undefined") return;
  if (!hasAnalyticsConsent()) return;
  try {
    if (typeof window.gtag !== "function") return;
    const cleanParams: Record<string, EventValue> = {};
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined) cleanParams[k] = v;
      }
    }
    window.gtag("event", eventName, cleanParams);
  } catch {
    // Never break user flows due to analytics errors
  }
}

/**
 * Session-deduplicated event dispatcher that also waits for `onielts:ga-ready`
 * when GA4 loads asynchronously after consent (MASTER-058 / MASTER-059).
 */
export function trackEventOncePerSession(
  dedupeKey: string,
  eventName: AnalyticsEventName,
  params?: AnalyticsEventParams
): () => void {
  if (typeof window === "undefined") return () => {};
  const storageKey = `onielts_ev_sent:${dedupeKey}`;

  const trySend = (): boolean => {
    if (!hasAnalyticsConsent() || typeof window.gtag !== "function") return false;
    try {
      if (window.sessionStorage.getItem(storageKey) === "1") return true;
      window.sessionStorage.setItem(storageKey, "1");
    } catch {
      // sessionStorage may be blocked
    }
    trackEvent(eventName, params);
    return true;
  };

  if (trySend()) return () => {};

  const onReady = () => {
    if (trySend()) {
      window.removeEventListener("onielts:ga-ready", onReady);
    }
  };
  window.addEventListener("onielts:ga-ready", onReady);
  return () => window.removeEventListener("onielts:ga-ready", onReady);
}

export function trackStartTest(params: {
  testSlug: string;
  skill: "reading" | "listening" | "writing" | "speaking";
  mode?: string;
  attemptKey?: string;
}): () => void {
  const mode = params.mode ?? "full";
  const dedupeKey = `start_test:${params.skill}:${params.testSlug}:${mode}:${params.attemptKey ?? "session"}`;
  return trackEventOncePerSession(dedupeKey, "start_test", {
    test_slug: params.testSlug,
    skill: params.skill,
    practice_mode: mode,
  });
}

export function trackViewTest(params: {
  testSlug: string;
  skill: "reading" | "listening" | "writing" | "speaking";
}): () => void {
  return trackEventOncePerSession(`view_test:${params.skill}:${params.testSlug}`, "view_test", {
    test_slug: params.testSlug,
    skill: params.skill,
  });
}

export function trackViewPricing(planCount?: number): () => void {
  return trackEventOncePerSession("view_pricing", "view_pricing", {
    plan_count: planCount,
  });
}

export function trackViewResult(params: {
  testSlug: string;
  skill: "reading" | "listening" | "writing" | "speaking";
  bandScore?: number | null;
  resultKey?: string;
}): () => void {
  const key = `view_result:${params.skill}:${params.testSlug}:${params.resultKey ?? "latest"}`;
  return trackEventOncePerSession(key, "view_result", {
    test_slug: params.testSlug,
    skill: params.skill,
    band_score:
      typeof params.bandScore === "number" && Number.isFinite(params.bandScore)
        ? params.bandScore
        : undefined,
  });
}

export function trackSubmitTest(params: {
  testSlug: string;
  skill: "reading" | "listening" | "writing" | "speaking";
  mode?: string;
  bandScore?: number | null;
  rawScore?: number;
  maxScore?: number;
}): void {
  trackEvent("submit_test", {
    test_slug: params.testSlug,
    skill: params.skill,
    practice_mode: params.mode ?? "full",
    band_score:
      typeof params.bandScore === "number" && Number.isFinite(params.bandScore)
        ? params.bandScore
        : undefined,
    raw_score: params.rawScore,
    max_score: params.maxScore,
  });
}

export function drainVerifiedAuthAnalytics(): void {
  if (typeof window === "undefined" || !hasAnalyticsConsent() || typeof window.gtag !== "function") return;
  const cookie = document.cookie.split("; ").find((entry) => entry.startsWith("onielts_auth_event="));
  const match = /^(sign_up|login)\.(google|email_otp)$/.exec(cookie?.split("=")[1] ?? "");
  if (!match) return;
  document.cookie = "onielts_auth_event=; Max-Age=0; Path=/; SameSite=Lax";
  trackEvent(match[1] === "sign_up" ? "sign_up" : "login", { method: match[2] });
}
