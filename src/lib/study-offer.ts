import "server-only";
import { getStorefrontPlans } from "./db";
import { getPremiumDailyAiLimit, getQuotaWindowStartIso, type UsageCheckResult } from "./usage-limits";
import { initialPlan } from "./premium-offer";
import { createSupabaseAdminClient } from "./supabase/server";

export function nextReset(period: UsageCheckResult["period"], now = new Date()) {
  const reset = new Date(getQuotaWindowStartIso(period, now));
  if (period === "monthly") reset.setUTCMonth(reset.getUTCMonth() + 1);
  else reset.setUTCDate(reset.getUTCDate() + 1);
  return reset.toISOString();
}

// Compare against completed evaluations across both skills, not a monthly counter.
// Quota reservations and per-task cost rows must not create first-evaluation events.
async function isFirstEvaluation(userId: string, reservationId: string) {
  try {
    const db = createSupabaseAdminClient();
    if (!db) return false;
    const { data, error } = await db.from("ai_usage_logs").select("id")
      .eq("user_id", userId).eq("cached", false).eq("status", "completed")
      .in("quota_bucket", ["writing_eval", "speaking_eval"])
      .order("created_at").order("id").limit(1).abortSignal(AbortSignal.timeout(1200)).maybeSingle();
    return !error && data?.id === reservationId;
  } catch {
    return false;
  }
}

export async function studyUsage(
  usage: UsageCheckResult | null,
  evaluation?: { userId: string; reservationId: string | null; mocked: boolean }
): Promise<UsageCheckResult | null> {
  if (!usage || usage.limit === null || evaluation?.mocked) return usage;
  const snapshot: UsageCheckResult = { ...usage, resetsAt: nextReset(usage.period), premiumDaily: getPremiumDailyAiLimit() };
  if (evaluation) {
    if (usage.used === 1 && evaluation.reservationId) {
      snapshot.firstEvaluation = await isFirstEvaluation(evaluation.userId, evaluation.reservationId);
    }
    return snapshot;
  }
  if (!usage.isPremium && usage.remaining === 0) {
    try {
      const plan = initialPlan(await getStorefrontPlans());
      if (plan) snapshot.offer = { slug: plan.slug, months: plan.duration_months, price: plan.price_vnd };
    } catch {
      // A pricing outage must not prevent access to the free-study option.
    }
  }
  return snapshot;
}
