import type { PricingPlan } from "./types";

export interface AppliedPromo {
  code: string;
  discount_percent: number;
  max_discount_vnd: number | null;
}

export function quotePlan(plan: PricingPlan, promo: AppliedPromo | null) {
  const raw = promo ? Math.round(plan.price_vnd * promo.discount_percent / 100) : 0;
  const discount = promo?.max_discount_vnd && promo.max_discount_vnd > 0
    ? Math.min(raw, promo.max_discount_vnd) : raw;
  const total = Math.max(1000, plan.price_vnd - discount);
  return {
    total,
    perMonth: Math.round(total / plan.duration_months),
    saved: plan.price_vnd - total,
  };
}

export function availablePlans(plans: PricingPlan[]) {
  return plans.filter(p => p.is_active && p.slug && p.slug.length <= 60 &&
    Number.isSafeInteger(p.duration_months) && p.duration_months > 0 &&
    Number.isSafeInteger(p.price_vnd) && p.price_vnd >= 1000);
}

export function initialPlan(plans: PricingPlan[], requested?: string) {
  const active = availablePlans(plans);
  // Never silently replace a discontinued selection with a different purchase.
  return requested ? active.find(p => p.slug === requested)
    : active.sort((a, b) => a.price_vnd - b.price_vnd)[0];
}

export function pricingSignInHref(slug: string) {
  const next = "/pricing?" + new URLSearchParams({ plan: slug });
  return "/auth?" + new URLSearchParams({ next });
}
