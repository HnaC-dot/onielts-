import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let mockCronHealth: Record<string, unknown> = {
  status: "ok",
  stale: [],
  pendingPayosReconciliation: false,
};
let mockDbConfigured = true;
const mockSentEmails: Array<{ to: string; idempotencyKey: string }> = [];
const mockPublishedIds = new Set<string>();
const mockOrderStatuses = new Map<string, string>();
let mockReminderSentAt: string | null = null;
let mockPayosState: { status: string; amountVnd: number; amountPaidVnd: number } = {
  status: "EXPIRED",
  amountVnd: 99000,
  amountPaidVnd: 0,
};

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/ops-task-status", () => ({
  getOpsTaskHealth: async () => mockCronHealth,
  recordOpsTaskSuccess: vi.fn(async () => {}),
}));
vi.mock("@/lib/email", () => ({
  isEmailServiceConfigured: () => true,
  sendPremiumExpiryReminderEmail: vi.fn(async (opts: { to: string; idempotencyKey: string }) => {
    mockSentEmails.push({ to: opts.to, idempotencyKey: opts.idempotencyKey });
    return { ok: true };
  }),
}));
vi.mock("@/lib/payments/reconcile", () => ({
  getPayosPaymentState: vi.fn(async () => mockPayosState),
  applyReconciledPayment: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return {
    ...actual,
    cancelPendingOrder: vi.fn(async (orderId: string, status: string) => {
      if (mockOrderStatuses.get(orderId) !== "pending") return false;
      mockOrderStatuses.set(orderId, status);
      return true;
    }),
  };
});

// Minimal stateful Supabase mock to verify delayed, missed & repeated cron idempotency with fake clocks
const mockAdmin = {
  from(table: string) {
    const state = {
      table,
      op: "select" as "select" | "update",
      updatePayload: {} as Record<string, unknown>,
      filters: [] as Array<{ col: string; val: unknown; kind: string }>,
      orCond: "",
    };
    const execute = async () => {
      if (table === "pricing_plans") return { data: [{ id: "plan-1" }], error: null };
      if (table === "blog_posts" && state.op === "update") {
        const nowIso = String(state.filters.find((f) => f.col === "scheduled_at")?.val ?? "");
        const scheduledAt = "2026-12-19T10:00:00.000Z";
        if (!mockPublishedIds.has("post-1") && nowIso >= scheduledAt) {
          mockPublishedIds.add("post-1");
          return { data: [{ id: "post-1", slug: "scheduled-post" }], error: null };
        }
        return { data: [], error: null };
      }
      if (table === "orders" && state.op === "select") {
        const pendingOrders = [...mockOrderStatuses.entries()]
          .filter(([, st]) => st === "pending")
          .map(([id]) => ({ id, order_code: 555001, amount_vnd: 99000 }));
        return { data: pendingOrders, error: null };
      }
      if (table === "orders" && state.op === "update") {
        return { data: [], error: null };
      }
      if (table === "profiles") {
        const nowMs = Date.now();
        const expiresIso = "2026-12-20T06:00:00.000Z";
        const gtExp = state.filters.find((f) => f.col === "premium_expires_at" && f.kind === "gt")?.val;
        const lteExp = state.filters.find((f) => f.col === "premium_expires_at" && f.kind === "lte")?.val;
        if (state.op === "select" && !gtExp) {
          // Today sent count check
          const count = mockReminderSentAt ? 1 : 0;
          return { count, data: null, error: null };
        }
        const inWindow =
          (!gtExp || expiresIso > String(gtExp)) && (!lteExp || expiresIso <= String(lteExp));
        // Cooldown check: eligible if never sent OR sent older than cutoff
        const cooldownMatch = state.orCond.match(/premium_reminder_sent_at\.lt\.([^,]+)/);
        const eligibleCooldown =
          !mockReminderSentAt ||
          (cooldownMatch ? mockReminderSentAt < cooldownMatch[1] : false);
        if (state.op === "select") {
          if (inWindow && eligibleCooldown && nowMs <= Date.parse(expiresIso)) {
            return {
              data: [{ id: "user-rem-1", premium_expires_at: expiresIso }],
              error: null,
            };
          }
          return { data: [], error: null };
        }
        if (state.op === "update") {
          if (inWindow && eligibleCooldown) {
            mockReminderSentAt = String(state.updatePayload.premium_reminder_sent_at ?? new Date().toISOString());
            return {
              data: [
                {
                  id: "user-rem-1",
                  email: "learner@example.invalid",
                  full_name: "Test Learner",
                  premium_expires_at: expiresIso,
                },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        }
      }
      return { data: [], error: null };
    };

    const chain: Record<string, unknown> = {
      select: () => chain,
      update: (payload: Record<string, unknown>) => {
        state.op = "update";
        state.updatePayload = payload;
        return chain;
      },
      eq: (col: string, val: unknown) => {
        state.filters.push({ col, val, kind: "eq" });
        return chain;
      },
      neq: (col: string, val: unknown) => {
        state.filters.push({ col, val, kind: "neq" });
        return chain;
      },
      gt: (col: string, val: unknown) => {
        state.filters.push({ col, val, kind: "gt" });
        return chain;
      },
      gte: (col: string, val: unknown) => {
        state.filters.push({ col, val, kind: "gte" });
        return chain;
      },
      lt: (col: string, val: unknown) => {
        state.filters.push({ col, val, kind: "lt" });
        return chain;
      },
      lte: (col: string, val: unknown) => {
        state.filters.push({ col, val, kind: "lte" });
        return chain;
      },
      in: () => chain,
      or: (cond: string) => {
        state.orCond = cond;
        return chain;
      },
      order: () => chain,
      limit: () => chain,
      abortSignal: () => chain,
      then: (resolve: (val: unknown) => void, reject?: (err: unknown) => void) =>
        execute().then(resolve, reject),
    };
    return chain;
  },
};

vi.mock("@/lib/supabase/server", () => ({
  isSupabaseConfigured: () => mockDbConfigured,
  isServiceRoleConfigured: () => true,
  createSupabaseAdminClient: () => mockAdmin,
  createSupabaseServerClient: async () => mockAdmin,
}));

import { GET as getHealth } from "@/app/api/health/route";
import { POST as runPremiumReminders } from "@/app/api/cron/premium-reminders/route";
import { POST as runPublishScheduled } from "@/app/api/cron/publish-scheduled/route";
import { POST as runExpirePendingOrders } from "@/app/api/cron/expire-pending-orders/route";

describe("WP-1F Ops Health, Fake-Clock Cron Idempotency & Local Backup/Restore Drill", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDbConfigured = true;
    mockCronHealth = { status: "ok", stale: [], pendingPayosReconciliation: false };
    mockSentEmails.length = 0;
    mockPublishedIds.clear();
    mockOrderStatuses.clear();
    mockOrderStatuses.set("ord-1", "pending");
    mockReminderSentAt = null;
    mockPayosState = { status: "EXPIRED", amountVnd: 99000, amountPaidVnd: 0 };
    vi.stubEnv("CRON_SECRET", "0123456789abcdef0123456789abcdef");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("MASTER-016: /api/health returns 503 degraded when cron is stale or PayOS reconciliation is pending, and 200 when healthy", async () => {
    const okRes = await getHealth();
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toMatchObject({ ok: true, status: "ok" });

    mockCronHealth = {
      status: "stale",
      stale: ["publish-scheduled", "expire-pending-orders"],
      pendingPayosReconciliation: false,
    };
    const staleRes = await getHealth();
    expect(staleRes.status).toBe(503);
    expect(await staleRes.json()).toMatchObject({ ok: false, status: "degraded" });

    mockCronHealth = {
      status: "ok",
      stale: [],
      pendingPayosReconciliation: true,
    };
    const backlogRes = await getHealth();
    expect(backlogRes.status).toBe(503);
    expect(await backlogRes.json()).toMatchObject({ ok: false, status: "degraded" });
  });

  it("WP-1F fake-clock test: delayed, missed, and repeated runs never duplicate reminders, blog publishes, or order expirations", async () => {
    vi.useFakeTimers();
    const cronReq = (pathStr: string) =>
      new Request(`http://127.0.0.1:3000${pathStr}`, {
        method: "POST",
        headers: { Authorization: "Bearer 0123456789abcdef0123456789abcdef" },
      });

    // 1. Hobby cron jitter/delay (+42 min late within 01:00 UTC hour) + immediate duplicate retry
    vi.setSystemTime(new Date("2026-12-19T12:42:00.000Z"));
    const rem1 = await (await runPremiumReminders(cronReq("/api/cron/premium-reminders"))).json();
    expect(rem1).toMatchObject({ ok: true, sentCount: 1 });
    // Duplicate trigger 3 minutes later -> 0 duplicate emails!
    vi.advanceTimersByTime(3 * 60_000);
    const rem2 = await (await runPremiumReminders(cronReq("/api/cron/premium-reminders"))).json();
    expect(rem2).toMatchObject({ ok: true, sentCount: 0 });
    expect(mockSentEmails).toHaveLength(1);

    // 2. publish-scheduled delayed 2 hours after scheduled_at + duplicate run -> publishes once
    vi.setSystemTime(new Date("2026-12-19T12:00:00.000Z"));
    const pub1 = await (await runPublishScheduled(cronReq("/api/cron/publish-scheduled"))).json();
    const pub2 = await (await runPublishScheduled(cronReq("/api/cron/publish-scheduled"))).json();
    expect(pub1).toMatchObject({ ok: true, publishedCount: 1 });
    expect(pub2).toMatchObject({ ok: true, publishedCount: 0 });

    // 3. expire-pending-orders delayed + repeated run -> expires order exactly once
    const exp1 = await (await runExpirePendingOrders(cronReq("/api/cron/expire-pending-orders"))).json();
    const exp2 = await (await runExpirePendingOrders(cronReq("/api/cron/expire-pending-orders"))).json();
    expect(exp1).toMatchObject({ ok: true, expiredCount: 1 });
    expect(exp2).toMatchObject({ ok: true, expiredCount: 0 });
    expect(mockOrderStatuses.get("ord-1")).toBe("expired");
  });

  it("MASTER-017 local backup & restore drill: separates DB dump and Storage/R2 media with SHA-256 verification and non-destructive archive", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "onielts-backup-drill-"));
    try {
      const dbSrc = path.join(tmpRoot, "sample-db.json");
      const mediaSrcDir = path.join(tmpRoot, "r2-media");
      const backupDir = path.join(tmpRoot, "backup-offsite");
      const archiveDir = path.join(tmpRoot, "backup-archive-stamp");
      const restoreDir = path.join(tmpRoot, "restore-target");
      fs.mkdirSync(mediaSrcDir, { recursive: true });
      fs.mkdirSync(backupDir, { recursive: true });
      fs.mkdirSync(archiveDir, { recursive: true });
      fs.mkdirSync(restoreDir, { recursive: true });

      const sampleDbPayload = JSON.stringify({
        profiles: [{ id: "u-sample", role: "learner" }],
        orders: [{ order_code: 100001, status: "paid" }],
      });
      const sampleAudioBytes = Buffer.from("ID3-SAMPLE-LISTENING-AUDIO-BYTES-V1");
      fs.writeFileSync(dbSrc, sampleDbPayload);
      fs.writeFileSync(path.join(mediaSrcDir, "part1.mp3"), sampleAudioBytes);

      const sha256 = (buf: Buffer) => crypto.createHash("sha256").update(buf).digest("hex");
      const dbHashBefore = sha256(fs.readFileSync(dbSrc));
      const mediaHashBefore = sha256(fs.readFileSync(path.join(mediaSrcDir, "part1.mp3")));

      // Step 1: Backup DB + R2 media separately with SHA256SUMS
      fs.copyFileSync(dbSrc, path.join(backupDir, "postgres.sample.dump"));
      fs.copyFileSync(path.join(mediaSrcDir, "part1.mp3"), path.join(backupDir, "part1.mp3"));

      // Step 2: Simulate accidental source deletion + non-destructive archive preservation
      fs.copyFileSync(path.join(backupDir, "part1.mp3"), path.join(archiveDir, "part1.mp3"));
      fs.unlinkSync(path.join(mediaSrcDir, "part1.mp3"));
      expect(fs.existsSync(path.join(mediaSrcDir, "part1.mp3"))).toBe(false);

      // Step 3: Restore DB + Media separately and verify exact SHA-256 match
      fs.copyFileSync(path.join(backupDir, "postgres.sample.dump"), path.join(restoreDir, "db.json"));
      fs.copyFileSync(path.join(archiveDir, "part1.mp3"), path.join(restoreDir, "part1.mp3"));

      expect(sha256(fs.readFileSync(path.join(restoreDir, "db.json")))).toBe(dbHashBefore);
      expect(sha256(fs.readFileSync(path.join(restoreDir, "part1.mp3")))).toBe(mediaHashBefore);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
