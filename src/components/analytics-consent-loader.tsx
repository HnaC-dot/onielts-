"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  readAnalyticsConsent,
  subscribeAnalyticsConsent,
  type AnalyticsConsentState,
} from "@/lib/cookie-consent";
import { installGlobalRejectionReporter } from "@/lib/client-error-reporter";
import { AuthCompletionAnalytics } from "./auth-completion-analytics";

function isExamRoomPath(pathname: string): boolean {
  return (
    pathname === "/daily-exam" ||
    pathname === "/demo/writing" ||
    pathname.startsWith("/demo/writing/") ||
    (pathname.startsWith("/tests/") &&
      pathname !== "/tests/reading" &&
      pathname !== "/tests/listening") ||
    (pathname.startsWith("/writing/") &&
      pathname !== "/writing/exercises" &&
      pathname !== "/writing/generator") ||
    (pathname.startsWith("/speaking/") && pathname !== "/speaking/generator")
  );
}

/**
 * MASTER-052 (Consent Gate) + MASTER-059 (SPA page_view) + MASTER-110 (Exam-room idle defer)
 * + MASTER-046 (Global unhandledrejection reporter):
 * - NEVER injects `googletagmanager.com/gtag/js` or initializes `window.gtag` until
 *   the learner has explicitly granted analytics consent.
 * - On exam-room routes, defers script loading until browser idle or first interaction.
 * - Dispatches SPA `page_view` on App Router pathname changes when consent is granted
 *   (skipping if NEXT_PUBLIC_GA_ENHANCED_HISTORY="1" avoids double-counting).
 */
export function AnalyticsConsentLoader({ ga4Id }: { ga4Id: string }) {
  const pathname = usePathname() ?? "/";
  const [consent, setConsent] = useState<AnalyticsConsentState | null>(null);
  const loadedGaIdRef = useRef<string | null>(null);
  const lastTrackedPathRef = useRef<string | null>(null);

  // Install global filtered unhandledrejection reporter once (MASTER-046)
  useEffect(() => {
    return installGlobalRejectionReporter();
  }, []);

  // Hydrate and subscribe to analytics consent state
  useEffect(() => {
    const sync = () => setConsent(readAnalyticsConsent());
    const raf = window.requestAnimationFrame(sync);
    const unsub = subscribeAnalyticsConsent((next) => setConsent(next));
    return () => {
      window.cancelAnimationFrame(raf);
      unsub();
    };
  }, []);

  // Inject GA4 script ONLY when ga4Id is valid AND consent === "granted"
  useEffect(() => {
    if (!ga4Id) return;

    if (consent !== "granted") {
      // If user revoked consent after previously granting, disable gtag dispatch cleanly
      if (loadedGaIdRef.current) {
        (window as unknown as Record<string, unknown>)[`ga-disable-${ga4Id}`] = true;
      }
      return;
    }

    (window as unknown as Record<string, unknown>)[`ga-disable-${ga4Id}`] = false;

    if (loadedGaIdRef.current === ga4Id) return;

    const inject = () => {
      if (loadedGaIdRef.current === ga4Id) return;
      loadedGaIdRef.current = ga4Id;

      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        window.dataLayer?.push(arguments);
      };
      window.gtag("js", new Date());
      // Send initial page_view via config and record path so SPA effect doesn't duplicate it
      lastTrackedPathRef.current = window.location.pathname;
      window.gtag("config", ga4Id, { send_page_view: true });

      if (!document.getElementById("onielts-ga4-script")) {
        const script = document.createElement("script");
        script.id = "onielts-ga4-script";
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`;
        document.head.appendChild(script);
      }

      window.dispatchEvent(new Event("onielts:ga-ready"));
    };

    // MASTER-110: Defer GA4 load on exam rooms until browser idle or first user interaction
    if (isExamRoomPath(pathname)) {
      let triggered = false;
      const runOnce = () => {
        if (triggered) return;
        triggered = true;
        cleanup();
        inject();
      };
      const w = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      let idleId: number | null = null;
      let timerId: number | null = null;
      if (typeof w.requestIdleCallback === "function") {
        idleId = w.requestIdleCallback(runOnce, { timeout: 4000 });
      } else {
        timerId = window.setTimeout(runOnce, 2500);
      }
      const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown"];
      events.forEach((ev) => window.addEventListener(ev, runOnce, { passive: true, once: true }));
      const cleanup = () => {
        if (idleId !== null && typeof w.cancelIdleCallback === "function") {
          w.cancelIdleCallback(idleId);
        }
        if (timerId !== null) window.clearTimeout(timerId);
        events.forEach((ev) => window.removeEventListener(ev, runOnce));
      };
      return cleanup;
    }

    inject();
    return undefined;
  }, [ga4Id, consent, pathname]);

  // MASTER-059: Track SPA route transitions when consent is granted and GA4 is active
  useEffect(() => {
    if (!ga4Id || consent !== "granted") return;
    if (process.env.NEXT_PUBLIC_GA_ENHANCED_HISTORY === "1") return;
    if (typeof window.gtag !== "function") return;
    if (lastTrackedPathRef.current === pathname) return;
    lastTrackedPathRef.current = pathname;
    window.gtag("event", "page_view", {
      page_path: pathname,
      page_location: window.location.href,
      page_title: document.title,
    });
  }, [ga4Id, consent, pathname]);

  if (!ga4Id || consent !== "granted") return null;
  return <AuthCompletionAnalytics />;
}
