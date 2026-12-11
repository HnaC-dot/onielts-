import "server-only";
import { createSupabaseAdminClient } from "./supabase/server";
import { logError } from "./logger";

const tasks = ["publish-scheduled", "expire-pending-orders"] as const;
const staleAfterMs = 2 * 60 * 60_000;
type OpsTask = typeof tasks[number];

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
    const cutoff = new Date(Date.now() - staleAfterMs).toISOString();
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
      return !timestamp || now - Date.parse(timestamp) > staleAfterMs;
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
