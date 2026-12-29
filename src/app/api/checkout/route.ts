import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { readJsonBody } from "@/lib/request-json";
import { getCurrentUser } from "@/lib/auth";
import {
  attachOrderCheckoutDetails,
  cancelPendingOrder,
  createCheckoutOrderAtomic,
  getPricingPlans,
  saveOrderAnalyticsConsent,
} from "@/lib/db";
import { getPaymentProvider } from "@/lib/payments";
import { applyReconciledPayment, getPayosPaymentState } from "@/lib/payments/reconcile";
import type { CreateCheckoutOutput } from "@/lib/payments/types";
import type { OrderRecord } from "@/lib/types";
import { isPayosSandboxAllowed } from "@/lib/payments/payos";
import { recordCheckoutAnalyticsConsent } from "@/lib/ga4-measurement-protocol";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";

const checkoutSchema = z.object({
  planSlug: z.string().min(1).max(60),
  intentId: z.uuid().optional(),
  promoCode: z.string().trim().max(40).optional(),
  provider: z.enum(["payos", "vnpay", "momo", "stripe"]).optional().default("payos"),
  forceRefresh: z.boolean().optional(),
  analyticsConsent: z.boolean().optional(),
});

function pending(order: OrderRecord) {
  return NextResponse.json({
    pending: true,
    orderCode: order.order_code,
    intentId: order.checkout_intent_id,
    message: "Đang đối soát đơn với PayOS. Vui lòng thử mở lại đơn sau ít phút.",
  }, { status: 202 });
}

function terminal(order: OrderRecord, paid: boolean) {
  return NextResponse.json({
    error: paid ? "Đơn này đã thanh toán. Hãy tải lại trang để xem quyền Premium."
      : "Đơn này đã đóng. Bạn có thể bấm thanh toán lại để tạo đơn mới.",
    resetIntent: true,
    paid,
    orderCode: order.order_code,
  }, { status: 409 });
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập trước khi thanh toán gói Premium." },
      { status: 401 }
    );
  }

  const rate = await checkRateLimit(
    `checkout:${getRequestClientKey(req, user.id)}`,
    10,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Bạn tạo quá nhiều yêu cầu thanh toán. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
      },
      { status: 429 }
    );
  }

  try {
    const jsonResult = await readJsonBody(req);
    if (!jsonResult.ok) return jsonResult.response;
    const parsed = checkoutSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json({ error: "Thông tin gói không hợp lệ." }, { status: 400 });
    }

    const plans = await getPricingPlans(false);
    const plan = plans.find((p) => p.slug === parsed.data.planSlug && p.is_active);
    if (!plan) {
      return NextResponse.json({ error: "Không tìm thấy gói cước." }, { status: 404 });
    }

    const provider = getPaymentProvider(parsed.data.provider);
    if (!provider.isConfigured() && !isPayosSandboxAllowed()) {
      return NextResponse.json(
        {
          error:
            "Cổng thanh toán PayOS chưa được kích hoạt trên hệ thống. Vui lòng liên hệ quản trị viên.",
        },
        { status: 503 }
      );
    }

    // Step 1: Atomically lock promo code (if any), reserve slot, allocate collision-free order_code,
    // and insert pending order BEFORE calling external payment provider.
    let created = await createCheckoutOrderAtomic({
      userId: user.id,
      planSlug: plan.slug,
      provider: provider.isConfigured() ? provider.id : "mock",
      promoCode: parsed.data.promoCode ?? null,
      intentId: parsed.data.intentId,
      reusePending: true,
    });

    if (!created.ok || !created.order) {
      return NextResponse.json(
        { error: created.error || "Không thể khởi tạo đơn hàng." },
        { status: created.status }
      );
    }

    let order = created.order;
    if (order.status !== "pending") return terminal(order, order.status === "paid");
    if (parsed.data.analyticsConsent !== undefined) {
      recordCheckoutAnalyticsConsent(order.order_code, parsed.data.analyticsConsent);
      await saveOrderAnalyticsConsent(order.order_code, parsed.data.analyticsConsent);
    }

    if (created.status !== 201) {
      const age = Date.now() - Date.parse(order.created_at);
      let checkoutUrl = order.checkout_url;
      let recreatedOrder = false;
      // MASTER-035: Always verify PayOS live state before reusing an existing pending order
      // (when >= 12s old, missing checkout_url, or returned from ?cancelled=1) so users
      // who cancelled on PayOS are NEVER handed back a dead CANCELLED checkout_url for 30 minutes.
      if (
        order.provider === "payos" &&
        (!checkoutUrl || age >= 12_000 || parsed.data.forceRefresh === true)
      ) {
        if (!checkoutUrl && age < 12_000) return pending(order);
        const state = await getPayosPaymentState(order.order_code);
        if (!state || state.amountVnd !== order.amount_vnd) {
          if (!checkoutUrl) return pending(order);
        } else if (state.status === "PAID") {
          return (await applyReconciledPayment(order.order_code, order.amount_vnd, state))?.ok
            ? terminal(order, true)
            : pending(order);
        } else if (
          (state.status === "EXPIRED" || state.status === "CANCELLED") &&
          state.amountPaidVnd === 0
        ) {
          const closed = await cancelPendingOrder(
            order.id,
            state.status === "EXPIRED" ? "expired" : "cancelled"
          );
          if (!closed) return pending(order);
          // Immediately allocate a fresh order so the user completes checkout in one click
          const fresh = await createCheckoutOrderAtomic({
            userId: user.id,
            planSlug: plan.slug,
            provider: provider.isConfigured() ? provider.id : "mock",
            promoCode: parsed.data.promoCode ?? null,
            reusePending: false,
          });
          if (!fresh.ok || !fresh.order) {
            return terminal(order, false);
          }
          created = fresh;
          order = fresh.order;
          recreatedOrder = true;
          if (parsed.data.analyticsConsent !== undefined) {
            recordCheckoutAnalyticsConsent(order.order_code, parsed.data.analyticsConsent);
            await saveOrderAnalyticsConsent(order.order_code, parsed.data.analyticsConsent);
          }
        } else if (state.status !== "PENDING" || state.amountPaidVnd !== 0) {
          return pending(order);
        } else {
          checkoutUrl = `https://pay.payos.vn/web/${state.linkId}`;
          if (!order.checkout_url) {
            await attachOrderCheckoutDetails({ orderId: order.id, provider: "payos", checkoutUrl, qrCode: "" });
          }
        }
      }

      if (!recreatedOrder) {
        if (!checkoutUrl) return pending(order);
        const checkout: CreateCheckoutOutput = {
          provider: order.provider,
          orderCode: order.order_code,
          checkoutUrl,
          qrCode: order.qr_code ?? "",
          sandboxMocked: order.provider === "mock",
        };
        return NextResponse.json({ ok: true, order, checkout, planName: plan.name_vi });
      }
    }

    const baseUrl = (
      process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      new URL(req.url).origin
    ).replace(/\/+$/, "");

    // Step 2: Create PayOS payment link using the already-reserved unique order_code.
    let checkout;
    try {
      checkout = await provider.createCheckout({
        orderCode: order.order_code,
        amountVnd: order.amount_vnd,
        description: `OnIELTS ${order.duration_months}M`,
        returnUrl: `${baseUrl}/pricing`,
        cancelUrl: `${baseUrl}/pricing?cancelled=1`,
        buyerEmail: user.email,
        buyerName: user.full_name,
      });
    } catch {
      // A timeout after PayOS accepted the request is an unknown outcome, not a cancellation.
      console.error("[payments.checkout] Provider creation needs reconciliation", { orderCode: order.order_code });
      return pending(order);
    }

    const updatedOrder =
      (await attachOrderCheckoutDetails({
        orderId: order.id,
        provider: checkout.provider,
        checkoutUrl: checkout.checkoutUrl,
        qrCode: checkout.qrCode,
      })) ?? {
        ...order,
        provider: checkout.provider,
        checkout_url: checkout.checkoutUrl,
        qr_code: checkout.qrCode,
      };

    return NextResponse.json({
      ok: true,
      order: updatedOrder,
      checkout,
      planName: plan.name_vi,
    });
  } catch (err) {
    console.error("[payments.checkout] unexpected error", {
      message: err instanceof Error ? err.message : "unknown_error",
    });
    return NextResponse.json(
      { error: "Không thể khởi tạo thanh toán." },
      { status: 500 }
    );
  }
}
