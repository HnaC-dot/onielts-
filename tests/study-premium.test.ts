import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PRICING_PLANS } from "@/lib/seed-data";
import { recommendPlan } from "@/lib/premium-offer";
import { nextReset, studyUsage } from "@/lib/study-offer";
import { getStorefrontPlans } from "@/lib/db";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { StudyUpgrade, recordEvaluation, recordExhaustion } from "@/components/study-upgrade";
import { PaywallModal } from "@/components/paywall-modal";

vi.mock("server-only", () => ({}));
vi.mock("next-intl", () => ({ useLocale: () => "vi" }));
vi.mock("@/lib/db", () => ({ getStorefrontPlans: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: vi.fn() }));

const month = { ...DEFAULT_PRICING_PLANS[0], is_active: true, duration_months: 1, price_vnd: 100000 };
const three = { ...month, slug: "three", duration_months: 3, price_vnd: 270000 };
const now = Date.parse("2028-01-31T06:00:00Z");
const usage = { allowed: false, used: 4, remaining: 0, limit: 4, period: "monthly", isPremium: false,
  resetsAt: "2028-02-01T00:00:00.000Z", premiumDaily: 17 } as const;
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("Onie results and quota", () => {
  it("aligns both monthly and daily resets to Vietnam midnight UTC+7 (MASTER-037)", () => {
    const instant = new Date("2026-12-31T18:00:00Z"); // 2027-01-01 01:00 +07:00
    expect(nextReset("monthly", instant)).toBe("2027-01-31T17:00:00.000Z");
    expect(nextReset("daily", instant)).toBe("2027-01-01T17:00:00.000Z");
  });
  it("shows the server limits and reset time, with no prompt for Premium or missing data", () => {
    const show = (entry: unknown) => renderToStaticMarkup(jsx(StudyUpgrade, { skill: "writing", usage: entry }));
    expect(show(usage)).toContain("0/4");
    expect(show(usage)).toContain("07:00");
    expect(show(usage)).not.toContain("17 bài Writing");
    expect(show(usage)).toContain("mỗi ngày");
    expect(show({ ...usage, isPremium: true })).toBe("");
    expect(show(null)).toBe("");
  });
  it("shows the cheapest active offer only on denial and separates Premium-only features", async () => {
    vi.mocked(getStorefrontPlans).mockResolvedValueOnce([three, month]);
    const entry = await studyUsage(usage);
    expect(entry?.offer?.slug).toBe(month.slug);
    const modal = (reason: string) => renderToStaticMarkup(jsx(PaywallModal, {
      open: true, reason, usage: entry, skill: "speaking", onClose: vi.fn(),
    }));
    expect(modal("quota")).toContain("100.000đ");
    expect(modal("quota")).toContain("4/4");
    expect(modal("quota")).toContain("Tiếp tục học miễn phí");
    expect(modal("premium_feature")).not.toContain("4/4");
    vi.mocked(getStorefrontPlans).mockRejectedValueOnce(new Error("offline"));
    expect((await studyUsage(usage))?.offer).toBeUndefined();
  });
  it("shows the daily reset time without disclosing daily counts, even for older API responses", () => {
    const html = renderToStaticMarkup(jsx(PaywallModal, {
      open: true, usage: { ...usage, period: "daily" }, skill: "generator", onClose: vi.fn(),
    }));
    expect(html).toContain("07:00");
    expect(html).not.toMatch(/4\/4|17 lượt/);
  });
  it("only marks the earliest completed real submission, not the first each month", async () => {
    const chain = { from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
      abortSignal: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: { id: "first" } }) };
    vi.mocked(createSupabaseAdminClient).mockReturnValue(chain as never);
    const first = { ...usage, used: 1, remaining: 3, allowed: true };
    const receipt = { userId: "u", reservationId: "first", mocked: false };
    expect((await studyUsage(first, receipt))?.firstEvaluation).toBe(true);
    expect((await studyUsage(first, { ...receipt, reservationId: "later" }))?.firstEvaluation).toBe(false);
    expect((await studyUsage(first, { ...receipt, mocked: true }))?.firstEvaluation).toBeUndefined();
    expect(chain.eq).toHaveBeenCalledWith("status", "completed");
    expect(chain.eq).toHaveBeenCalledWith("cached", false);
    expect(chain.maybeSingle).toHaveBeenCalledTimes(2);
  });
  it("counts exhaustion once per skill per period and skips mocked results", () => {
    const gtag = vi.fn();
    const store = new Map();
    const localStore = new Map([["onielts_analytics_consent_v1", "granted"]]);
    vi.stubGlobal("window", { gtag });
    vi.stubGlobal("localStorage", { getItem: localStore.get.bind(localStore), setItem: localStore.set.bind(localStore) });
    vi.stubGlobal("sessionStorage", { getItem: store.get.bind(store), setItem: store.set.bind(store) });
    recordEvaluation("writing", { ...usage, firstEvaluation: true }, true);
    expect(gtag).not.toHaveBeenCalled();
    recordEvaluation("writing", { ...usage, firstEvaluation: true });
    recordExhaustion("writing", usage);
    recordExhaustion("speaking", usage);
    expect(gtag.mock.calls.map(c => c[1])).toEqual(["first_evaluation", "free_quota_exhausted", "free_quota_exhausted"]);
  });
});

describe("Exam date advice", () => {
  it("clamps leap months and uses only available plans at the actual discounted total", () => {
    const plans = [three, { ...month, price_vnd: 1000, is_active: false }, month];
    const promo = { code: "TEST", discount_percent: 20, max_discount_vnd: 15000 };
    expect(recommendPlan(plans, promo, "2028-02-29", now)).toMatchObject({ plan: month, total: 85000 });
    expect(recommendPlan(plans, promo, "2028-03-01", now)).toMatchObject({ plan: three, total: 255000 });
    expect(recommendPlan(plans, null, "2028-05-01", now).kind).toBe("later");
    expect(plans[0]).toBe(three);
  });
  it("accounts for remaining Premium and rejects impossible or past dates", () => {
    const expiry = "2028-03-10T03:00:00Z";
    expect(recommendPlan([month], null, "2028-03-04", now, expiry).kind).toBe("covered");
    expect(recommendPlan([month], null, "2028-04-02", now, expiry).kind).toBe("suggested");
    for (const date of ["2028-02-31", "2028-01-30", ""]) {
      expect(recommendPlan([month], null, date, now).kind).toBe("invalid");
    }
  });
});
