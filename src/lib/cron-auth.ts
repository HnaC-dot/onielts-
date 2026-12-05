import "server-only";
import crypto from "node:crypto";
import { NextResponse } from "next/server";

/**
 * Verifies Vercel Cron / scheduler requests using constant-time comparison
 * against `Authorization: Bearer <CRON_SECRET>`. Fail-closed if unset.
 */
export function verifyCronRequest(req: Request): NextResponse | null {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret.length < 16) {
    return NextResponse.json(
      { error: "CRON_SECRET chưa được cấu hình hợp lệ." },
      { status: 503 }
    );
  }

  const authHeader = req.headers.get("authorization") || "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader, "utf8");
  const b = Buffer.from(expected, "utf8");

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json(
      { error: "Unauthorized cron invocation." },
      { status: 401 }
    );
  }

  return null;
}
