import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { getActiveGeminiModel, isGeminiConfigured } from "@/lib/ai";
import { getWritingTestBySlug } from "@/lib/writing-catalog";
import { withServerTtlCache } from "@/lib/server-ttl-cache";
import type { WritingTask } from "@/lib/writing.types";

export const maxDuration = 30;

const reqSchema = z.object({
  testSlug: z.string().trim().min(1).max(160),
});

const SUPPORTED_VISION_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const DESCRIPTION_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function inferMimeFromUrl(url: string): string | null {
  const clean = url.split("?")[0]?.toLowerCase() ?? "";
  if (clean.endsWith(".png")) return "image/png";
  if (clean.endsWith(".jpg") || clean.endsWith(".jpeg")) return "image/jpeg";
  if (clean.endsWith(".webp")) return "image/webp";
  return null;
}

function buildFallbackDescription(task: WritingTask): string {
  const parts: string[] = [];
  if (task.imageAlt?.trim()) {
    parts.push(task.imageAlt.trim());
  }
  const promptLead = task.promptParagraphs
    .map((p) => p.trim())
    .filter(
      (p) =>
        p.length > 0 &&
        !/^summarise the information/i.test(p) &&
        !/^write at least/i.test(p) &&
        !/^you should spend/i.test(p)
    )
    .join(" ");
  if (promptLead && !parts.some((item) => item.toLowerCase().includes(promptLead.toLowerCase()))) {
    parts.push(promptLead);
  }
  if (parts.length === 0) {
    return "Visual data provided for IELTS Academic Writing Task 1.";
  }
  return parts.join(" — ");
}

async function loadTaskImageForVision(
  imageUrl: string
): Promise<{ base64Data: string; mimeType: string } | null> {
  const trimmed = imageUrl.trim();
  if (!trimmed) return null;

  // 1. Local public asset (/images/...)
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    const mime = inferMimeFromUrl(trimmed);
    if (!mime || !SUPPORTED_VISION_MIMES.has(mime)) return null;
    const publicRoot = path.resolve(process.cwd(), "public");
    const resolved = path.resolve(publicRoot, trimmed.replace(/^\/+/, ""));
    if (!resolved.startsWith(publicRoot + path.sep)) return null;
    try {
      const buf = await fs.readFile(resolved);
      if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) return null;
      return { base64Data: buf.toString("base64"), mimeType: mime };
    } catch {
      return null;
    }
  }

  // 2. Remote HTTPS URL (comes strictly from trusted DB WritingTask record, not user input)
  if (!/^https:\/\//i.test(trimmed)) return null;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(trimmed, {
        method: "GET",
        headers: {
          Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        },
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) return null;
      const headerMime = res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
      const mime = SUPPORTED_VISION_MIMES.has(headerMime)
        ? headerMime
        : inferMimeFromUrl(trimmed);
      if (!mime || !SUPPORTED_VISION_MIMES.has(mime)) return null;
      const arrayBuf = await res.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_IMAGE_BYTES) return null;
      return {
        base64Data: Buffer.from(arrayBuf).toString("base64"),
        mimeType: mime,
      };
    } finally {
      clearTimeout(timeoutId);
    }
  } catch {
    return null;
  }
}

async function generateVisionDescription(task: WritingTask): Promise<string | null> {
  if (!isGeminiConfigured() || !task.imageUrl) return null;
  const media = await loadTaskImageForVision(task.imageUrl);
  if (!media) return null;

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    const promptContext = task.promptParagraphs.join("\n").slice(0, 800);
    const response = await ai.models.generateContent({
      model: getActiveGeminiModel(),
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: media.mimeType,
                data: media.base64Data,
              },
            },
            {
              text: [
                "Describe this IELTS Academic Writing Task 1 visual (chart, graph, table, map, or process diagram) accurately and concisely in ONE clear English paragraph.",
                "List the chart/table titles, categories, time periods, units, and key numeric values visible in the image so it can serve as a factual reference description.",
                "Do not add markdown headings, bullet points, or commentary — return plain prose only.",
                promptContext ? `Task prompt context:\n${promptContext}` : "",
              ]
                .filter(Boolean)
                .join("\n\n"),
            },
          ],
        },
      ],
      config: {
        temperature: 0.1,
        maxOutputTokens: 700,
        thinkingConfig: { thinkingBudget: 0 },
      },
    });

    const text = response.text?.replace(/\s+/g, " ").trim() ?? "";
    return text.length >= 25 ? text : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để sử dụng tính năng này." },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }
  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(clientKey, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Quá nhiều yêu cầu, vui lòng đợi vài giây." },
      { status: 429 }
    );
  }

  let testSlug = "";
  try {
    const body = await req.json();
    const parsed = reqSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Thiếu mã đề thi hợp lệ." }, { status: 400 });
    }
    testSlug = parsed.data.testSlug;
  } catch {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
  }

  const test = await getWritingTestBySlug(testSlug);
  if (!test) {
    return NextResponse.json({ description: null });
  }

  const task1 = test.tasks[0];
  if (!task1) {
    return NextResponse.json({ description: null });
  }

  if (task1.imageDescription?.trim()) {
    return NextResponse.json({
      description: task1.imageDescription.trim(),
      source: "saved",
    });
  }

  if (!task1.imageUrl) {
    return NextResponse.json({ description: null });
  }

  const description = await withServerTtlCache(
    `writing:image_desc:v2:${test.slug}`,
    async () => {
      const aiDesc = await generateVisionDescription(task1);
      return aiDesc || buildFallbackDescription(task1);
    },
    DESCRIPTION_CACHE_TTL_MS
  );

  return NextResponse.json({
    description,
    source: "generated",
  });
}
