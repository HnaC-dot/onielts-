import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import {
  isAzureSpeechConfigured,
  synthesizeAzureSpeechMp3,
} from "@/lib/azure-speech";

export const maxDuration = 30;

const ttsSchema = z.object({
  text: z.string().trim().min(1).max(2500),
});

function dailyLimit(raw: string | undefined, fallback: number): number {
  const number = Number(raw);
  return Number.isSafeInteger(number) && number > 0 && number <= 10_000_000 ? number : fallback;
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để nghe giọng đọc của Onie.", loginRequired: true },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  if (!isAzureSpeechConfigured()) {
    return NextResponse.json(
      { error: "Giọng đọc Onie tạm thời chưa sẵn sàng." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(`speaking-tts:${clientKey}`, 40, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Bạn bấm nghe hơi nhanh, vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  const maxBodyBytes = 16_384;
  if (Number(req.headers.get("content-length")) > maxBodyBytes) {
    return NextResponse.json({ error: "Yêu cầu quá lớn." }, { status: 413 });
  }
  let parsedText = "";
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, "utf8") > maxBodyBytes) {
      return NextResponse.json({ error: "Yêu cầu quá lớn." }, { status: 413 });
    }
    const body: unknown = JSON.parse(raw);
    const parsed = ttsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Nội dung cần đọc không hợp lệ." },
        { status: 400 }
      );
    }
    parsedText = parsed.data.text;
  } catch {
    return NextResponse.json(
      { error: "Nội dung yêu cầu không hợp lệ." },
      { status: 400 }
    );
  }

  let reservedDb: ReturnType<typeof createSupabaseAdminClient> = null;
  let reservedCharacters = 0;

  if (isSupabaseConfigured() || process.env.NODE_ENV === "production") {
    const db = createSupabaseAdminClient();
    if (!db) {
      return NextResponse.json({ error: "Chưa kiểm tra được hạn mức giọng đọc." }, { status: 503 });
    }
    const charCount = Array.from(parsedText).length;
    const { data, error } = await db.rpc("reserve_speaking_tts_characters", {
      p_user_id: user.id,
      p_characters: charCount,
      p_user_limit: dailyLimit(process.env.AZURE_TTS_USER_DAILY_CHARACTERS, 10_000),
      p_site_limit: dailyLimit(process.env.AZURE_TTS_SITE_DAILY_CHARACTERS, 75_000),
    });
    if (error || !["allowed", "user_limit", "site_limit", "denied"].includes(String(data))) {
      return NextResponse.json({ error: "Chưa kiểm tra được hạn mức giọng đọc." }, { status: 503 });
    }
    if (data !== "allowed") {
      return NextResponse.json({ error: "Đã hết hạn mức giọng đọc hoặc tài khoản không thể sử dụng." }, {
        status: data === "denied" ? 403 : 429,
      });
    }
    reservedDb = db;
    reservedCharacters = charCount;
  }

  try {
    const mp3Buffer = await synthesizeAzureSpeechMp3(parsedText);
    return new NextResponse(new Uint8Array(mp3Buffer), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(mp3Buffer.byteLength),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    // POST-052: Refund reserved character quota if upstream Azure TTS fails
    if (reservedDb && reservedCharacters > 0) {
      try {
        await reservedDb.rpc("refund_speaking_tts_characters", {
          p_user_id: user.id,
          p_characters: reservedCharacters,
        });
      } catch {
        // Best-effort refund; never mask original upstream error
      }
    }
    logError("speaking.tts_azure_failed", err);
    return NextResponse.json(
      { error: "Không thể tổng hợp giọng đọc lúc này." },
      { status: 502, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
