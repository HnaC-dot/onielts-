import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import {
  isAzureSpeechConfigured,
  synthesizeAzureSpeechMp3,
} from "@/lib/azure-speech";

export const maxDuration = 30;

const ttsSchema = z.object({
  text: z.string().trim().min(1).max(2500),
});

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
      { error: "Vui lòng đăng nhập để nghe giọng đọc AI.", loginRequired: true },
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

  let parsedText = "";
  try {
    const body = await req.json();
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
    console.error("[speaking/tts] Azure TTS error:", err);
    return NextResponse.json(
      { error: "Không thể tổng hợp giọng đọc lúc này." },
      { status: 502, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
