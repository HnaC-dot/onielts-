"use client";

export type AnalyticsConsentState = "granted" | "denied";

export const ANALYTICS_CONSENT_STORAGE_KEY = "onielts_analytics_consent_v1";
export const ANALYTICS_CONSENT_CHANGED_EVENT = "onielts:consent-changed";
export const OPEN_COOKIE_SETTINGS_EVENT = "onielts:open-cookie-settings";

function getBrowserStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  if (window.localStorage) return window.localStorage;
  if (typeof localStorage !== "undefined") return localStorage;
  return null;
}

export function readAnalyticsConsent(): AnalyticsConsentState | null {
  const storage = getBrowserStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(ANALYTICS_CONSENT_STORAGE_KEY);
    if (raw === "granted" || raw === "denied") return raw;
    return null;
  } catch {
    return null;
  }
}

export function hasAnalyticsConsent(): boolean {
  return readAnalyticsConsent() === "granted";
}

export function writeAnalyticsConsent(state: AnalyticsConsentState): void {
  if (typeof window === "undefined") return;
  try {
    const storage = getBrowserStorage();
    if (storage) {
      storage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, state);
      // Keep legacy key synchronized only when granted so old checks never break
      if (state === "granted") {
        storage.setItem("onielts_cookie_accepted_v1", "1");
      } else {
        storage.removeItem("onielts_cookie_accepted_v1");
      }
    }
  } catch {
    // Storage may be unavailable in private browsing
  }
  window.dispatchEvent(
    new CustomEvent<AnalyticsConsentState>(ANALYTICS_CONSENT_CHANGED_EVENT, {
      detail: state,
    })
  );
}

export function openCookieSettingsModal(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS_EVENT));
}

export function subscribeAnalyticsConsent(
  listener: (state: AnalyticsConsentState | null) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const onChange = () => listener(readAnalyticsConsent());
  window.addEventListener(ANALYTICS_CONSENT_CHANGED_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(ANALYTICS_CONSENT_CHANGED_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
