import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  getUserMistakeNotebook,
  MistakeNotebookUnavailableError,
} from "@/lib/mistake-notebook-server";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để xem Sổ tay lỗi sai." },
      { status: 401 }
    );
  }

  const rate = await checkRateLimit(
    `mistakes-get:${getRequestClientKey(req, user.id)}`,
    30,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  try {
    const payload = await getUserMistakeNotebook(user.id);
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    if (err instanceof MistakeNotebookUnavailableError) {
      return NextResponse.json(
        { error: err.message },
        { status: 503, headers: { "Cache-Control": "private, no-store" } }
      );
    }
    throw err;
  }
}
