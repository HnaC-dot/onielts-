import { recordOpsTaskSuccess } from "@/lib/ops-task-status";
import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { invalidateServerCache } from "@/lib/server-ttl-cache";
import { verifyCronRequest } from "@/lib/cron-auth";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { logError, logInfo } from "@/lib/logger";

export const dynamic = "force-dynamic";

async function runPublishScheduled(req: Request) {
  const denied = verifyCronRequest(req);
  if (denied) return denied;

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, publishedCount: 0, mode: "local" });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Missing Supabase Admin client." }, { status: 503 });
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await admin
    .from("blog_posts")
    .update({
      status: "published",
      is_published: true,
      published_at: nowIso,
    })
    .eq("status", "scheduled")
    .lte("scheduled_at", nowIso)
    .select("id, slug");

  if (error) {
    logError("cron.publish_scheduled.failed", new Error(error.message));
    return NextResponse.json({ error: "Failed to publish scheduled posts." }, { status: 500 });
  }

  const promoted = data ?? [];
  if (promoted.length > 0) {
    invalidateServerCache("catalog:blog:");
    try {
      revalidateTag("catalog-blog", { expire: 0 });
      revalidatePath("/");
      revalidatePath("/blog");
      revalidatePath("/sitemap.xml");
      for (const p of promoted) {
        if (p.slug) revalidatePath(`/blog/${p.slug}`);
      }
    } catch {
      // ignore outside Next request context
    }
  }

  await recordOpsTaskSuccess("publish-scheduled");
  logInfo("cron.publish_scheduled.done", { publishedCount: promoted.length });
  return NextResponse.json({ ok: true, publishedCount: promoted.length });
}

export async function GET(req: Request) {
  return runPublishScheduled(req);
}

export async function POST(req: Request) {
  return runPublishScheduled(req);
}
