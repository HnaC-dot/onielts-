import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { GET } from "@/app/api/cron/premium-reminders/route";
import { sendPremiumExpiryReminderEmail } from "@/lib/email";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: () => null }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseAdminClient: () => db, isSupabaseConfigured: () => true,
}));
vi.mock("@/lib/logger", () => ({ logError: vi.fn(), logInfo: vi.fn(), logWarn: vi.fn() }));
vi.mock("@/lib/email", () => ({ isEmailServiceConfigured: () => true, sendPremiumExpiryReminderEmail: vi.fn() }));

const DAY = 86_400_000;
const start = Date.parse("2026-12-01T01:00:00Z");
const makeRow = (i: number) => ({
  id: String(i).padStart(5, "0"), email: i + "@example.invalid", full_name: "Test",
  premium_expires_at: new Date(start + 6.75 * DAY).toISOString(),
  premium_reminder_sent_at: null as string | null,
});
let rows: ReturnType<typeof makeRow>[] = [];
const delivered: string[] = [];
const writes: number[] = [];
const db = createClient("https://mock.invalid", "fake-key", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: async (input, init) => {
    const params = new URL(String(input)).searchParams;
    if (init?.method === "HEAD") {
      const threshold = params.get("premium_reminder_sent_at")!.slice(4);
      const count = rows.filter(r => r.premium_reminder_sent_at && r.premium_reminder_sent_at >= threshold).length;
      return new Response(null, { headers: { "content-range": "*/" + count } });
    }
    let selected = rows;
    if (params.has("id")) {
      const ids = params.get("id")!.slice(4, -1).split(",");
      selected = selected.filter(r => ids.includes(r.id));
    }
    const guard = params.get("premium_reminder_sent_at");
    if (guard) selected = selected.filter(r => r.premium_reminder_sent_at === guard.slice(3));
    const [lower, upper] = params.getAll("premium_expires_at");
    if (lower) {
      const [due, cursor] = params.getAll("or");
      const threshold = due.split(".lt.")[1].slice(0, -1);
      selected = selected.filter(r => r.premium_expires_at > lower.slice(3) && r.premium_expires_at <= upper.slice(4)
        && (!r.premium_reminder_sent_at || r.premium_reminder_sent_at < threshold));
      if (cursor) selected = selected.filter(r => r.id > cursor.split("id.gt.")[1].slice(0, -2));
    }
    if (init?.method === "PATCH") {
      const patch = JSON.parse(String(init.body));
      writes.push(selected.length);
      for (const row of selected) Object.assign(row, patch);
    }
    return Response.json(selected.slice(0, Number(params.get("limit") || selected.length)));
  } },
});
const cron = () => GET(new Request("https://mock.invalid"));
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(start);
  vi.clearAllMocks();
  // Explicitly exercise max allowed daily cap (90) for the 211-user 3-day batching test
  vi.stubEnv("RESEND_REMINDER_DAILY_CAP", "90");
  delivered.length = writes.length = 0;
  vi.mocked(sendPremiumExpiryReminderEmail).mockImplementation(async input => {
    delivered.push(input.idempotencyKey!);
    return { ok: true };
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it("reaches 211 users in free-tier daily batches, releasing only a failed item for retry", async () => {
  rows = Array.from({ length: 211 }, (_, i) => makeRow(i));
  let fail = true;
  vi.mocked(sendPremiumExpiryReminderEmail).mockImplementation(async input => {
    if (input.to === "12@example.invalid" && fail) {
      fail = false;
      throw new Error("Temporary provider outage");
    }
    delivered.push(input.idempotencyKey!);
    return { ok: true };
  });
  for (let day = 0; day < 3; day++) {
    vi.setSystemTime(start + day * DAY);
    const before = delivered.length;
    const pending = cron();
    await vi.advanceTimersByTimeAsync(61_000);
    const result = await (await pending).json();
    expect(result.ok).toBe(true);
    if (!day) expect(result).toMatchObject({ skippedCount: 1, sentCount: 89 });
    const retry = cron();
    await vi.advanceTimersByTimeAsync(61_000);
    expect((await retry).ok).toBe(true);
    expect(delivered.length - before).toBeLessThanOrEqual(90);
  }
  expect(delivered).toHaveLength(211);
  expect(new Set(delivered).size).toBe(211);
  expect(writes.length).toBeLessThan(100);
  expect(Math.max(...writes)).toBe(3);
});

it("claims once during overlapping runs and allows the separate final reminder", async () => {
  rows = [makeRow(1), makeRow(2)];
  await Promise.all([cron(), cron()]);
  expect(delivered).toHaveLength(2);
  vi.setSystemTime(start + 6 * DAY);
  await cron();
  await cron();
  expect(delivered).toHaveLength(4);
  expect(new Set(delivered).size).toBe(4);
});
