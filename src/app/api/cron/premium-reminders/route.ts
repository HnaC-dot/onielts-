import { NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { isEmailServiceConfigured, sendPremiumExpiryReminderEmail } from "@/lib/email";
import { logError, logInfo, logWarn } from "@/lib/logger";
import { recordOpsTaskSuccess } from "@/lib/ops-task-status";

export const maxDuration = 60;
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

  if (!isEmailServiceConfigured()) {
    logWarn("cron.premium_reminders.mail_unavailable");
    return NextResponse.json({ error: "Dịch vụ email chưa sẵn sàng." }, { status: 503 });
  }
  const start = Date.now();
  const day = 86_400_000;
  const iso = (offset: number) => new Date(start + offset * day).toISOString();
  const midnight = new Date(start);
  midnight.setUTCHours(0, 0, 0, 0);
  const deadline = start + 46_000;
  const batchSize = 24;
  const concurrency = 3;
  let sentCount = 0;
  let skippedCount = 0;
  let nextGroup = 0;
  let deferred = false;

  // Pre-claim at most three rows. Rechecking the eligibility predicate in the
  // UPDATE prevents overlapping cron invocations from sending the same reminder.
  try {
    const today = await admin.from("profiles").select("id", { count: "exact", head: true })
      .gte("premium_reminder_sent_at", midnight.toISOString())
      .abortSignal(AbortSignal.timeout(3000));
    if (today.error || today.count == null) throw new Error("Reminder quota unavailable");
    // MASTER-089: Default cap 50/day leaves 50 emails/day headroom on Resend Free (100/day)
    // for critical OTP login and PayOS receipt emails.
    const rawCap = Number.parseInt(process.env.RESEND_REMINDER_DAILY_CAP ?? "", 10);
    const dailyCap = Number.isFinite(rawCap) ? Math.min(90, Math.max(1, rawCap)) : 50;
    let remaining = Math.max(0, dailyCap - today.count);

    // Prioritize final-day reminders, then T-7 through T-5.
    windows: for (const [phase, lower, upper, cooldown] of [
      ["final", 0, 1, 1], ["early", 4, 7, 4],
    ] as const) {
      const due = "premium_reminder_sent_at.is.null,premium_reminder_sent_at.lt." + iso(-cooldown);
      let cursor = "";
      while (true) {
        if (remaining <= 0 || Date.now() >= deadline) {
          deferred = true;
          break windows;
        }
        let query = admin.from("profiles").select("id,premium_expires_at")
          .eq("role", "learner").eq("is_locked", false).neq("email", "")
          .gt("premium_expires_at", iso(lower)).lte("premium_expires_at", iso(upper))
          .or(due);
        if (cursor) query = query.or(cursor);
        const { data, error } = await query.order("premium_expires_at").order("id")
          .limit(batchSize).abortSignal(AbortSignal.timeout(3000));
        if (error || !data) throw new Error("Reminder query failed");
        if (!data.length) break;
        const last = data[data.length - 1];
        cursor = "premium_expires_at.gt." + last.premium_expires_at +
          ",and(premium_expires_at.eq." + last.premium_expires_at + ",id.gt." + last.id + ")";

        for (let i = 0; i < data.length; i += concurrency) {
          const wait = nextGroup - Date.now();
          if (remaining <= 0 || Date.now() + Math.max(0, wait) >= deadline) {
            deferred = true;
            break windows;
          }
          if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
          const ids = data.slice(i, i + Math.min(concurrency, remaining)).map(row => row.id);
          const stamp = new Date().toISOString();
          const claim = await admin.from("profiles").update({ premium_reminder_sent_at: stamp })
            .in("id", ids).eq("role", "learner").eq("is_locked", false).neq("email", "")
            .gt("premium_expires_at", iso(lower)).lte("premium_expires_at", iso(upper))
            .or(due).select("id,email,full_name,premium_expires_at")
            .abortSignal(AbortSignal.timeout(3000));
          if (claim.error || !claim.data) throw new Error("Reminder claim failed");
          if (!claim.data.length) continue;
          nextGroup = Date.now() + 1000;
          remaining -= claim.data.length;
          const sent = await Promise.allSettled(claim.data.map(async row => {
            const expires = String(row.premium_expires_at);
            return sendPremiumExpiryReminderEmail({
              to: String(row.email).trim(), fullName: row.full_name || undefined,
              daysLeft: Math.max(1, Math.ceil((Date.parse(expires) - start) / day)),
              expiresAtIso: expires,
              idempotencyKey: ["premium", row.id, Date.parse(expires), phase].join("/"),
            });
          }));
          const failed = claim.data.filter((_, index) => {
            const result = sent[index];
            return result.status === "rejected" || !result.value.ok;
          });
          sentCount += sent.length - failed.length;
          skippedCount += failed.length;
          if (failed.length) {
            const release = await admin.from("profiles").update({ premium_reminder_sent_at: null })
              .in("id", failed.map(row => row.id)).eq("premium_reminder_sent_at", stamp)
              .abortSignal(AbortSignal.timeout(3000));
            if (release.error) throw new Error("Reminder release failed");
            logWarn("cron.premium_reminders.delivery_failed", { count: failed.length, phase });
          }
        }
        if (data.length < batchSize) break;
      }
    }
  } catch (err) {
    logError("cron.premium_reminders.failed", err, { sentCount, skippedCount });
    return NextResponse.json({ error: "Không thể hoàn tất gửi nhắc hạn.", sentCount, skippedCount }, { status: 503 });
  }
  // MASTER-111: Opportunistically prune abandoned exam drafts older than 30 days once/day
  try {
    const staleDraftCutoff = new Date(start - 30 * day).toISOString();
    await admin
      .from("test_session_drafts")
      .delete()
      .lt("updated_at", staleDraftCutoff)
      .abortSignal(AbortSignal.timeout(3000));
  } catch {
    // Non-fatal cleanup; never fail reminder cron if drafts table is absent
  }
  await recordOpsTaskSuccess("premium-reminders");
  logInfo("cron.premium_reminders.done", { sentCount, skippedCount, deferred });
  return NextResponse.json({ ok: true, sentCount, skippedCount, deferred });
}

export async function GET(req: Request) {
  return runPremiumReminders(req);
}

export async function POST(req: Request) {
  return runPremiumReminders(req);
}
