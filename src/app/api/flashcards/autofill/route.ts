import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { lookupFreeDictionary, normalizeLookupWord } from "@/lib/dictionary-autofill";

export const maxDuration = 15;

const bodySchema = z
  .object({
    word: z.string().trim().min(1).max(120).optional(),
    term: z.string().trim().min(1).max(120).optional(),
  })
  .refine((value) => Boolean(value.word || value.term), {
    message: "Missing word",
  });

async function handleLookup(req: Request, rawInput: string) {
  const user = await getCurrentUser();
  const clientKey = getRequestClientKey(req, user?.id);
  const rate = await checkRateLimit(`fc-autofill:${clientKey}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Quá nhiều yêu cầu tra cứu, vui lòng đợi vài giây." },
      { status: 429 }
    );
  }

  const word = normalizeLookupWord(rawInput);
  if (!word || word.length > 120) {
    return NextResponse.json({ error: "Từ vựng không hợp lệ" }, { status: 400 });
  }

  const result = await lookupFreeDictionary(word);
  return NextResponse.json(result);
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawWord = (searchParams.get("word") ?? searchParams.get("term") ?? "").trim();
  if (!rawWord) {
    return NextResponse.json({ error: "Từ vựng không hợp lệ" }, { status: 400 });
  }
  return handleLookup(req, rawWord);
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }
  let rawWord = "";
  try {
    const body = await req.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Từ vựng không hợp lệ" }, { status: 400 });
    }
    rawWord = parsed.data.word ?? parsed.data.term ?? "";
  } catch {
    return NextResponse.json({ error: "Từ vựng không hợp lệ" }, { status: 400 });
  }

  return handleLookup(req, rawWord);
}
