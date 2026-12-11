import "server-only";
import { fulfillPaidOrderIdempotent } from "@/lib/db";
import { isPayosConfigured } from "./payos";

interface PayosPaymentState {
  linkId: string;
  amountVnd: number;
  amountPaidVnd: number;
  status: "PENDING" | "PROCESSING" | "PAID" | "CANCELLED" | "EXPIRED";
}

export async function getPayosPaymentState(orderCode: number): Promise<PayosPaymentState | null> {
  if (!isPayosConfigured() || !Number.isSafeInteger(orderCode) || orderCode <= 0) return null;

  try {
    // This is a direct, authenticated server-to-server lookup at PayOS.
    const response = await fetch(`https://api-merchant.payos.vn/v2/payment-requests/${orderCode}`, {
      headers: {
        "x-client-id": process.env.PAYOS_CLIENT_ID!.trim(),
        "x-api-key": process.env.PAYOS_API_KEY!.trim(),
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;

    const { code, data } = await response.json();
    if (
      code !== "00" || !data || data.orderCode !== orderCode ||
      typeof data.id !== "string" || !/^[a-f0-9]{32}$/i.test(data.id) ||
      !Number.isSafeInteger(data.amount) || data.amount <= 0 ||
      !Number.isSafeInteger(data.amountPaid) || data.amountPaid < 0 ||
      !["PENDING", "PROCESSING", "PAID", "CANCELLED", "EXPIRED"].includes(data.status)
    ) return null;

    return {
      linkId: data.id,
      amountVnd: data.amount,
      amountPaidVnd: data.amountPaid,
      status: data.status,
    };
  } catch {
    return null;
  }
}

export async function applyReconciledPayment(orderCode: number, expectedAmount: number, state: PayosPaymentState) {
  if (state.status !== "PAID" || state.amountVnd !== expectedAmount || state.amountPaidVnd < expectedAmount) {
    return null;
  }
  const result = await fulfillPaidOrderIdempotent({
    orderCode,
    amountVnd: state.amountPaidVnd,
    eventId: `payos-reconcile:${state.linkId}`,
    reconciledExpectedAmount: expectedAmount,
  });
  return result;
}
