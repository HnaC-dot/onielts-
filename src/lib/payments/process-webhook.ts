import "server-only";
import { after } from "next/server";
import { fulfillPaidOrderIdempotent } from "@/lib/db";
import { sendPaymentReceiptEmail } from "@/lib/email";
import { logError } from "@/lib/logger";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { payosProvider } from "./payos";
import { applyReconciledPayment, getPayosPaymentState } from "./reconcile";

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
    return { ok: true, status: 200, message: "Bỏ qua trạng thái chưa thanh toán." };
  }

  let result = await fulfillPaidOrderIdempotent({
    orderCode: verified.orderCode,
    amountVnd: verified.amountVnd,
    eventId: verified.eventId,
  });

  if (result.status === 409 && isSupabaseConfigured()) {
    const state = await getPayosPaymentState(verified.orderCode);
    if (state && state.amountPaidVnd >= verified.amountVnd) {
      const confirmed = await applyReconciledPayment(verified.orderCode, state.amountVnd, state);
      if (confirmed?.ok) result = confirmed;
    }
  }

  if (result.ok && !result.idempotent && isSupabaseConfigured()) {
    try {
      const admin = createSupabaseAdminClient();
      if (admin) {
        const { data: orderRow } = await admin
          .from("orders")
          .select("user_id, buyer_email")
          .eq("order_code", verified.orderCode)
          .maybeSingle();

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
