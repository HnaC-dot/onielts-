import "server-only";
import { after } from "next/server";
import { cancelPendingOrder, fulfillPaidOrderIdempotent } from "@/lib/db";
import { sendPaymentReceiptEmail } from "@/lib/email";
import {
  getCheckoutAnalyticsConsent,
  sendServerSideGa4Purchase,
} from "@/lib/ga4-measurement-protocol";
import { logError, logWarn } from "@/lib/logger";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { payosProvider } from "./payos";
import { applyReconciledPayment, getPayosPaymentStateDetailed } from "./reconcile";

export interface WebhookProcessResult {
  ok: boolean;
  status: number;
  message: string;
  idempotent?: boolean;
  premiumExpiresAt?: string;
}

/**
 * Verifies PayOS HMAC-SHA256 signature (fail-closed if PAYOS_CHECKSUM_KEY is unset)
 * and applies an idempotent Premium upgrade in Supabase Postgres (or local dev store).
 */
export async function processVerifiedPayosWebhook(
  body: Record<string, unknown>,
  signature: string
): Promise<WebhookProcessResult> {
  const verified = payosProvider.verifyWebhook(body, signature);
  if (!verified) {
    return {
      ok: false,
      status: 401,
      message: "Chữ ký webhook PayOS không hợp lệ hoặc chưa cấu hình khóa bảo mật.",
    };
  }

  if (!verified.paid) {
    // MASTER-036: When PayOS sends a non-paid webhook, verify live status and release
    // cancelled/expired pending orders so limited promo codes are freed promptly.
    if (verified.orderCode > 0 && isSupabaseConfigured()) {
      const lookup = await getPayosPaymentStateDetailed(verified.orderCode);
      if (
        lookup.ok &&
        (lookup.state.status === "CANCELLED" || lookup.state.status === "EXPIRED") &&
        lookup.state.amountPaidVnd === 0
      ) {
        const admin = createSupabaseAdminClient();
        if (admin) {
          const { data: pendingRow } = await admin
            .from("orders")
            .select("id, status")
            .eq("order_code", verified.orderCode)
            .eq("status", "pending")
            .maybeSingle();
          if (pendingRow?.id) {
            await cancelPendingOrder(
              String(pendingRow.id),
              lookup.state.status === "EXPIRED" ? "expired" : "cancelled"
            ).catch((err) => logWarn("payos.cancel_release_failed", { orderCode: verified.orderCode, err }));
          }
        }
      }
    }
    return { ok: true, status: 200, message: "Bỏ qua trạng thái chưa thanh toán." };
  }

  let result = await fulfillPaidOrderIdempotent({
    orderCode: verified.orderCode,
    amountVnd: verified.amountVnd,
    eventId: verified.eventId,
  });

  if (result.status === 409) {
    // Never reconcile cross-order webhook_event_id collision (MASTER-005 / POST-013).
    const isCrossOrderCollision =
      result.code === "WEBHOOK_EVENT_ORDER_MISMATCH" ||
      result.message.includes("đã gắn cho đơn hàng khác") ||
      result.message.includes("đã được xử lý cho đơn hàng khác");
    if (!isCrossOrderCollision) {
      const lookup = await getPayosPaymentStateDetailed(verified.orderCode);
      if (!lookup.ok && lookup.kind === "network_error") {
        // MASTER-036: Return HTTP 503 (retryable) on transient PayOS lookup errors
        // so PayOS retries the late paid webhook instead of permanently dropping it on 409.
        logWarn("payos.webhook_reconcile_transient_error", {
          orderCode: verified.orderCode,
          httpStatus: lookup.httpStatus ?? null,
        });
        return {
          ok: false,
          status: 503,
          message: "Tạm thời không đối soát được với PayOS, vui lòng thử lại.",
        };
      }
      if (lookup.ok && lookup.state.amountPaidVnd >= verified.amountVnd) {
        const confirmed = await applyReconciledPayment(
          verified.orderCode,
          lookup.state.amountVnd,
          lookup.state
        );
        if (confirmed?.ok) result = confirmed;
      }
    }
  }

  if (result.ok && !result.idempotent && isSupabaseConfigured()) {
    try {
      const admin = createSupabaseAdminClient();
      if (admin) {
        const orderPrimary = await admin
          .from("orders")
          .select("id, user_id, buyer_email, duration_months, analytics_consent_granted")
          .eq("order_code", verified.orderCode)
          .maybeSingle();
        let orderRow = orderPrimary.data as {
          id?: string;
          user_id?: string | null;
          buyer_email?: string | null;
          duration_months?: number | null;
          analytics_consent_granted?: boolean | null;
        } | null;
        if (orderPrimary.error && (orderPrimary.error.code === "42703" || orderPrimary.error.code === "PGRST204")) {
          const fallbackOrder = await admin
            .from("orders")
            .select("id, user_id, buyer_email, duration_months")
            .eq("order_code", verified.orderCode)
            .maybeSingle();
          orderRow = fallbackOrder.data;
        }

        // POST-014: Prefer durable DB flag over RAM cache so GA4 server purchase works across Lambdas
        const analyticsConsented =
          Boolean(orderRow?.analytics_consent_granted) ||
          getCheckoutAnalyticsConsent(verified.orderCode);
        if (orderRow?.id && analyticsConsented) {
          const dispatchGa4 = async () => {
            await sendServerSideGa4Purchase({
              orderId: String(orderRow.id),
              orderCode: verified.orderCode,
              amountVnd: verified.amountVnd,
              durationMonths: Number(orderRow.duration_months ?? 1),
              userId: orderRow.user_id ? String(orderRow.user_id) : null,
              analyticsConsentGranted: true,
            });
          };
          try {
            after(dispatchGa4);
          } catch {
            await dispatchGa4();
          }
        }

        let recipientEmail = orderRow?.buyer_email ? String(orderRow.buyer_email) : "";
        let recipientName = "";
        if (orderRow?.user_id) {
          const { data: prof } = await admin
            .from("profiles")
            .select("email, full_name")
            .eq("id", orderRow.user_id)
            .maybeSingle();
          if (prof?.email) recipientEmail = String(prof.email);
          if (prof?.full_name) recipientName = String(prof.full_name);
        }

        if (recipientEmail) {
          const dispatchReceipt = async () => {
            try {
              await sendPaymentReceiptEmail({
                to: recipientEmail,
                fullName: recipientName,
                orderCode: verified.orderCode,
                amountVnd: verified.amountVnd,
                premiumExpiresAt: result.premiumExpiresAt,
              });
            } catch (err) {
              logError("payos.receipt_email_dispatch_failed", err, {
                orderCode: verified.orderCode,
              });
            }
          };
          try {
            after(dispatchReceipt);
          } catch {
            // Outside Next.js request context (e.g. unit tests / scripts)
            await dispatchReceipt();
          }
        }
      }
    } catch (err) {
      logError("payos.receipt_email_dispatch_failed", err, {
        orderCode: verified.orderCode,
      });
    }
  }

  return result;
}
