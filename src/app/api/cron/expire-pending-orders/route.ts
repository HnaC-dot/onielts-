import { NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { logError, logInfo } from "@/lib/logger";

export const dynamic = "force-dynamic";

const STALE_PENDING_HOURS = 2;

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

  const cutoffIso = new Date(
    Date.now() - STALE_PENDING_HOURS * 60 * 60 * 1000
  ).toISOString();

  const { data, error } = await admin
    .from("orders")
    .update({ status: "expired" })
    .eq("status", "pending")
    .lt("created_at", cutoffIso)
    .select("id");

  if (error) {
    logError("cron.expire_pending_orders.failed", new Error(error.message));
    return NextResponse.json({ error: "Failed to expire pending orders." }, { status: 500 });
  }

  const expiredCount = (data ?? []).length;
  logInfo("cron.expire_pending_orders.done", { expiredCount, cutoffIso });
  return NextResponse.json({ ok: true, expiredCount });
}

export async function GET(req: Request) {
  return runExpirePendingOrders(req);
}

export async function POST(req: Request) {
  return runExpirePendingOrders(req);
}
