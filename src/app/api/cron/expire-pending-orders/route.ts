import { recordOpsTaskSuccess } from "@/lib/ops-task-status";
import { NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { cancelPendingOrder } from "@/lib/db";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { logError, logInfo } from "@/lib/logger";
import { applyReconciledPayment, getPayosPaymentState } from "@/lib/payments/reconcile";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const STALE_PENDING_HOURS = 2;
const BATCH_SIZE = 16;
const CONCURRENCY = 4;

async function runExpirePendingOrders(req: Request) {
  const denied = verifyCronRequest(req);
  if (denied) return denied;

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, expiredCount: 0, mode: "local" });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Missing Supabase Admin client." }, { status: 503 });
  }

  const cutoffIso = new Date(Date.now() - STALE_PENDING_HOURS * 60 * 60 * 1000).toISOString();
  const { data, error } = await admin
    .from("orders")
    .select("id,order_code,amount_vnd")
    .eq("status", "pending")
    .eq("provider", "payos")
    .lt("created_at", cutoffIso)
    .order("checkout_checked_at", { ascending: true, nullsFirst: true })
    .order("created_at")
    .limit(BATCH_SIZE);

  if (error) {
    logError("cron.expire_pending_orders.failed", new Error(error.message));
    return NextResponse.json({ error: "Failed to read pending orders." }, { status: 500 });
  }

  const totals = { expiredCount: 0, cancelledCount: 0, recoveredCount: 0, unresolvedCount: 0, checkErrors: 0 };
  for (let index = 0; index < data.length; index += CONCURRENCY) {
    await Promise.all(data.slice(index, index + CONCURRENCY).map(async (order) => {
      const { error: touchError } = await admin.from("orders").update({ checkout_checked_at: new Date().toISOString() })
        .eq("status", "pending").eq("id", order.id);
      if (touchError) {
        totals.checkErrors++;
        return;
      }

      const code = Number(order.order_code);
      const amount = Number(order.amount_vnd);
      const state = await getPayosPaymentState(code);
      if (!state || state.amountVnd !== amount) {
        totals.unresolvedCount++;
        return;
      }
      if (state.status === "PAID") {
        const result = await applyReconciledPayment(code, amount, state);
        if (result?.ok) totals.recoveredCount++;
        else totals.unresolvedCount++;
        return;
      }
      if ((state.status === "EXPIRED" || state.status === "CANCELLED") && state.amountPaidVnd === 0) {
        if (await cancelPendingOrder(order.id, state.status === "EXPIRED" ? "expired" : "cancelled")) {
          if (state.status === "EXPIRED") totals.expiredCount++;
          else totals.cancelledCount++;
          return;
        }
      }
      totals.unresolvedCount++;
    }));
  }

  const ok = totals.unresolvedCount === 0 && totals.checkErrors === 0;
  if (ok) {
    await recordOpsTaskSuccess("expire-pending-orders");
    logInfo("cron.expire_pending_orders.done", totals);
  } else logError("cron.expire_pending_orders.reconciliation_required", undefined, totals);
  return NextResponse.json({ ok, ...totals }, { status: ok ? 200 : 503 });
}

export async function GET(req: Request) {
  return runExpirePendingOrders(req);
}

export async function POST(req: Request) {
  return runExpirePendingOrders(req);
}
