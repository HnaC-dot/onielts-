"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { trackEvent } from "@/lib/analytics";
import { hasAnalyticsConsent } from "@/lib/cookie-consent";

const pendingKey = "onie:pending-payment";
const SENT_PURCHASES_KEY = "onie:sent-purchases-v2";
const SENT_PURCHASE_TTL_MS = 24 * 60 * 60_000;

export function rememberPayment(code: number) {
  try {
    sessionStorage.setItem(pendingKey, JSON.stringify({ code, until: Date.now() + 30 * 60_000 }));
  } catch { /* In-memory checkout still works. */ }
}

function pendingCode() {
  try {
    const pending = JSON.parse(sessionStorage.getItem(pendingKey) ?? "null");
    if (pending?.until > Date.now()) return String(pending.code);
    sessionStorage.removeItem(pendingKey);
  } catch { /* Optional storage. */ }
  return null;
}

export interface Purchase {
  transaction_id: string;
  currency: string;
  value: number;
  plan_months: number;
}

/**
 * Reads & prunes the 24h TTL set of already-dispatched transaction_ids so
 * `tx_A -> tx_B -> return tx_A` never double-fires `purchase` (MASTER-060).
 */
function readSentPurchaseMap(nowMs = Date.now()): Record<string, number> {
  try {
    const raw = localStorage.getItem(SENT_PURCHASES_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    const out: Record<string, number> = {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [txId, exp] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof exp === "number" && exp > nowMs) {
          out[txId] = exp;
        }
      }
    }
    const legacy = localStorage.getItem("onie:last-purchase");
    if (legacy && !(legacy in out)) {
      out[legacy] = nowMs + SENT_PURCHASE_TTL_MS;
    }
    return out;
  } catch {
    return {};
  }
}

export function recordPurchase(purchase: Purchase): boolean {
  if (typeof window === "undefined" || !hasAnalyticsConsent() || typeof window.gtag !== "function") {
    return false;
  }
  const { transaction_id, plan_months, value } = purchase;
  const nowMs = Date.now();
  try {
    const sentMap = readSentPurchaseMap(nowMs);
    if (sentMap[transaction_id] && sentMap[transaction_id] > nowMs) {
      return false;
    }
    sentMap[transaction_id] = nowMs + SENT_PURCHASE_TTL_MS;
    // Keep at most 50 most recent entries to stay lean in localStorage
    const entries = Object.entries(sentMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 50);
    localStorage.setItem(SENT_PURCHASES_KEY, JSON.stringify(Object.fromEntries(entries)));
    localStorage.setItem("onie:last-purchase", transaction_id);
  } catch {
    /* Storage optional */
  }
  trackEvent("purchase", {
    ...purchase,
    items: [{ item_id: "premium-" + plan_months + "m", item_name: "Premium", price: value, quantity: 1 }],
  });
  return true;
}

export function usePurchaseConfirmation(
  signedIn: boolean,
  activeCode: number | undefined,
  onPaid: (code: number) => void
) {
  const confirmed = useEffectEvent(onPaid);
  const latest = useRef<{ code: string; purchase: Purchase } | null>(null);
  useEffect(() => {
    const send = () => { if (latest.current) recordPurchase(latest.current.purchase); };
    window.addEventListener("onielts:ga-ready", send);
    return () => window.removeEventListener("onielts:ga-ready", send);
  }, []);
  useEffect(() => {
    if (!signedIn) return;
    const params = new URLSearchParams(window.location.search);
    const code = activeCode ? String(activeCode) : pendingCode() ?? params.get("orderCode");
    if (!code || latest.current?.code === code || !/^[1-9]\d{0,15}$/.test(code) || (!activeCode && params.has("cancelled"))) return;
    const controller = new AbortController();
    let done = false;
    let checking = false;
    let attempts = 0;
    let lastCheck = 0;
    async function check() {
      if (done || checking || document.hidden || attempts >= 8 || Date.now() - lastCheck < 2500) return;
      checking = true;
      attempts++;
      lastCheck = Date.now();
      try {
        const res = await fetch("/api/checkout/status?orderCode=" + code, {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
        });
        if (res.status === 202 || res.status >= 500) return;
        if (res.status !== 200) {
          done = true;
          return;
        }
        const data = await res.json();
        if (controller.signal.aborted || !data.purchase?.transaction_id) return;
        done = true;
        latest.current = { code: String(code), purchase: data.purchase };
        if (pendingCode() === code) {
          try { sessionStorage.removeItem(pendingKey); } catch { /* Optional storage. */ }
        }
        recordPurchase(data.purchase);
        confirmed(Number(code));
      } catch { /* A network error is not a payment failure. */ }
      finally { checking = false; }
    }
    const timers = (activeCode ? [6000, 16000, 35000, 70000, 150000] : [0, 5000, 16000, 35000])
      .map(delay => window.setTimeout(check, delay));
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort();
      timers.forEach(timer => window.clearTimeout(timer));
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [signedIn, activeCode]);
}
