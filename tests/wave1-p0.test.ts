import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { EXAM_DRAFT_OWNER_HEADER, scopeExamStorageKey } from "@/lib/exam-session";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  createOrder: vi.fn(),
  createLink: vi.fn(),
  attachLink: vi.fn(),
  cancel: vi.fn(),
  lookup: vi.fn(),
  reconcile: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  synthesize: vi.fn(),
}));

vi.mock("@/lib/admin-auth", () => ({ verifySameOrigin: () => true }));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: () => null }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/store", () => ({ readStore: vi.fn(), updateStore: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  getRequestClientKey: () => "fixture",
  checkRateLimit: async () => ({ allowed: true }),
}));
vi.mock("@/lib/db", () => ({
  attachOrderCheckoutDetails: mocks.attachLink,
  cancelPendingOrder: mocks.cancel,
  createCheckoutOrderAtomic: mocks.createOrder,
  getPricingPlans: async () => [{ slug: "premium-3m", is_active: true, name_vi: "3 tháng" }],
}));
vi.mock("@/lib/payments", () => ({
  getPaymentProvider: () => ({ id: "payos", isConfigured: () => true, createCheckout: mocks.createLink }),
}));
vi.mock("@/lib/payments/payos", () => ({ isPayosSandboxAllowed: () => false }));
vi.mock("@/lib/payments/reconcile", () => ({
  getPayosPaymentState: mocks.lookup,
  applyReconciledPayment: mocks.reconcile,
}));
vi.mock("@/lib/supabase/server", () => ({
  isSupabaseConfigured: () => true,
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc, from: mocks.from }),
}));
vi.mock("@/lib/azure-speech", () => ({
  isAzureSpeechConfigured: () => true,
  synthesizeAzureSpeechMp3: mocks.synthesize,
}));
vi.mock("@/lib/logger", () => ({ logError: vi.fn(), logInfo: vi.fn() }));
vi.mock("@/lib/ops-task-status", () => ({ recordOpsTaskSuccess: vi.fn() }));

import { POST as checkout } from "@/app/api/checkout/route";
import { POST as expireOrders } from "@/app/api/cron/expire-pending-orders/route";
import { POST as speak } from "@/app/api/speaking/tts/route";
import { DELETE as deleteDraft, GET as getDraft, PUT as putDraft } from "@/app/api/tests/draft/route";

const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const intentId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const linkId = "124c33293c934a85be5b7f8761a27a07";
const link = `https://pay.payos.vn/web/${linkId}`;
const request = (path: string, body?: unknown) => new Request(`https://fixture.test/api/${path}`, {
  method: "POST",
  ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ id: userId });
});

describe("Wave 1 controls", () => {
  it("gives each account and the guest a distinct browser key for the same exam state", () => {
    for (const key of ["resume:reading", "answers:listening", "draft:writing", "notes:speaking", "highlight:daily"]) {
      const values = [userId, intentId, undefined].map((owner) => scopeExamStorageKey(owner, key));
      expect(new Set(values).size).toBe(3);
      expect(values).not.toContain(key);
      expect(scopeExamStorageKey(userId, key)).toBe(values[0]);
    }
  });

  it.each([
    ["GET", getDraft],
    ["PUT", putDraft],
    ["DELETE", deleteDraft],
  ] as const)("rejects a stale tab's %s after the browser switches accounts", async (method, handle) => {
    const response = await handle(new Request("https://fixture.test/api/tests/draft?testSlug=reading-fixture", {
      method,
      headers: { [EXAM_DRAFT_OWNER_HEADER]: intentId },
    }));
    expect(response.status).toBe(409);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("keeps the original order when creation times out and recovers its link on retry", async () => {
    const order = {
      id: "order-fixture", status: "pending", provider: "payos", order_code: 1001,
      amount_vnd: 249000, checkout_intent_id: intentId, duration_months: 3,
      created_at: new Date(Date.now() - 15_000).toISOString(),
    };
    const body = { planSlug: "premium-3m", intentId };
    mocks.createOrder.mockResolvedValueOnce({ ok: true, status: 201, order })
      .mockResolvedValueOnce({ ok: true, status: 200, order });
    mocks.createLink.mockRejectedValueOnce(new Error("provider timeout"));
    mocks.lookup.mockResolvedValueOnce({ status: "PENDING", amountVnd: 249000, amountPaidVnd: 0, linkId });

    const first = await checkout(request("checkout", body));
    expect(first.status).toBe(202);
    expect(await first.json()).toMatchObject({ intentId, orderCode: 1001 });

    const retry = await checkout(request("checkout", body));
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ checkout: { orderCode: 1001, checkoutUrl: link } });
    expect(mocks.createLink).toHaveBeenCalledTimes(1);
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.createOrder).toHaveBeenLastCalledWith(expect.objectContaining({ userId, intentId, reusePending: true }));
  });

  it("expires only confirmed unpaid orders, reconciles paid orders and reports unknown states", async () => {
    const orders = [101, 102, 103, 104].map((code) => ({
      id: String(code), order_code: code, amount_vnd: 249000,
    }));
    const read = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), lt: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data: orders }),
    };
    mocks.from.mockReturnValueOnce(read).mockImplementation(() => ({
      update: () => ({ eq: () => ({ eq: async () => ({ error: null }) }) }),
    }));
    mocks.lookup.mockImplementation(async (code: number) => ({
      101: { status: "EXPIRED", amountVnd: 249000, amountPaidVnd: 0, linkId },
      102: { status: "PAID", amountVnd: 249000, amountPaidVnd: 249000, linkId },
      103: null,
      104: { status: "CANCELLED", amountVnd: 249000, amountPaidVnd: 1, linkId },
    })[code]);
    mocks.cancel.mockResolvedValue(true);
    mocks.reconcile.mockResolvedValue({ ok: true });

    const result = await expireOrders(request("cron/expire-pending-orders"));
    expect(result.status).toBe(503);
    expect(await result.json()).toMatchObject({ expiredCount: 1, recoveredCount: 1, unresolvedCount: 2 });
    expect(mocks.cancel.mock.calls).toEqual([["101", "expired"]]);
    expect(mocks.reconcile).toHaveBeenCalledExactlyOnceWith(102, 249000, expect.objectContaining({ status: "PAID" }));
  });

  it.each([
    ["user_limit", null, 429],
    ["site_limit", null, 429],
    ["denied", null, 403],
    [null, { message: "unavailable" }, 503],
  ])("does not call Azure when quota reservation returns %s", async (data, error, status) => {
    mocks.rpc.mockResolvedValue({ data, error });
    expect((await speak(request("speaking/tts", { text: "Tiếng Việt" }))).status).toBe(status);
    expect(mocks.synthesize).not.toHaveBeenCalled();
  });

  it("charges trimmed text before sending it to Azure", async () => {
    mocks.rpc.mockResolvedValue({ data: "allowed", error: null });
    mocks.synthesize.mockResolvedValue(Buffer.from([12, 34]));
    const response = await speak(request("speaking/tts", { text: "  A🙂  " }));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("audio/mpeg");
    expect(mocks.rpc).toHaveBeenCalledWith("reserve_speaking_tts_characters", expect.objectContaining({
      p_user_id: userId,
      p_characters: 2,
    }));
    expect(mocks.synthesize).toHaveBeenCalledWith("A🙂");
    expect(mocks.rpc.mock.invocationCallOrder[0]).toBeLessThan(mocks.synthesize.mock.invocationCallOrder[0]);
  });
});
