import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { exportPersonalDataForUser } from "@/lib/dsar-server";
import { logError } from "@/lib/logger";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

/**
 * MASTER-053 (DSAR Export): Authenticated learner can export a complete machine-readable
 * JSON copy of their personal profile, study history, drafts, flashcards, and order summaries.
 */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để tải dữ liệu cá nhân." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const rate = await checkRateLimit(
    `dsar-export:${getRequestClientKey(req, user.id)}`,
    5,
    60 * 60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Bạn đã xuất dữ liệu quá số lần cho phép trong giờ. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
      },
      { status: 429, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const payload = await exportPersonalDataForUser(user.id);
    if (!payload) {
      return NextResponse.json(
        { error: "Không tìm thấy hồ sơ người dùng." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const dateStamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        ...NO_STORE_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="onielts-personal-data-${dateStamp}.json"`,
      },
    });
  } catch (err) {
    logError("dsar.export_failed", err);
    return NextResponse.json(
      { error: "Không thể xuất dữ liệu cá nhân lúc này." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
