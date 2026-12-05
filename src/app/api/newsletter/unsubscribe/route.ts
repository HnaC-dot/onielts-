import { NextResponse } from "next/server";
import { verifyUnsubscribeToken } from "@/lib/email";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";
import { updateStore } from "@/lib/store";
import { logInfo } from "@/lib/logger";

export const dynamic = "force-dynamic";

async function markUnsubscribed(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!isSupabaseConfigured()) {
    updateStore((store) => {
      const target = store.newsletter_subscribers.find(
        (s) => s.email.toLowerCase() === normalized
      );
      if (target) target.status = "unsubscribed";
    });
    return true;
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return false;
  const { error } = await admin
    .from("newsletter_subscribers")
    .update({ status: "unsubscribed" })
    .eq("email", normalized);
  return !error;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const email = (searchParams.get("email") ?? "").trim().toLowerCase();
  const sig = (searchParams.get("sig") ?? "").trim();

  if (!verifyUnsubscribeToken(email, sig)) {
    return new NextResponse(
      `<!doctype html><html lang="vi"><body style="font-family:system-ui,sans-serif;max-width:520px;margin:48px auto;padding:24px;">
        <h2>Liên kết hủy đăng ký không hợp lệ</h2>
        <p>Liên kết đã bị thay đổi hoặc hết hiệu lực. Vui lòng liên hệ bộ phận hỗ trợ Ôn IELTS nếu bạn cần trợ giúp.</p>
      </body></html>`,
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  await markUnsubscribed(email);
  logInfo("newsletter.unsubscribed", { via: "get" });

  return new NextResponse(
    `<!doctype html><html lang="vi"><body style="font-family:system-ui,sans-serif;max-width:520px;margin:48px auto;padding:24px;">
      <h2 style="color:#059669;">Đã hủy đăng ký bản tin thành công</h2>
      <p>Email của bạn sẽ không còn nhận các bản tin định kỳ từ Ôn IELTS.</p>
      <p><a href="/" style="color:#059669;font-weight:600;">← Quay về trang chủ Ôn IELTS</a></p>
    </body></html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

/**
 * Supports RFC 8058 One-Click List-Unsubscribe POST requests from Gmail/Apple Mail.
 */
export async function POST(req: Request) {
  const { searchParams } = new URL(req.url);
  const email = (searchParams.get("email") ?? "").trim().toLowerCase();
  const sig = (searchParams.get("sig") ?? "").trim();

  if (!verifyUnsubscribeToken(email, sig)) {
    return NextResponse.json(
      { error: "Mã xác thực hủy đăng ký không hợp lệ." },
      { status: 400 }
    );
  }

  const ok = await markUnsubscribed(email);
  logInfo("newsletter.unsubscribed", { via: "post" });
  return NextResponse.json({ ok });
}
