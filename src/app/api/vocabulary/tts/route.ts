import { NextResponse } from "next/server";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";

export const maxDuration = 15;

const MAX_TEXT_LENGTH = 450;
const CHUNK_LIMIT = 180;
const MAX_CHUNKS = 3;
const UPSTREAM_TIMEOUT_MS = 4500;
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function normalizeSpeechText(raw: string): string {
  return raw
    .replace(/\r\n/g, " ")
    .replace(/\s+/g, " ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .trim();
}

function splitTextForGoogleTts(text: string): string[] {
  if (text.length <= CHUNK_LIMIT) return [text];

  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > CHUNK_LIMIT && chunks.length < MAX_CHUNKS - 1) {
    const windowStr = remaining.slice(0, CHUNK_LIMIT + 1);
    let cut = -1;

    // Prefer natural sentence / clause breaks first
    for (const sep of [". ", "! ", "? ", "; ", ", ", " — ", " - "]) {
      const idx = windowStr.lastIndexOf(sep);
      if (idx >= Math.floor(CHUNK_LIMIT * 0.45)) {
        cut = idx + sep.length;
        break;
      }
    }

    // Fallback to last word boundary
    if (cut < 0) {
      const spaceIdx = windowStr.lastIndexOf(" ");
      cut = spaceIdx > 20 ? spaceIdx : CHUNK_LIMIT;
    }

    const piece = remaining.slice(0, cut).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(cut).trim();
  }

  if (remaining) {
    chunks.push(remaining.slice(0, CHUNK_LIMIT).trim());
  }

  return chunks.filter(Boolean);
}

function stripId3v2Header(buf: Uint8Array): Uint8Array {
  if (
    buf.length >= 10 &&
    buf[0] === 0x49 && // I
    buf[1] === 0x44 && // D
    buf[2] === 0x33 // 3
  ) {
    const size =
      ((buf[6] & 0x7f) << 21) |
      ((buf[7] & 0x7f) << 14) |
      ((buf[8] & 0x7f) << 7) |
      (buf[9] & 0x7f);
    const offset = 10 + size;
    if (offset < buf.length) {
      return buf.subarray(offset);
    }
  }
  return buf;
}

async function fetchGoogleTtsChunk(
  chunk: string,
  lang: "en-GB" | "en-US"
): Promise<Uint8Array | null> {
  const encoded = encodeURIComponent(chunk);
  const endpoints = [
    `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${lang}&q=${encoded}`,
    `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encoded}`,
  ];

  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: {
          "User-Agent": BROWSER_UA,
          Referer: "https://translate.google.com/",
          Accept: "audio/mpeg,audio/*;q=0.9,*/*;q=0.8",
        },
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) continue;
      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
      if (!contentType.includes("audio") && !contentType.includes("octet-stream")) {
        continue;
      }
      const arr = new Uint8Array(await res.arrayBuffer());
      if (arr.byteLength > 100) {
        return stripId3v2Header(arr);
      }
    } catch {
      // Try next fallback endpoint
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawText = searchParams.get("text") ?? "";
  const rawLang = searchParams.get("lang") ?? "en-GB";
  const lang: "en-GB" | "en-US" = rawLang === "en-US" ? "en-US" : "en-GB";

  const text = normalizeSpeechText(rawText);
  if (!text || text.length > MAX_TEXT_LENGTH) {
    return NextResponse.json(
      { error: "Nội dung cần đọc không hợp lệ (1–450 ký tự)." },
      { status: 400 }
    );
  }

  const rate = await checkRateLimit(
    `vocab-tts:${getRequestClientKey(req)}`,
    90,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Quá nhiều lượt đọc, thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  // POST-043: Fetch TTS chunks concurrently so worst-case latency stays <= 9s (< 15s maxDuration)
  const chunks = splitTextForGoogleTts(text);
  const results = await Promise.all(
    chunks.map((chunk) => fetchGoogleTtsChunk(chunk, lang))
  );
  if (results.some((audio) => !audio)) {
    return NextResponse.json(
      { error: "Không thể tải giọng đọc lúc này." },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
  const buffers = results as Uint8Array[];

  const totalLength = buffers.reduce((sum, b) => sum + b.byteLength, 0);
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const b of buffers) {
    merged.set(b, offset);
    offset += b.byteLength;
  }

  return new NextResponse(merged, {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Content-Length": String(merged.byteLength),
      "X-Vocab-Audio-Source": "google-tts",
      "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
    },
  });
}
