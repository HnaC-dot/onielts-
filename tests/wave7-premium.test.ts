import { createElement } from "react";
import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { availablePlans, initialPlan, pricingSignInHref, quotePlan } from "@/lib/premium-offer";
import { sanitizeCallbackNextPath } from "@/lib/domain-redirect";
import { DEFAULT_PRICING_PLANS, DEFAULT_PROMO_BANNER } from "@/lib/seed-data";
import { PricingClient } from "@/components/pricing-client";
import { PricingCheckoutDialog } from "@/components/pricing-checkout-dialog";
import { HomeActions } from "@/components/home-actions";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next-intl", () => ({ useLocale: () => "vi" }));

const plans = DEFAULT_PRICING_PLANS;
const monthly = { ...plans[0], price_vnd: 119000, duration_months: 1 };
const six = { ...plans[2], price_vnd: 449000, duration_months: 6 };
const promo = { code: "DEMO", discount_percent: 15, max_discount_vnd: null };

function pricing(requestedPlan?: string, signedIn = false) {
  return renderToStaticMarkup(jsx(PricingClient, {
    plans, requestedPlan,
    user: signedIn ? { id: "demo", isPremium: false, premium_expires_at: null } : null,
    banner: { ...DEFAULT_PROMO_BANNER, is_active: false }, serverNowMs: 0, children: null,
  }));
}

describe("Wave 7 — Premium", () => {
  it("keeps the lowest upfront price as the default without reordering the catalog", () => {
    const order = [six, monthly];
    expect(initialPlan(order)).toEqual(monthly);
    expect(order[0]).toEqual(six);
  });

  it("disallows inactive, invalid and stale offers rather than switching the buyer to a different term", () => {
    expect(availablePlans([{ ...monthly, is_active: false }, { ...six, duration_months: 0 },
      { ...monthly, price_vnd: NaN }, six])).toEqual([six]);
    expect(initialPlan([six], monthly.slug)).toBeUndefined();
    expect(pricing("removed")).not.toContain("buy-plan-");
  });

  it("retains the selected term through the real callback sanitizer without including a price or coupon", () => {
    const auth = new URL(pricingSignInHref(six.slug), "https://example.test");
    expect(auth.pathname).toBe("/auth");
    const next = sanitizeCallbackNextPath(auth.searchParams.get("next"));
    expect(next).toBe("/pricing?plan=premium-6m");
    expect(initialPlan(plans, new URL(next, auth).searchParams.get("plan")!)?.slug).toBe(six.slug);
  });

  it("honors the discount cap, checkout floor and monthly rounding", () => {
    expect(quotePlan(six, null)).toEqual({ total: 449000, perMonth: 74833, saved: 0 });
    expect(quotePlan(six, promo)).toEqual({ total: 381650, perMonth: 63608, saved: 67350 });
    expect(quotePlan(six, { ...promo, max_discount_vnd: 50000 }).total).toBe(399000);
    expect(quotePlan(monthly, { ...promo, discount_percent: 100 }).total).toBe(1000);
  });

  it("gives guests a sign-in action, and requires a deliberate confirmation after return", () => {
    const guest = pricing();
    expect(guest.match(/type="radio"/g)).toHaveLength(plans.length);
    expect(guest).toContain("Đăng nhập để tiếp tục");
    expect(guest).not.toContain("không giới hạn");
    const returned = pricing(six.slug, true);
    expect(returned).toContain('id="buy-plan-premium-6m"');
    expect(returned).toContain("Thanh toán VietQR");
    expect(returned).not.toContain("checkout-qr-modal");
  });

  it("shows the order amount and PayOS destination, never a decorative QR or an activation from a URL flag", () => {
    const html = renderToStaticMarkup(createElement(PricingCheckoutDialog, {
      checkout: { orderCode: 123, amountVnd: 449000, expectedVnd: 399000, discountVnd: 0,
        planName: "Demo", checkoutUrl: "https://example.test/payment/123", qrCode: "", sandboxMocked: false },
      isEn: false, onClose: vi.fn(), onError: vi.fn(),
    }));
    expect(html).toContain('href="https://example.test/payment/123"');
    expect(html).toContain("449.000đ");
    expect(html).toContain("399.000đ");
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('aria-label="VietQR code"');
    expect(html).not.toContain("simulate-payos-webhook-btn");
  });

  it("preserves custom CMS actions and does not nest buttons in links", () => {
    const html = renderToStaticMarkup(createElement(HomeActions, {
      primary: { label: "Special", href: "/daily-exam" }, secondary: { label: "More", href: "/pricing" },
    }));
    expect(html).toContain('href="/daily-exam"');
    expect(html).toContain('href="/pricing"');
    expect(html).not.toContain("<button");
  });
});
