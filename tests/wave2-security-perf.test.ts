import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as daily } from "@/app/api/daily-exam/route";
import { GET as health } from "@/app/api/health/route";
import { getPublicLeaderboard } from "@/lib/db";
import { getUserAttemptReview, getUserProgressSummary } from "@/lib/progress-analytics";
import { updateAdminUserSafe } from "@/lib/cms-system";
import { recordAuditLog } from "@/lib/admin-auth";
import { logError } from "@/lib/logger";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin-auth", () => ({ verifySameOrigin: () => true, recordAuditLog: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => ({ id: userId, full_name: "Test User" }) }));
vi.mock("@/lib/logger", () => ({ logError: vi.fn(), logWarn: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  getRequestClientKey: () => "test", checkRateLimit: async () => ({ allowed: true }),
  isUpstashRateLimitConfigured: () => false,
}));
vi.mock("@/lib/ops-task-status", () => ({ getOpsTaskHealth: async () => ({ status: "ok" }) }));
vi.mock("@/lib/supabase/server", () => ({
  isSupabaseConfigured: () => configured,
  isServiceRoleConfigured: () => serviceRole,
  createSupabaseServerClient: async () => db,
  createSupabaseAdminClient: () => db,
}));

const userId = "172f020a-eb2e-4958-9270-84fc268381bd";
const attemptId = "ed37310a-e8d6-4f9e-81d6-e502771422a7";
const testId = "18756bcf-b8cd-46b9-86d7-d434f2c6dc02";
const actor = { id: "admin", email: "staff@example.invalid", role: "admin" as const };
const submit = () => daily(new Request("https://test.invalid", {
  method: "POST", body: JSON.stringify({ action: "submit", answers: {}, started_at: new Date().toISOString() }),
}));
type Row = Record<string, unknown>;
type Query = { table: string; select: string; filters: Row; update?: Row; order: string[]; limit?: number };
type Reply = { data: unknown; error?: { code: string } | null };
const queries: Query[] = [];
let configured = true;
let serviceRole = true;
let handle: (query: Query) => Reply;
const db = {
  rpc: vi.fn<() => Promise<Reply>>(),
  from(table: string) {
    const q: Query = { table, select: "", filters: {}, order: [] };
    queries.push(q);
    const chain = {
      select(fields: string) { q.select = fields; return chain; },
      eq(key: string, value: unknown) { q.filters[key] = value; return chain; },
      gt(key: string, value: unknown) { q.filters[key + ">"] = value; return chain; },
      gte(key: string, value: unknown) { q.filters[key + ">="] = value; return chain; },
      order(key: string) { q.order.push(key); return chain; },
      limit(n: number) { q.limit = n; return chain; },
      update(value: Row) { q.update = value; return chain; },
      maybeSingle: () => chain,
      then(resolve: (reply: Reply) => void) { resolve(handle(q)); },
    };
    return chain;
  },
};
beforeEach(() => {
  configured = serviceRole = true;
  queries.length = 0;
  vi.clearAllMocks();
  db.rpc.mockReset();
  handle = () => ({ data: [] });
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("No network in Wave 2 tests"); }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Public leaderboard projection", () => {
  it("discards internal fields and masks emails, UUIDs and default handles on both boards", async () => {
    handle = () => ({ data: ["student@example.invalid", "student_923", "student", userId, "Mai Lan"].map(name => ({
      id: attemptId, user_id: userId, email: "private@example.invalid", full_name: name, display_name: name,
      streak_count: 2, current_band: 7, last_active_date: "2026-12-12", raw_score: 5, max_score: 10, duration_seconds: 90,
    })) });
    const result = await getPublicLeaderboard("2026-12-12");
    const payload = JSON.stringify(result);
    for (const hidden of [userId, attemptId, "email", "@", "user_id", "student"]) {
      expect(payload).not.toContain(hidden);
    }
    expect(result.leaders[4].name).toBe("Mai Lan");
    expect(result.dailyRows[4].display_name).toBe("Mai Lan");
    expect(queries[0]).toMatchObject({ select: "id, full_name, streak_count, current_band, last_active_date",
      filters: { "streak_count>": 0, is_locked: false, hide_from_leaderboard: false }, limit: 50 });
    expect(queries[0].order[0]).toBe("streak_count");
    expect(queries[1].limit).toBe(50);
  });
});

describe("Admin Premium", () => {
  it.each([{ data: null, error: { code: "42501" } }, { data: null }, { data: attemptId }])(
    "skips audit on RPC failure or mismatched confirmation %j", async reply => {
      db.rpc.mockResolvedValue(reply);
      const result = await updateAdminUserSafe(userId, { grant_months: 1 }, actor);
      expect(result).toMatchObject({ ok: false, status: 500 });
      expect(recordAuditLog).not.toHaveBeenCalled();
      expect(queries).toEqual([]);
    }
  );
  it("applies a combined profile change atomically before auditing", async () => {
    db.rpc.mockResolvedValue({ data: userId });
    expect(await updateAdminUserSafe(userId, { grant_months: 3, is_locked: false }, actor)).toEqual({ ok: true });
    expect(db.rpc).toHaveBeenCalledWith("admin_grant_premium_atomic", {
      p_user_id: userId, p_months: 3, p_locked: false, p_role: null,
    });
    expect(db.rpc).toHaveBeenCalledBefore(vi.mocked(recordAuditLog));
    expect(recordAuditLog).toHaveBeenCalledOnce();
    expect(queries).toEqual([]);
  });
});

describe("Health", () => {
  it.each([["production", false, false, 503], ["production", true, false, 503], ["development", false, false, 200]] as const)(
    "%s configured=%s service=%s -> %i", async (env, config, service, status) => {
      vi.stubEnv("NODE_ENV", env);
      configured = config;
      serviceRole = service;
      const res = await health();
      expect(res.status).toBe(status);
      expect(await res.json()).toMatchObject({ ok: status === 200, checks: { database: config ? "error" : "local_fallback" } });
      expect(queries).toEqual([]);
    }
  );
});

const test = { id: testId, slug: "one-test", skill: "reading", title_vi: "Một đề",
  test_data: { sections: [{ id: "a", questions: [] }] } };
const exam = { id: "daily", test_id: testId, duration_seconds: 900 };
const attempt = { id: attemptId, user_id: userId, test_id: testId, answers: {}, daily_exams: exam, skill: "reading" };
describe("Progress and ownership", () => {
  it.each(["test", "daily"] as const)("loads only the owned %s attempt's test", async kind => {
    handle = q => ({ data: q.table === "ielts_tests" ? test : q.table.endsWith("attempts") ? attempt : [] });
    const result = await getUserAttemptReview(userId, kind, attemptId);
    expect(result?.testSlug).toBe("one-test");
    expect(queries[0].filters).toMatchObject({ id: attemptId, user_id: userId });
    expect(queries[0].select).not.toContain("ielts_tests");
    const reads = queries.filter(q => q.table === "ielts_tests");
    expect(reads).toHaveLength(1);
    expect(reads[0].filters).toEqual({ id: testId });
  });
  it("does not read test data if the attempt is absent or inaccessible", async () => {
    handle = () => ({ data: null });
    expect(await getUserAttemptReview(userId, "test", attemptId)).toBeNull();
    expect(queries).toHaveLength(1);
  });
  it("builds progress and practice links from metadata only", async () => {
    handle = q => ({ data: q.table === "test_attempts" ? [{ ...attempt,
      completed_at: new Date().toISOString(), raw_score: 4, max_score: 10, band_score: 5,
      breakdown_by_type: { tfng: { correct: 1, total: 3 } },
      ielts_tests: { slug: test.slug, title_vi: test.title_vi, is_published: true },
    }] : [] });
    const result = await getUserProgressSummary({ id: userId, role: "learner", isPremium: true, target_band: 7, streak_count: 1 });
    expect(queries.some(q => q.table === "ielts_tests" || q.select.includes("test_data"))).toBe(false);
    expect(result.questionTypeStats?.[0]?.practiceHref).toBe("/tests/one-test");
  });
});

describe("Daily exam server clock", () => {
  const now = Date.parse("2026-12-12T03:00:00Z");
  let row: Row | null;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    row = { ...attempt, started_at: new Date(now - 900_000).toISOString(), is_completed: false };
    handle = q => {
      if (q.table === "daily_exams") return { data: exam };
      if (q.table === "ielts_tests") return { data: test };
      if (q.table === "daily_exam_attempts") {
        if (q.update) {
          if (q.filters.is_completed !== row?.is_completed) return { data: null };
          row = { ...row, ...q.update };
        }
        return { data: row };
      }
      return { data: q.table === "profiles" ? null : [] };
    };
  });
  it.each(["read", "write"])("reports %s failures as 500", async stage => {
    const original = handle;
    handle = q => q.table === "daily_exam_attempts" && Boolean(q.update) === (stage === "write")
      ? { data: null, error: { code: "XX000" } } : original(q);
    expect((await submit()).status).toBe(500);
    expect(logError).toHaveBeenCalled();
  });
  it("does not commit a grade when the conversion query fails", async () => {
    const original = handle;
    handle = q => q.table === "band_conversion_tables" ? { data: null, error: { code: "XX000" } } : original(q);
    expect((await submit()).status).toBe(500);
    expect(queries.some(q => q.update)).toBe(false);
  });
  it("does not mistake an unconfirmed write for a duplicate", async () => {
    const original = handle;
    handle = q => q.update ? { data: null } : original(q);
    expect((await submit()).status).toBe(500);
  });
  it("does not invent a missing start", async () => {
    row = null;
    expect((await submit()).status).toBe(400);
    expect(queries.some(q => q.update)).toBe(false);
  });
  it("rejects duplicates before grading", async () => {
    row!.is_completed = true;
    expect((await submit()).status).toBe(409);
    expect(queries.some(q => q.update)).toBe(false);
  });
  it("rejects client timing beyond the 30-second grace period", async () => {
    row!.started_at = new Date(now - 930_001).toISOString();
    expect((await submit()).status).toBe(410);
    expect(queries.some(q => q.update)).toBe(false);
  });
  it("accepts exactly one simultaneous submission at the grace boundary", async () => {
    row!.started_at = new Date(now - 930_000).toISOString();
    const responses = await Promise.all([submit(), submit()]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    expect(row?.duration_seconds).toBe(900);
    expect(queries.find(q => q.update)?.filters).toEqual({ id: attemptId, user_id: userId, is_completed: false });
  });
});
