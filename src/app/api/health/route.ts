import { getOpsTaskHealth } from "@/lib/ops-task-status";
import { NextResponse } from "next/server";
import { isTurnstileFullyConfigured } from "@/lib/bot-protection";
import { getPaymentProvider } from "@/lib/payments";
import { isUpstashRateLimitConfigured } from "@/lib/rate-limit";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
  isSupabaseConfigured,
  isServiceRoleConfigured,
} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Lightweight production readiness & uptime health endpoint.
 * Performs a bounded database connectivity probe when Supabase is configured.
 * Returns ONLY status flags — never secrets, tokens, emails, or stack traces.
 */
export async function GET() {
  const supabaseConfigured = isSupabaseConfigured();
  const production = process.env.NODE_ENV === "production";
  const ready = supabaseConfigured && (!production || isServiceRoleConfigured());
  const cronHealth = ready ? getOpsTaskHealth().catch(() => ({ status: "unavailable" })) : null;
  let databaseStatus: "ok" | "local_fallback" | "error" = supabaseConfigured
    ? "error"
    : "local_fallback";
  let latencyMs: number | null = null;

  if (ready) {
    const started = Date.now();
    let probeTimer: ReturnType<typeof setTimeout> | null = null;
    try {
      const sb = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
      if (sb) {
        const probe = Promise.race([
          sb.from("pricing_plans").select("id").limit(1),
          new Promise<{ error: { message: string } }>((resolve) => {
            probeTimer = setTimeout(() => resolve({ error: { message: "timeout" } }), 2500);
          }),
        ]);
        const { error } = await probe;
        if (!error) {
          databaseStatus = "ok";
        }
      }
      latencyMs = Date.now() - started;
    } catch {
      databaseStatus = "error";
      latencyMs = Date.now() - started;
    } finally {
      if (probeTimer) clearTimeout(probeTimer);
    }
  }

  const resolvedCron = cronHealth ? await cronHealth : { status: "local_fallback" as const };
  const cronOk =
    !supabaseConfigured ||
    (resolvedCron.status === "ok" &&
      !("pendingPayosReconciliation" in resolvedCron && resolvedCron.pendingPayosReconciliation === true));
  const dbHealthy = databaseStatus === "ok" || (!production && databaseStatus === "local_fallback");
  const healthy = dbHealthy && cronOk;
  const rawSha = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT_SHA || "").trim();
  const commit = rawSha ? rawSha.slice(0, 7) : undefined;

  return NextResponse.json(
    {
      ok: healthy,
      status: healthy ? "ok" : "degraded",
      ...(commit ? { commit } : {}),
      timestamp: new Date().toISOString(),
      latencyMs,
      checks: {
        database: databaseStatus,
        cron: resolvedCron,
        upstashRateLimit: isUpstashRateLimitConfigured(),
        aiConfigured: Boolean(process.env.DEEPSEEK_API_KEY?.trim()),
        deepseekConfigured: Boolean(process.env.DEEPSEEK_API_KEY?.trim()),
        azureSpeechConfigured: Boolean(
          process.env.AZURE_SPEECH_KEY?.trim() && process.env.AZURE_SPEECH_REGION?.trim()
        ),
        payosConfigured: getPaymentProvider("payos").isConfigured(),
        turnstileConfigured: isTurnstileFullyConfigured(),
        sentryConfigured: Boolean(
          process.env.SENTRY_DSN?.trim() || process.env.NEXT_PUBLIC_SENTRY_DSN?.trim()
        ),
      },
    },
    {
      status: healthy ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
