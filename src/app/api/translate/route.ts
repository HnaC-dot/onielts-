import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import {
  normalizeTranslateInput,
  translateSelectionText,
} from "@/lib/text-translate";

export const maxDuration = 15;

const bodySchema = z.object({
  text: z.string().trim().min(1).max(500),
});

async function handleTranslate(req: Request, rawText: string) {
  const user = await getCurrentUser();
  const clientKey = getRequestClientKey(req, user?.id);
  const rate = await checkRateLimit(`text-translate:${clientKey}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Quá nhiều yêu cầu dịch, vui lòng đợi vài giây." },
      { status: 429 }
    );
  }

  const text = normalizeTranslateInput(rawText);
  if (!text) {
    return NextResponse.json({ error: "Nội dung dịch không hợp lệ" }, { status: 400 });
  }

  const result = await translateSelectionText(text);
  return NextResponse.json(result);
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawText = (searchParams.get("text") ?? "").trim();
  if (!rawText) {
    return NextResponse.json({ error: "Nội dung dịch không hợp lệ" }, { status: 400 });
  }
  return handleTranslate(req, rawText);
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }
  let rawText = "";
  try {
    const body = await req.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Nội dung dịch không hợp lệ" }, { status: 400 });
    }
    rawText = parsed.data.text;
  } catch {
    return NextResponse.json({ error: "Nội dung dịch không hợp lệ" }, { status: 400 });
  }

  return handleTranslate(req, rawText);
}
