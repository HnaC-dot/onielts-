import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/checkout/status/route";
import { recordPurchase } from "@/components/use-purchase-confirmation";

const { user, order, rate } = vi.hoisted(() => ({ user: vi.fn(), order: vi.fn(), rate: vi.fn() }));
vi.mock("@/lib/db", () => ({ findOrderByCodeForUser: order }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: user }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: rate, getRequestClientKey: () => "test" }));
const paid = { id: "private-order", user_id: "owner", order_code: 123, amount_vnd: 125000,
  duration_months: 3, status: "paid", provider: "payos", webhook_event_id: "confirmed",
  paid_at: new Date().toISOString(), promo_code: "private-code" };
const lookup = (code = "123") => GET(new Request("https://example.test/api/checkout/status?orderCode=" + code + "&status=PAID&value=1"));
beforeEach(() => {
  user.mockResolvedValue({ id: "owner" });
  rate.mockResolvedValue({ allowed: true });
  order.mockResolvedValue(paid);
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });
it("limits reads to signed-in owners with valid order codes", async () => {
  expect((await lookup("1e3")).status).toBe(400);
  user.mockResolvedValueOnce(null);
  expect((await lookup()).status).toBe(401);
  rate.mockResolvedValueOnce({ allowed: false });
  expect((await lookup()).status).toBe(429);
  expect(order).not.toHaveBeenCalled();
  order.mockResolvedValueOnce({ ...paid, user_id: "another" });
  expect((await lookup()).status).toBe(404);
  expect(order).toHaveBeenCalledWith(123, "owner");
});
it("ignores untrusted return parameters, simulations, stale, cancelled and pending orders", async () => {
  for (const override of [{ status: "pending" }, { status: "cancelled" }, { provider: "mock" },
    { webhook_event_id: "SANDBOX-123" }, { paid_at: null }, { paid_at: "2020-01-01" }, { status: "refunded" }]) {
    order.mockResolvedValueOnce({ ...paid, ...override });
    const res = await lookup();
    expect(res.status).toBe(override.status === "pending" ? 202 : 404);
    expect((await res.json()).purchase).toBeNull();
  }
});
it("reports the confirmed amount once without forwarding account, promo or order details", async () => {
  const res = await lookup();
  expect(res.headers.get("Cache-Control")).toContain("no-store");
  const { purchase } = await res.json();
  expect(purchase).toEqual({ transaction_id: expect.stringMatching(/^[a-f0-9]{32}$/),
    currency: "VND", value: 125000, plan_months: 3 });
  const store = new Map([["onielts_analytics_consent_v1", "granted"]]);
  const gtag = vi.fn();
  vi.stubGlobal("window", { gtag });
  vi.stubGlobal("localStorage", { getItem: store.get.bind(store), setItem: store.set.bind(store) });
  recordPurchase(purchase);
  recordPurchase((await (await lookup()).json()).purchase);
  expect(gtag).toHaveBeenCalledTimes(1);
  expect(gtag).toHaveBeenCalledWith("event", "purchase", expect.objectContaining({ value: 125000 }));
});
