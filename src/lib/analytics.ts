"use client";

export type AnalyticsEventName =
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
  | "begin_checkout"
  | "share_score";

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
 * Safe client-side GA4 event dispatcher.
 * Silently no-ops on SSR, when GA4 is not configured, or when blocked by ad-blockers.
 */
export function trackEvent(
  eventName: AnalyticsEventName,
  params?: AnalyticsEventParams
): void {
  if (typeof window === "undefined") return;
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

export function trackStartTest(params: {
  testSlug: string;
  skill: "reading" | "listening" | "writing" | "speaking";
  mode?: string;
}): void {
  trackEvent("start_test", {
    test_slug: params.testSlug,
    skill: params.skill,
    practice_mode: params.mode ?? "full",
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
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  const cookie = document.cookie.split("; ").find((entry) => entry.startsWith("onielts_auth_event="));
  const match = /^(sign_up|login)\.(google|email_otp)$/.exec(cookie?.split("=")[1] ?? "");
  if (!match) return;
  document.cookie = "onielts_auth_event=; Max-Age=0; Path=/; SameSite=Lax";
  trackEvent(match[1] === "sign_up" ? "sign_up" : "login", { method: match[2] });
}
