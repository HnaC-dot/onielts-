import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { readJsonBody } from "@/lib/request-json";
import { getCurrentUser, DEMO_USER_COOKIE } from "@/lib/auth";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { updateOwnProfile } from "@/lib/db";
import { deleteOrAnonymizeUserAccount } from "@/lib/dsar-server";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { logError } from "@/lib/logger";

const updateProfileSchema = z.object({
  full_name: z.string().trim().min(2).max(100),
  target_band: z.number().min(4).max(9),
  current_band: z.number().min(0).max(9).nullable().optional(),
  hide_from_leaderboard: z.boolean().optional(),
});

const deleteAccountSchema = z.object({
  confirm: z.literal("DELETE"),
});

export async function PATCH(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  }

  const rate = await checkRateLimit(
    `profile:${getRequestClientKey(req, user.id)}`,
    15,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Bạn cập nhật hồ sơ quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
      },
      { status: 429 }
    );
  }

  try {
    const jsonResult = await readJsonBody(req);
    if (!jsonResult.ok) return jsonResult.response;
    const parsed = updateProfileSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Thông tin hồ sơ không hợp lệ." },
        { status: 400 }
      );
    }

    const updated = await updateOwnProfile(user.id, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: "Không tìm thấy hồ sơ." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, profile: updated });
  } catch (err) {
    logError("profile.update_failed", err);
    return NextResponse.json({ error: "Lỗi cập nhật hồ sơ." }, { status: 500 });
  }
}

/**
 * MASTER-053 (DSAR Self-Service Account Deletion):
 * Permanently deletes personal learning data and anonymizes accounting records.
 */
export async function DELETE(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  }

  const rate = await checkRateLimit(
    `profile-delete:${getRequestClientKey(req, user.id)}`,
    3,
    60 * 60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Quá nhiều yêu cầu xóa tài khoản. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
      },
      { status: 429 }
    );
  }

  const jsonResult = await readJsonBody(req);
  if (!jsonResult.ok) return jsonResult.response;
  const parsed = deleteAccountSchema.safeParse(jsonResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Vui lòng xác nhận bằng chuỗi DELETE để xóa tài khoản." },
      { status: 400 }
    );
  }

  try {
    const result = await deleteOrAnonymizeUserAccount({
      userId: user.id,
      userEmail: user.email,
      actorId: user.id,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    // POST-010: Clear Supabase SSR auth session cookies immediately on self-deletion
    if (isSupabaseConfigured()) {
      try {
        const sb = await createSupabaseServerClient();
        await sb?.auth.signOut();
      } catch {
        // Best-effort cookie cleanup; auth user is already deleted.
      }
    }

    const res = NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "private, no-store" } }
    );
    res.cookies.set(DEMO_USER_COOKIE, "logged_out", {
      path: "/",
      maxAge: 0,
      httpOnly: true,
      sameSite: "lax",
    });
    return res;
  } catch (err) {
    logError("profile.delete_failed", err);
    return NextResponse.json(
      { error: "Không thể xóa tài khoản lúc này." },
      { status: 500 }
    );
  }
}
