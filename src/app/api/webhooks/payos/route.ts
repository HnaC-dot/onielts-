import { NextResponse } from "next/server";
import { processVerifiedPayosWebhook } from "@/lib/payments/process-webhook";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { logError } from "@/lib/logger";

export async function POST(req: Request) {
  // POST-039: Allow higher burst ceiling (300/min) for PayOS shared egress IP during flash sales
  const rl = await checkRateLimit(`webhook:payos:${getRequestClientKey(req)}`, 300, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, message: "Too many webhook requests." },
      { status: 429 }
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json(
        { ok: false, message: "Payload webhook không hợp lệ." },
        { status: 400 }
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, message: "Payload webhook không phải JSON hợp lệ." },
      { status: 400 }
    );
  }

  try {
    const signature = String(
      body.signature ?? req.headers.get("x-payos-signature") ?? ""
    );

    const result = await processVerifiedPayosWebhook(body, signature);
    return NextResponse.json(result, { status: result.status });
  } catch (err) {
    logError("webhook.payos.unexpected_error", err);
    return NextResponse.json(
      { ok: false, message: "Lỗi hệ thống tạm thời khi xử lý webhook PayOS." },
      { status: 500 }
    );
  }
}
