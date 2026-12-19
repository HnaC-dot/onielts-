import "server-only";
import { createSupabaseAdminClient } from "./supabase/server";
import { logError } from "./logger";

const TASK_STALE_THRESHOLDS_MS = {
  "publish-scheduled": 2 * 60 * 60_000,
  "expire-pending-orders": 2 * 60 * 60_000,
  // MASTER-089: Daily Vercel Hobby cron has a 26h staleness budget (allows Hobby minute drift)
  "premium-reminders": 26 * 60 * 60_000,
} as const;
const tasks = Object.keys(TASK_STALE_THRESHOLDS_MS) as Array<keyof typeof TASK_STALE_THRESHOLDS_MS>;
const pendingOrderStaleAfterMs = 2 * 60 * 60_000;
type OpsTask = keyof typeof TASK_STALE_THRESHOLDS_MS;

export async function recordOpsTaskSuccess(task: OpsTask): Promise<void> {
  try {
    const db = createSupabaseAdminClient();
    if (!db) return;
    const { error } = await db.from("ops_task_success")
      .upsert({ task, last_success_at: new Date().toISOString() })
      .abortSignal(AbortSignal.timeout(1800));
    if (error) logError("ops.task_observation_failed", undefined, { task, code: error.code });
  } catch {
    logError("ops.task_observation_failed", undefined, { task });
  }
}

export async function getOpsTaskHealth() {
  const db = createSupabaseAdminClient();
  if (!db) return { status: "unavailable" as const };
  try {
    const cutoff = new Date(Date.now() - pendingOrderStaleAfterMs).toISOString();
    const [{ data, error }, pending] = await Promise.all([
      db.from("ops_task_success").select("task,last_success_at")
        .in("task", tasks).abortSignal(AbortSignal.timeout(1800)),
      db.from("orders").select("id").eq("provider", "payos").eq("status", "pending")
        .lt("created_at", cutoff).limit(1).abortSignal(AbortSignal.timeout(1800)),
    ]);
    if (error) return { status: "unavailable" as const };
    const now = Date.now();
    const stale = tasks.filter((task) => {
      const timestamp = data?.find((row) => row.task === task)?.last_success_at;
      return !timestamp || now - Date.parse(timestamp) > TASK_STALE_THRESHOLDS_MS[task];
    });
    return {
      status: stale.length > 0 ? "stale" as const : "ok" as const,
      stale,
      pendingPayosReconciliation: pending.error ? null : Boolean(pending.data?.length),
    };
  } catch {
    return { status: "unavailable" as const };
  }
}
