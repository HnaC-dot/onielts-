import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { findOrderByCodeForUser } from "@/lib/db";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";

function reply(status: number, purchase: Record<string, string | number> | null = null) {
  return NextResponse.json({ purchase }, { status, headers: { "Cache-Control": "private, no-store" } });
}

// The return URL is only a lookup hint. This route never fulfils or reconciles an order.
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("orderCode") ?? "";
  if (!/^[1-9]\d{0,15}$/.test(code) || !Number.isSafeInteger(Number(code))) return reply(400);
  const user = await getCurrentUser();
  if (!user) return reply(401);
  const limit = await checkRateLimit("checkout-status:" + getRequestClientKey(req, user.id), 20, 60_000);
  if (!limit.allowed) return reply(429);
  const order = await findOrderByCodeForUser(Number(code), user.id);
  if (!order || order.user_id !== user.id || order.provider !== "payos") return reply(404);
  if (order.status === "pending") return reply(202);
  const age = Date.now() - Date.parse(order.paid_at ?? "");
  if (order.status !== "paid" || !order.webhook_event_id || order.webhook_event_id.startsWith("SANDBOX-") ||
      !Number.isFinite(age) || age < -60_000 || age > 86_400_000 ||
      !Number.isSafeInteger(order.amount_vnd) || order.amount_vnd <= 0) return reply(404);

  return reply(200, {
    transaction_id: createHash("sha256").update("purchase:" + order.id).digest("hex").slice(0, 32),
    value: order.amount_vnd, currency: "VND", plan_months: order.duration_months,
  });
}
