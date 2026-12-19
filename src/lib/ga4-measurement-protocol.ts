import "server-only";
import crypto from "node:crypto";
import { logWarn } from "./logger";

const CONSENT_TTL_MS = 2 * 60 * 60_000;
const checkoutAnalyticsConsent = new Map<number, { consented: boolean; expiresAt: number }>();

/**
 * Records whether the buyer granted analytics consent at checkout creation (MASTER-052 + MASTER-060).
 * Server-side GA4 Measurement Protocol `purchase` events ONLY fire when consent was granted.
 */
export function recordCheckoutAnalyticsConsent(orderCode: number, consented: boolean): void {
  const now = Date.now();
  if (checkoutAnalyticsConsent.size > 500) {
    for (const [code, entry] of checkoutAnalyticsConsent.entries()) {
      if (entry.expiresAt <= now) checkoutAnalyticsConsent.delete(code);
    }
  }
  checkoutAnalyticsConsent.set(orderCode, {
    consented,
    expiresAt: now + CONSENT_TTL_MS,
  });
}

export function getCheckoutAnalyticsConsent(orderCode: number): boolean {
  const entry = checkoutAnalyticsConsent.get(orderCode);
  if (!entry) return false;
  if (entry.expiresAt <= Date.now()) {
    checkoutAnalyticsConsent.delete(orderCode);
    return false;
  }
  return entry.consented;
}

export function buildGa4PurchaseTransactionId(orderId: string): string {
  return crypto
    .createHash("sha256")
    .update(`purchase:${orderId}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Consent-gated server-side GA4 Measurement Protocol `purchase` sender (MASTER-060).
 * Uses the exact same SHA-256 `transaction_id` (`purchase:<orderId>`) as `/api/checkout/status`
 * so GA4 deduplicates automatically while never losing VietQR closed-tab purchases.
 */
export async function sendServerSideGa4Purchase(params: {
  orderId: string;
  orderCode: number;
  amountVnd: number;
  durationMonths: number;
  userId?: string | null;
  analyticsConsentGranted: boolean;
}): Promise<{ sent: boolean; reason?: string }> {
  if (!params.analyticsConsentGranted) {
    return { sent: false, reason: "consent_not_granted" };
  }

  const measurementId = (
    process.env.GA4_MEASUREMENT_ID ||
    process.env.NEXT_PUBLIC_GA_ID ||
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ||
    ""
  ).trim();
  const apiSecret = (process.env.GA4_MP_API_SECRET || "").trim();
  if (!measurementId || !apiSecret) {
    return { sent: false, reason: "ga4_mp_unconfigured" };
  }

  const transactionId = buildGa4PurchaseTransactionId(params.orderId);
  const clientId = crypto
    .createHash("sha256")
    .update(`onielts-client:${params.userId || params.orderCode}`)
    .digest("hex")
    .slice(0, 32);

  try {
    const res = await fetch(
      `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(apiSecret)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          events: [
            {
              name: "purchase",
              params: {
                transaction_id: transactionId,
                currency: "VND",
                value: params.amountVnd,
                plan_months: params.durationMonths,
                items: [
                  {
                    item_id: `premium-${params.durationMonths}m`,
                    item_name: "Premium",
                    price: params.amountVnd,
                    quantity: 1,
                  },
                ],
              },
            },
          ],
        }),
        signal: AbortSignal.timeout(4_000),
      }
    );
    if (!res.ok) {
      logWarn("ga4.mp_purchase_http_error", { status: res.status, orderCode: params.orderCode });
      return { sent: false, reason: `http_${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    logWarn("ga4.mp_purchase_failed", {
      orderCode: params.orderCode,
      message: err instanceof Error ? err.message : "unknown",
    });
    return { sent: false, reason: "network_error" };
  }
}
