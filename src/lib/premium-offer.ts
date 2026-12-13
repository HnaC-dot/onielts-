import { getVietnamDateString } from "./utils";
import type { PricingPlan } from "./types";

// Legacy plan descriptions can contain old daily allowances in either locale.
export function hasDailyCount(text: string) {
  const period = /(?:mỗi ngày|hằng ngày|hàng ngày|\/\s*ngày|daily|(?:\/|per|each|every|a)\s*day\b)/i;
  return period.test(text) && /\d+\s*(?:lượt|lần|bài|chấm|\/|Onie|Writing|Speaking|daily|uses?|checks?|credits?|evaluations?|requests?)/i.test(text);
}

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

export function planGoal(months: number, en: boolean) {
  switch (months) {
    case 1: return en ? "Final sprint" : "Ôn nước rút";
    case 3: return en ? "Prepare for an upcoming exam" : "Ôn cho kỳ thi sắp tới";
    case 6: return en ? "Build a steady routine" : "Luyện đều mỗi tuần";
    case 12: return en ? "Long-term preparation" : "Học theo lộ trình dài hạn";
    default: return en ? "Flexible practice" : "Luyện theo nhu cầu";
  }
}

// Match the calendar-month extension in fulfill_paid_order, clamping month ends.
function extendMonths(baseMs: number, months: number) {
  const expiry = new Date(baseMs);
  const day = expiry.getUTCDate();
  expiry.setUTCMonth(expiry.getUTCMonth() + months + 1, 0);
  expiry.setUTCDate(Math.min(day, expiry.getUTCDate()));
  return expiry.getTime();
}

export function recommendPlan(plans: PricingPlan[], promo: AppliedPromo | null,
  exam: string, nowMs: number, currentExpiry?: string | null) {
  const start = Date.parse(exam + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(exam) || !Number.isFinite(start) ||
      new Date(start).toISOString().slice(0, 10) !== exam || exam < getVietnamDateString(new Date(nowMs))) {
    return { kind: "invalid" } as const;
  }
  const expiry = currentExpiry ? Date.parse(currentExpiry) : NaN;
  const base = expiry > nowMs ? expiry : nowMs;
  const examStart = Date.parse(exam + "T00:00:00+07:00");
  if (base > nowMs && base > examStart) return { kind: "covered" } as const;
  const best = availablePlans(plans)
    .map(plan => ({ plan, end: extendMonths(base, plan.duration_months), total: quotePlan(plan, promo).total }))
    .filter(option => option.end > examStart)
    .sort((a, b) => a.total - b.total || a.plan.duration_months - b.plan.duration_months)[0];
  return best ? { kind: "suggested", ...best } as const : { kind: "later" } as const;
}
