import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

vi.mock("server-only", () => ({}));

import { validateProductionEnv } from "@/lib/env";
import { signUnsubscribeToken, verifyUnsubscribeToken } from "@/lib/email";
import { verifyCronRequest } from "@/lib/cron-auth";
import { computeExtendedPremiumExpiry, payosProvider, signPayosData } from "@/lib/payments/payos";

const ROOT = path.resolve(__dirname, "..");

function readRel(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf-8");
}

describe("Production Hardening & Ops Readiness (Ported onto latest main)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("validates required production env variables and catches localhost/dev flags", () => {
    const bad = validateProductionEnv({
      NODE_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
      ALLOW_AI_MOCK: "true",
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors.some((e) => e.includes("NEXT_PUBLIC_SITE_URL"))).toBe(true);
    expect(bad.errors.some((e) => e.includes("Upstash Redis"))).toBe(true);
    expect(bad.errors.some((e) => e.includes("CRON_SECRET"))).toBe(true);

    const good = validateProductionEnv({
      NODE_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "https://onielts.vn",
      NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
      SUPABASE_SERVICE_ROLE_KEY: "service",
      DEEPSEEK_API_KEY: "sk-test",
      PAYOS_CLIENT_ID: "cid",
      PAYOS_API_KEY: "key",
      PAYOS_CHECKSUM_KEY: "chk",
      UPSTASH_REDIS_REST_URL: "https://redis.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "tok",
      CRON_SECRET: "a1b2c3d4e5f6g7h8i9j0",
      RESEND_API_KEY: "re_123",
      SENTRY_DSN: "https://k@o0.ingest.sentry.io/1",
      AI_DAILY_BUDGET_USD: "25",
    });
    expect(good.ok).toBe(true);
    expect(good.errors).toEqual([]);
  });

  it("trusts ONLY HMAC-signed data.code in PayOS webhooks and clamps month-end expiry", () => {
    const secret = "test_secret_payos_key";
    vi.stubEnv("PAYOS_CHECKSUM_KEY", secret);

    const unsignedForgeData = { orderCode: 123456, amount: 199000, reference: "ref1" };
    const sig = signPayosData(unsignedForgeData, secret);
    const verified = payosProvider.verifyWebhook(
      { code: "00", data: unsignedForgeData },
      sig
    );
    expect(verified).not.toBeNull();
    expect(verified?.paid).toBe(false);

    // Month-end clamp: Jan 31 + 1 month -> Feb 28 (never Mar 3)
    const exp = computeExtendedPremiumExpiry(null, 1, new Date("2026-01-31T10:00:00.000Z"));
    expect(exp.startsWith("2026-02-28")).toBe(true);
  });

  it("signs/verifies newsletter unsubscribe tokens and removes alreadySubscribed leak", () => {
    const token = signUnsubscribeToken("User@Example.com");
    expect(verifyUnsubscribeToken("user@example.com", token)).toBe(true);
    expect(verifyUnsubscribeToken("other@example.com", token)).toBe(false);

    const nl = readRel("src/app/api/newsletter/route.ts");
    expect(nl).toContain("sendNewsletterWelcomeEmail");
    expect(nl).not.toContain("alreadySubscribed: res.alreadySubscribed");
  });

  it("protects Cron routes with timing-safe CRON_SECRET and ships vercel.json + Migration 0014", () => {
    vi.stubEnv("CRON_SECRET", "");
    expect(verifyCronRequest(new Request("https://onielts.vn/api/cron/publish-scheduled"))?.status).toBe(503);

    vi.stubEnv("CRON_SECRET", "super-secret-cron-token-12345");
    expect(
      verifyCronRequest(
        new Request("https://onielts.vn/api/cron/publish-scheduled", {
          headers: { authorization: "Bearer wrong" },
        })
      )?.status
    ).toBe(401);
    expect(
      verifyCronRequest(
        new Request("https://onielts.vn/api/cron/publish-scheduled", {
          headers: { authorization: "Bearer super-secret-cron-token-12345" },
        })
      )
    ).toBeNull();

    const vercelJson = JSON.parse(readRel("vercel.json")) as {
      crons: Array<{ path: string; schedule: string }>;
    };
    // Vercel Hobby-safe: max 2 daily crons in vercel.json; frequent crons run via GitHub Actions
    expect(vercelJson.crons.length).toBeLessThanOrEqual(2);
    expect(vercelJson.crons.map((c) => c.path)).toContain("/api/cron/premium-reminders");

    const opsCronsYml = readRel(".github/workflows/ops-crons.yml");
    expect(opsCronsYml).toContain("/api/cron/publish-scheduled");
    expect(opsCronsYml).toContain("/api/cron/expire-pending-orders");

    const pgCronSql = readRel("supabase/migrations/0039_supabase_pg_cron_ops.sql");
    expect(pgCronSql).toContain("CREATE SCHEMA IF NOT EXISTS private;");
    expect(pgCronSql).toContain("SECURITY INVOKER");
    expect(pgCronSql).not.toContain("SECURITY DEFINER");
    expect(pgCronSql).toContain("vault.decrypted_secrets");
    expect(pgCronSql).toContain("'/api/cron/publish-scheduled'");
    expect(pgCronSql).toContain("'/api/cron/expire-pending-orders'");
    expect(pgCronSql).toContain("cron.schedule");

    const sql = readRel("supabase/migrations/0014_prod_hardening_rls_rpcs_and_ops.sql");
    expect(sql).toContain('DROP POLICY IF EXISTS "orders_insert_own_pending"');
    expect(sql).toContain('DROP POLICY IF EXISTS "ai_usage_insert_own_or_admin"');
    expect(sql).toContain("get_daily_ai_spend_usd");
    expect(sql).toContain("get_admin_dashboard_aggregates");
    expect(sql).toContain("premium_reminder_sent_at");
  });

  it("enforces store.ts production guard, proxy CSRF, admin-gated auth health, icons & backup workflow", () => {
    expect(readRel("src/lib/store.ts")).toContain('process.env.NODE_ENV === "production"');
    expect(readRel("src/proxy.ts")).toContain("verifyApiSameOrigin");
    expect(readRel("src/app/api/health/auth/route.ts")).toContain('authState.user?.role !== "admin"');
    expect(readRel("src/app/api/webhooks/payos/route.ts")).toContain("checkRateLimit");
    expect(readRel("src/instrumentation.ts")).toContain("validateProductionEnv");
    expect(fs.existsSync(path.join(ROOT, "src/app/favicon.ico"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "src/app/apple-icon.png"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, ".github/workflows/nightly-backup.yml"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "docs/PRODUCTION-OPERATIONS-RUNBOOK.md"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "public/next.svg"))).toBe(false);
  });
});
