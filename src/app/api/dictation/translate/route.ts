import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-json";

export const dynamic = "force-dynamic";

const translateBodySchema = z.object({
  text: z.string().trim().min(1).max(1500),
  sl: z.string().trim().min(2).max(10).default("en"),
  tl: z.string().trim().min(2).max(10).default("vi"),
});

async function runGoogleTranslate(
  text: string,
  sl = "en",
  tl = "vi"
): Promise<string> {
  const endpoint = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
    sl
  )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(endpoint, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0",
      },
    });
    if (!res.ok) {
      throw new Error(`Translate endpoint HTTP ${res.status}`);
    }
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data) || !Array.isArray(data[0])) {
      return "";
    }
    return (data[0] as unknown[])
      .map((segment) =>
        Array.isArray(segment) && typeof segment[0] === "string"
          ? segment[0]
          : ""
      )
      .join("")
      .trim();
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { ok: false, error: "CSRF origin mismatch." },
      { status: 403 }
    );
  }

  const clientKey = getRequestClientKey(req);
  const rl = await checkRateLimit(`yt-translate:${clientKey}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Quá nhiều yêu cầu dịch, vui lòng thử lại sau." },
      { status: 429 }
    );
  }

  const parsedJson = await readJsonBody(req);
  if (!parsedJson.ok) return parsedJson.response;

  const validated = translateBodySchema.safeParse(parsedJson.data);
  if (!validated.success) {
    return NextResponse.json(
      { ok: false, error: "Nội dung cần dịch không hợp lệ." },
      { status: 400 }
    );
  }

  try {
    const translatedText = await runGoogleTranslate(
      validated.data.text,
      validated.data.sl,
      validated.data.tl
    );
    if (!translatedText) {
      return NextResponse.json(
        { ok: false, error: "Không nhận được bản dịch từ Google Translate." },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { ok: true, translatedText },
      { headers: { "Cache-Control": "private, max-age=3600" } }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Dịch vụ dịch tạm thời không phản hồi." },
      { status: 502 }
    );
  }
}
