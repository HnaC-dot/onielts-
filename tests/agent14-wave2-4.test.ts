import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createClient } from "@supabase/supabase-js";
import { isActivePaidPremiumLearner, isProfilePremium } from "@/lib/auth";
import { fulfillPaidOrderIdempotent } from "@/lib/db";
import { captureSentryException, scrubSensitiveString } from "@/lib/logger";
import { invalidateServerCache, withServerTtlCache } from "@/lib/server-ttl-cache";
import { readStore, updateStore } from "@/lib/store";
import { config as proxyConfig } from "@/proxy";

describe("Agent 14 · Wave 2–4 Behavioral & Security Regression Suite", () => {
  it("POST-013: fulfillPaidOrderIdempotent returns structured code WEBHOOK_EVENT_ORDER_MISMATCH on cross-order collision", async () => {
    const snapshot = structuredClone(readStore());
    try {
      updateStore((s) => {
        s.orders.push(
          {
            id: "ord-w2-a",
            user_id: "demo-free-001",
            order_code: 8800001,
            plan_id: "plan-1m",
            plan_slug: "premium-1m",
            duration_months: 1,
            provider: "payos",
            amount_vnd: 199000,
            discount_vnd: 0,
            promo_code: null,
            status: "paid",
            webhook_event_id: "evt-collision-013",
            paid_at: new Date().toISOString(),
            created_at: new Date().toISOString(),
          },
          {
            id: "ord-w2-b",
            user_id: "demo-free-001",
            order_code: 8800002,
            plan_id: "plan-1m",
            plan_slug: "premium-1m",
            duration_months: 1,
            provider: "payos",
            amount_vnd: 199000,
            discount_vnd: 0,
            promo_code: null,
            status: "pending",
            webhook_event_id: null,
            paid_at: null,
            created_at: new Date().toISOString(),
          }
        );
      });

      const res = await fulfillPaidOrderIdempotent({
        orderCode: 8800002,
        amountVnd: 199000,
        eventId: "evt-collision-013",
      });
      expect(res.ok).toBe(false);
      expect(res.status).toBe(409);
      expect(res.code).toBe("WEBHOOK_EVENT_ORDER_MISMATCH");
    } finally {
      updateStore((s) => {
        Object.assign(s, snapshot);
      });
    }
  });

  it("POST-015: Next.js 16 proxy matcher skips router prefetches via missing headers", () => {
    const firstMatcher = proxyConfig.matcher[0] as {
      source: string;
      missing?: Array<{ type: string; key: string; value?: string }>;
    };
    expect(firstMatcher.missing).toEqual([
      { type: "header", key: "next-router-prefetch" },
      { type: "header", key: "purpose", value: "prefetch" },
    ]);
  });

  it("POST-009, POST-010, POST-014, POST-019, POST-020, POST-022, POST-030, POST-018, POST-038, POST-047 guards", () => {
    const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

    // POST-009: DSAR export uses valid schema columns (no orders.plan_slug / referrals.reward_days)
    const dsar = read("src/lib/dsar-server.ts");
    expect(dsar).not.toContain("order_code, plan_slug");
    expect(dsar).not.toContain("reward_days");
    expect(dsar).toContain("vocabulary_progress");
    expect(dsar).toContain("delete_user_account_data");

    // POST-010: DELETE /api/profile signs out Supabase SSR session cookies
    expect(read("src/app/api/profile/route.ts")).toContain("auth.signOut()");

    // POST-014 & POST-022: migration 0041 adds analytics_consent_granted, drops real policies, adds delete RPC
    const m41 = read("supabase/migrations/0041_wave2_dsar_payments_rls.sql");
    expect(m41).toContain("analytics_consent_granted");
    expect(m41).toContain('DROP POLICY IF EXISTS "test_attempts_own_or_admin"');
    expect(m41).toContain('DROP POLICY IF EXISTS "speaking_write_own"');
    expect(m41).toContain("CREATE OR REPLACE FUNCTION public.delete_user_account_data");

    // POST-019: Upstash limiter namespaces by maxRequests:windowSec and all 7 AI routes pass distinct prefixes
    expect(read("src/lib/rate-limit.ts")).toContain("prefix: `onielts:rl:${limiterKey}`");
    for (const [route, prefix] of [
      ["src/app/api/writing/generate/route.ts", "writing-gen:"],
      ["src/app/api/writing/exercise-check/route.ts", "writing-ex:"],
      ["src/app/api/speaking/generate/route.ts", "speaking-gen:"],
      ["src/app/api/pronunciation/check/route.ts", "pron-check:"],
      ["src/app/api/tools/[slug]/route.ts", "tool-ai:"],
      ["src/app/api/conversations/reply/route.ts", "conv-reply:"],
      ["src/app/api/mentor/chat/route.ts", "mentor-chat:"],
    ]) {
      expect(read(route), route).toContain(prefix);
    }

    // POST-020: Dictation PUT returns 409 Conflict instead of silent 200 when 0 rows saved after revision clash
    expect(read("src/app/api/dictation/progress/route.ts")).toContain("if (!error && !saved)");

    // POST-030: Speaking 120s WAV caps fit 3,840,044 B at 16 kHz while enforcing 4 MB multipart limit
    expect(read("src/lib/speaking-service.ts")).toContain("3_930_000");
    expect(read("src/app/api/speaking/submit/route.ts")).toContain("3_936_000");

    // POST-018: PenDrawingSurface gates MutationObserver when Pen OFF
    expect(read("src/components/exam/pen-drawing-surface.tsx")).toContain(
      "const shouldTrackSurfaceLayout = enabled || strokes.length > 0;"
    );

    // POST-038: StudyWithMeWidget presence key is strictly anonymous (no raw ownerId UUID) while preserving slot
    const studyWidget = read("src/components/study-with-me-widget.tsx");
    expect(studyWidget).toContain("const presenceId = getPresenceClientId();");
    expect(studyWidget).toContain("createPortal(launcher, slot)");

    // POST-047: SiteWidgets uses Vietnam date (UTC+7) while preserving MascotSlot & TimerSlot
    const widgets = read("src/components/site-widgets.tsx");
    expect(widgets).toContain("getVietnamDateString(new Date(serverNowMs))");
    expect(widgets).toContain("<MascotSlot");
    expect(widgets).toContain("<TimerSlot");

    // Redesign preservation: next.config.ts Turbopack CSS module exclusion remains intact
    expect(read("next.config.ts")).toContain("path: /\\.module\\.css$/");
  });

  it("POST-023: isProfilePremium vs isActivePaidPremiumLearner consistently handle admin, locked, and active learners", () => {
    const now = Date.parse("2026-12-29T00:00:00Z");
    const future = "2027-01-29T00:00:00Z";
    const past = "2026-11-29T00:00:00Z";

    // Active paid learner -> both true
    expect(
      isProfilePremium({ role: "learner", is_locked: false, premium_expires_at: future }, now)
    ).toBe(true);
    expect(
      isActivePaidPremiumLearner({ role: "learner", is_locked: false, premium_expires_at: future }, now)
    ).toBe(true);

    // Locked paid learner -> both false
    expect(
      isProfilePremium({ role: "learner", is_locked: true, premium_expires_at: future }, now)
    ).toBe(false);
    expect(
      isActivePaidPremiumLearner({ role: "learner", is_locked: true, premium_expires_at: future }, now)
    ).toBe(false);

    // Admin without expiry -> entitled to features (isProfilePremium=true) but NOT counted in paid learner KPI
    expect(
      isProfilePremium({ role: "admin", is_locked: false, premium_expires_at: null }, now)
    ).toBe(true);
    expect(
      isActivePaidPremiumLearner({ role: "admin", is_locked: false, premium_expires_at: null }, now)
    ).toBe(false);

    // Expired learner -> both false
    expect(
      isProfilePremium({ role: "learner", is_locked: false, premium_expires_at: past }, now)
    ).toBe(false);
    expect(
      isActivePaidPremiumLearner({ role: "learner", is_locked: false, premium_expires_at: past }, now)
    ).toBe(false);
  });

  it("POST-029: scrubSensitiveString & captureSentryException redact emails, JWTs, Bearer tokens, DB URLs and keys", async () => {
    const raw =
      "Failed for alice@example.com with Bearer secret_tok_123 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc123def456 postgresql://postgres:supersecret@db.host:5432/postgres sk_live_1234567890";
    const scrubbed = scrubSensitiveString(raw);
    expect(scrubbed).not.toContain("alice@example.com");
    expect(scrubbed).not.toContain("secret_tok_123");
    expect(scrubbed).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(scrubbed).not.toContain("supersecret");
    expect(scrubbed).not.toContain("sk_live_1234567890");
    expect(scrubbed).toContain("[REDACTED_EMAIL]");
    expect(scrubbed).toContain("Bearer [REDACTED]");
    expect(scrubbed).toContain("[REDACTED_JWT]");
    expect(scrubbed).toContain("postgresql://[REDACTED]@");
    expect(scrubbed).toContain("[REDACTED_KEY]");

    const prevEnv = {
      NODE_ENV: process.env.NODE_ENV,
      VITEST: process.env.VITEST,
      SENTRY_DSN: process.env.SENTRY_DSN,
    };
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    try {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("VITEST", "");
      vi.stubEnv("SENTRY_DSN", "https://publickey@o123.ingest.sentry.io/456");
      const ok = await captureSentryException(new Error(raw));
      expect(ok).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const init = (fetchSpy.mock.calls as unknown[][])[0]?.[1] as { body: string };
      expect(init.body).not.toContain("alice@example.com");
      expect(init.body).not.toContain("supersecret");
      expect(init.body).not.toContain("sk_live_1234567890");
    } finally {
      vi.stubEnv("NODE_ENV", prevEnv.NODE_ENV ?? "test");
      vi.stubEnv("VITEST", prevEnv.VITEST ?? "true");
      vi.stubEnv("SENTRY_DSN", prevEnv.SENTRY_DSN ?? "");
      vi.unstubAllGlobals();
    }
  });

  it("POST-024: withServerTtlCache caps process RAM TTL at <= 5s so revalidateTag propagates across Lambdas", async () => {
    vi.useFakeTimers();
    const prevNodeEnv = process.env.NODE_ENV;
    try {
      vi.stubEnv("NODE_ENV", "production");
      invalidateServerCache("test:post024:");
      let calls = 0;
      const loader = async () => ++calls;

      expect(await withServerTtlCache("test:post024:k", loader, 300_000)).toBe(1);
      vi.advanceTimersByTime(4_000);
      expect(await withServerTtlCache("test:post024:k", loader, 300_000)).toBe(1);
      vi.advanceTimersByTime(1_500); // > 5_000ms cap despite 300_000ms requested
      expect(await withServerTtlCache("test:post024:k", loader, 300_000)).toBe(2);
    } finally {
      invalidateServerCache("test:post024:");
      vi.stubEnv("NODE_ENV", prevNodeEnv ?? "test");
      vi.useRealTimers();
    }
  });

  it("POST-012: PostgREST SDK preserves both or() query parameters for batch >= 2 pagination", () => {
    const sb = createClient("https://example.supabase.co", "anon-key");
    const due = "premium_reminder_sent_at.is.null,premium_reminder_sent_at.lt.2026-12-25T00:00:00.000Z";
    const cursor =
      "premium_expires_at.gt.2026-12-30T00:00:00.000Z,and(premium_expires_at.eq.2026-12-30T00:00:00.000Z,id.gt.user-24)";
    const query = sb
      .from("profiles")
      .select("id,premium_expires_at")
      .eq("role", "learner")
      .or(due)
      .or(cursor);
    const url = (query as unknown as { url: URL }).url;
    expect(url.searchParams.getAll("or")).toHaveLength(2);
    expect(url.searchParams.getAll("or")[0]).toContain("premium_reminder_sent_at.is.null");
    expect(url.searchParams.getAll("or")[1]).toContain("id.gt.user-24");
  });

  it("POST-025 & POST-027: DB fallback logging & Listening/Admin publish enforce validateTestForPublish", () => {
    const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    expect(read("src/lib/vocabulary-progress-server.ts")).toContain("vocabulary.progress_read_failed");
    expect(read("src/lib/vocabulary-progress-server.ts")).toContain("vocabulary.progress_save_failed");
    expect(read("src/app/api/admin/route.ts")).toContain("validateTestForPublish(target)");
    expect(read("src/app/api/admin/listening/route.ts")).toContain("validateTestForPublish(toListeningTest(source.data))");
  });
});
