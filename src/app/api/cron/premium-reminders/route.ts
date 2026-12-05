import { NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { sendPremiumExpiryReminderEmail } from "@/lib/email";
import { logError, logInfo } from "@/lib/logger";

export const dynamic = "force-dynamic";

async function runPremiumReminders(req: Request) {
  const denied = verifyCronRequest(req);
  if (denied) return denied;

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, sentCount: 0, mode: "local" });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Missing Supabase Admin client." }, { status: 503 });
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const sevenDaysIso = new Date(nowMs + 7 * 86_400_000).toISOString();
  const fiveDaysAgoMs = nowMs - 5 * 86_400_000;

  const { data, error } = await admin
    .from("profiles")
    .select("id, email, full_name, premium_expires_at, premium_reminder_sent_at")
    .eq("role", "learner")
    .eq("is_locked", false)
    .gt("premium_expires_at", nowIso)
    .lte("premium_expires_at", sevenDaysIso)
    .limit(200);

  if (error) {
    logError("cron.premium_reminders.query_failed", new Error(error.message));
    return NextResponse.json({ error: "Failed to query expiring profiles." }, { status: 500 });
  }

  let sentCount = 0;
  let skippedCount = 0;

  for (const row of data ?? []) {
    const email = String(row.email ?? "").trim();
    const expiresAt = String(row.premium_expires_at ?? "");
    if (!email || !expiresAt) continue;

    const daysLeft = Math.max(
      1,
      Math.ceil((Date.parse(expiresAt) - nowMs) / 86_400_000)
    );
    // Send on T-7..T-5 window or T-1 final day, avoiding duplicate daily emails
    const lastSentMs = row.premium_reminder_sent_at
      ? Date.parse(String(row.premium_reminder_sent_at))
      : 0;
    const isFinalDay = daysLeft <= 1;
    if (!isFinalDay && lastSentMs > fiveDaysAgoMs) {
      skippedCount += 1;
      continue;
    }
    if (isFinalDay && lastSentMs > nowMs - 20 * 3_600_000) {
      skippedCount += 1;
      continue;
    }

    const res = await sendPremiumExpiryReminderEmail({
      to: email,
      fullName: row.full_name ? String(row.full_name) : undefined,
      daysLeft,
      expiresAtIso: expiresAt,
    });
    if (res.ok) {
      sentCount += 1;
      await admin
        .from("profiles")
        .update({ premium_reminder_sent_at: new Date().toISOString() })
        .eq("id", row.id);
    } else {
      skippedCount += 1;
    }
  }

  logInfo("cron.premium_reminders.done", { sentCount, skippedCount });
  return NextResponse.json({ ok: true, sentCount, skippedCount });
}

export async function GET(req: Request) {
  return runPremiumReminders(req);
}

export async function POST(req: Request) {
  return runPremiumReminders(req);
}
