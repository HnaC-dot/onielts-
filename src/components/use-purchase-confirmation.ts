"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { trackEvent } from "@/lib/analytics";

const pendingKey = "onie:pending-payment";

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

interface Purchase {
  transaction_id: string;
  currency: string;
  value: number;
  plan_months: number;
}

export function recordPurchase(purchase: Purchase) {
  if (typeof window.gtag !== "function") return;
  const { transaction_id, plan_months, value } = purchase;
  try {
    if (localStorage.getItem("onie:last-purchase") === transaction_id) return;
    localStorage.setItem("onie:last-purchase", transaction_id);
  } catch { /* The same transaction_id also accompanies repeated returns. */ }
  trackEvent("purchase", { ...purchase,
    items: [{ item_id: "premium-" + plan_months + "m", item_name: "Premium", price: value, quantity: 1 }] });
}

export function usePurchaseConfirmation(signedIn: boolean, activeCode: number | undefined,
  onPaid: (code: number) => void) {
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
    // Bounded checks for QR payments and delayed webhooks. No polling for ordinary visitors.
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
