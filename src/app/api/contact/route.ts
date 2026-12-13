import { after, NextResponse } from "next/server";
import sharp from "sharp";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { readJsonBody } from "@/lib/request-json";
import { createContactMessage } from "@/lib/db";
import { feedbackTopics, maxImageBytes } from "@/lib/onie-feedback";
import { verifyBotProtection } from "@/lib/bot-protection";
import { sendContactSupportAlertEmail } from "@/lib/email";
import { createRequestId, logError } from "@/lib/logger";
import {
  checkRateLimit,
  getRequestClientKey,
  getRequestIp,
} from "@/lib/rate-limit";

const common = {
  turnstileToken: z.string().optional(),
  honeypot: z.string().optional(),
};

const contactSchema = z.object({
  ...common,
  source: z.undefined().optional(),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(10).max(2000),
});

const feedbackSchema = z.object({
  ...common,
  source: z.literal("onie"),
  category: z.enum(["bug", "idea", "test", "experience", "praise"]),
  email: z.string().trim().email().max(200).or(z.literal("")).default(""),
  message: z.string().trim().min(1).max(2000),
  question: z.string().trim().max(120).optional(),
  image: z.string().max(1_400_000).optional(),
});

// Decode and re-encode the first frame only. Do not retain filenames or EXIF data.
async function screenshot(data: string) {
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
  if (!match) return null;
  const input = Buffer.from(match[2], "base64");
  if (input.length > maxImageBytes) return null;
  try {
    const image = sharp(input, { limitInputPixels: 24_000_000 });
    if ((await image.metadata()).format !== match[1]) return null;
    const output = await image.rotate().resize(1920, 1920, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 }).toBuffer();
    return output.length <= maxImageBytes ? output.toString("base64") : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  const rate = await checkRateLimit(
    `contact:${getRequestClientKey(req)}`,
    10,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Vui lòng thử lại sau ${rate.retryAfterSec} giây.` },
      { status: 429 }
    );
  }

  try {
    const jsonResult = await readJsonBody(req, 1_450_000);
    if (!jsonResult.ok) return jsonResult.response;
    const parsed = z.union([feedbackSchema, contactSchema]).safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Vui lòng điền đầy đủ thông tin hợp lệ." },
        { status: 400 }
      );
    }
    const botCheck = await verifyBotProtection({
      turnstileToken: parsed.data.turnstileToken,
      honeypot: parsed.data.honeypot,
      remoteIp: getRequestIp(req),
    });
    if (!botCheck.passed) {
      return NextResponse.json(
        { error: botCheck.reason || "Xác minh chống bot không thành công." },
        { status: 400 }
      );
    }
    const data = parsed.data;
    const onie = data.source === "onie";
    const image = onie && data.image ? await screenshot(data.image) : undefined;
    if (image === null) {
      return NextResponse.json({ error: "Ảnh không hợp lệ hoặc quá lớn.", code: "image" }, { status: 400 });
    }
    const item = await createContactMessage({
      name: onie ? (data.email ? "Người dùng Onie" : "Ẩn danh") : data.name,
      email: data.email,
      subject: onie ? feedbackTopics[data.category].vi : data.subject,
      message: onie && data.category === "test" && data.question
        ? `${data.question}\n\n${data.message}` : data.message,
      onie_category: onie ? data.category : undefined,
      onie_image: image,
    });
    after(async () => {
      await sendContactSupportAlertEmail({
        name: item.name, email: item.email, subject: item.subject, message: item.message,
        ticketId: item.id, fromOnie: onie,
      });
    });
    return NextResponse.json({ ok: true, id: item.id }, { status: 201 });
  } catch (err) {
    const requestId = createRequestId();
    logError("api.contact.submit_failed", err, { requestId });
    return NextResponse.json(
      { error: "Không thể gửi liên hệ.", requestId },
      { status: 500 }
    );
  }
}
