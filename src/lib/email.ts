import "server-only";
import crypto from "node:crypto";
import { getAppBaseUrl } from "./seo";
import { formatVnDate, formatVnd } from "./utils";
import { logError, logInfo, logWarn } from "./logger";

const RESEND_API_URL = "https://api.resend.com/emails";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getUnsubscribeVerificationSecrets(): string[] {
  const candidates = [
    process.env.NEWSLETTER_UNSUBSCRIBE_SECRET?.trim(),
    process.env.CRON_SECRET?.trim(),
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  ].filter((v): v is string => Boolean(v));
  const unique = Array.from(new Set(candidates));
  if (unique.length > 0) return unique;
  if (process.env.NODE_ENV === "production") {
    throw new Error("Missing signing secret for newsletter unsubscribe links.");
  }
  return ["dev-only-unsubscribe-secret"];
}

function signUnsubscribeWithSecret(email: string, secret: string): string {
  const normalized = email.trim().toLowerCase();
  return crypto
    .createHmac("sha256", secret)
    .update(`unsubscribe:${normalized}`)
    .digest("hex");
}

export function signUnsubscribeToken(email: string): string {
  return signUnsubscribeWithSecret(email, getUnsubscribeVerificationSecrets()[0]);
}

export function verifyUnsubscribeToken(email: string, sig: string): boolean {
  const normalized = email.trim().toLowerCase();
  const cleanedSig = sig.trim().toLowerCase();
  if (!normalized || !/^[a-f0-9]{64}$/.test(cleanedSig)) return false;
  try {
    const provided = Buffer.from(cleanedSig, "hex");
    return getUnsubscribeVerificationSecrets().some((secret) => {
      const expected = Buffer.from(signUnsubscribeWithSecret(normalized, secret), "hex");
      return expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
    });
  } catch {
    return false;
  }
}

export function buildUnsubscribeUrl(email: string): string {
  const normalized = email.trim().toLowerCase();
  const sig = signUnsubscribeToken(normalized);
  const baseUrl = getAppBaseUrl();
  return `${baseUrl}/api/newsletter/unsubscribe?email=${encodeURIComponent(normalized)}&sig=${sig}`;
}

export function isEmailServiceConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  headers?: Record<string, string>;
  tag?: string;
  idempotencyKey?: string;
}

export async function sendTransactionalEmail(
  input: SendEmailInput
): Promise<{ ok: boolean; skipped?: boolean; id?: string; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    logWarn("email.skipped_unconfigured", {
      tag: input.tag ?? "general",
      subject: input.subject,
    });
    return { ok: false, skipped: true, error: "RESEND_API_KEY is not configured." };
  }

  const from =
    process.env.EMAIL_FROM?.trim() || "Ôn IELTS <noreply@onielts.vn>";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        reply_to: input.replyTo,
        headers: input.headers,
      }),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => null)) as {
      id?: string;
      message?: string;
    } | null;

    if (!res.ok) {
      logWarn("email.send_failed", {
        tag: input.tag ?? "general",
        status: res.status,
        reason: data?.message ?? "unknown",
      });
      return { ok: false, error: data?.message ?? `HTTP ${res.status}` };
    }

    logInfo("email.sent", {
      tag: input.tag ?? "general",
      messageId: data?.id ?? null,
    });
    return { ok: true, id: data?.id };
  } catch (err) {
    logError("email.network_error", err, { tag: input.tag ?? "general" });
    return { ok: false, error: "Network error sending email" };
  } finally {
    clearTimeout(timer);
  }
}

function wrapEmailLayout(title: string, bodyHtml: string, footerHtml?: string): string {
  return `<!doctype html>
<html lang="vi">
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;">
      <div style="font-size:18px;font-weight:700;color:#059669;margin-bottom:16px;">Ôn IELTS</div>
      <h1 style="font-size:20px;margin:0 0 12px;color:#0f172a;">${escapeHtml(title)}</h1>
      <div style="font-size:14px;line-height:1.65;color:#334155;">${bodyHtml}</div>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 14px;" />
      <div style="font-size:12px;color:#64748b;">
        ${footerHtml ?? "Email tự động từ hệ thống Ôn IELTS. Vui lòng không chia sẻ thông tin cá nhân."}
      </div>
    </div>
  </body>
</html>`;
}

export async function sendPaymentReceiptEmail(params: {
  to: string;
  fullName?: string;
  orderCode: number;
  amountVnd: number;
  premiumExpiresAt?: string;
}) {
  const baseUrl = getAppBaseUrl();
  const expiryLabel = params.premiumExpiresAt
    ? formatVnDate(params.premiumExpiresAt)
    : "Đang hoạt động";
  const body = `
    <p>Xin chào <strong>${escapeHtml(params.fullName || "bạn")}</strong>,</p>
    <p>Cảm ơn bạn đã nâng cấp gói <strong>Ôn IELTS Premium</strong>. Thanh toán của bạn đã được xác nhận thành công:</p>
    <ul style="padding-left:18px;margin:12px 0;">
      <li><strong>Mã đơn hàng:</strong> #${escapeHtml(String(params.orderCode))}</li>
      <li><strong>Số tiền:</strong> ${escapeHtml(formatVnd(params.amountVnd))}</li>
      <li><strong>Hiệu lực Premium đến:</strong> ${escapeHtml(expiryLabel)} (giờ Việt Nam)</li>
    </ul>
    <p style="margin-top:16px;">
      <a href="${escapeHtml(baseUrl)}/profile" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:10px;">
        Mở hồ sơ & bắt đầu luyện thi
      </a>
    </p>`;

  return sendTransactionalEmail({
    to: params.to,
    subject: `[Ôn IELTS] Xác nhận kích hoạt Premium — Đơn #${params.orderCode}`,
    html: wrapEmailLayout("Kích hoạt Ôn IELTS Premium thành công", body),
    tag: "payment_receipt",
  });
}

export async function sendContactSupportAlertEmail(params: {
  fromOnie?: boolean;
  name: string;
  email: string;
  subject: string;
  message: string;
  ticketId: string;
}) {
  const supportEmail = process.env.SUPPORT_ALERT_EMAIL?.trim();
  if (!supportEmail) {
    return { ok: false, skipped: true, error: "SUPPORT_ALERT_EMAIL not configured." };
  }

  const body = `
    <p>Hệ thống vừa nhận được liên hệ mới từ <strong>${params.fromOnie ? "Nhắn Onie" : "/contact"}</strong>.</p>
    <ul style="padding-left:18px;">
      <li><strong>Mã yêu cầu:</strong> ${escapeHtml(params.ticketId)}</li>
      <li><strong>Người gửi:</strong> ${escapeHtml(params.name)}${params.email ? ` (${escapeHtml(params.email)})` : ""}</li>
      <li><strong>Tiêu đề:</strong> ${escapeHtml(params.subject)}</li>
    </ul>
    <div style="margin-top:12px;padding:12px;border-radius:10px;background:#f1f5f9;white-space:pre-wrap;">${escapeHtml(params.message)}</div>`;

  return sendTransactionalEmail({
    to: supportEmail,
    replyTo: params.email || undefined,
    subject: `[${params.fromOnie ? "Onie" : "Liên hệ mới"}] ${params.subject}`,
    html: wrapEmailLayout("Tin nhắn liên hệ mới từ học viên", body),
    tag: "contact_alert",
  });
}

export async function sendNewsletterWelcomeEmail(email: string) {
  const baseUrl = getAppBaseUrl();
  const unsubUrl = buildUnsubscribeUrl(email);
  const body = `
    <p>Cảm ơn bạn đã đăng ký nhận bản tin tự học từ <strong>Ôn IELTS</strong>!</p>
    <p>Hàng tuần chúng tôi sẽ gửi các bài phân tích chiến thuật Reading/Listening, bài mẫu Writing Band 8+ và mẹo phòng thi thực chiến.</p>
    <p style="margin-top:16px;">
      <a href="${escapeHtml(baseUrl)}/blog" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:10px;">
        Đọc bài viết mới nhất
      </a>
    </p>`;

  return sendTransactionalEmail({
    to: email,
    subject: "Chào mừng bạn đến với Bản tin Tự học Ôn IELTS",
    html: wrapEmailLayout(
      "Đăng ký bản tin Ôn IELTS thành công",
      body,
      `Nếu bạn không muốn nhận email nữa, <a href="${escapeHtml(unsubUrl)}" style="color:#059669;">nhấn vào đây để hủy đăng ký</a>.`
    ),
    headers: {
      "List-Unsubscribe": `<${unsubUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    tag: "newsletter_welcome",
  });
}

export async function sendPremiumExpiryReminderEmail(params: {
  to: string;
  fullName?: string;
  daysLeft: number;
  expiresAtIso: string;
  idempotencyKey?: string;
}) {
  const baseUrl = getAppBaseUrl();
  const expiryLabel = formatVnDate(params.expiresAtIso);
  const body = `
    <p>Xin chào <strong>${escapeHtml(params.fullName || "bạn")}</strong>,</p>
    <p>Gói <strong>Ôn IELTS Premium</strong> của bạn sẽ hết hạn sau <strong>${params.daysLeft} ngày</strong> (vào ngày <strong>${escapeHtml(expiryLabel)}</strong>).</p>
    <p>Gia hạn sớm giúp bạn tiếp tục chấm Writing/Speaking với Onie không gián đoạn và bảo toàn chuỗi học tập của mình.</p>
    <p style="margin-top:16px;">
      <a href="${escapeHtml(baseUrl)}/pricing" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:10px;">
        Gia hạn gói Premium
      </a>
    </p>`;

  return sendTransactionalEmail({
    to: params.to,
    subject: `[Ôn IELTS] Gói Premium của bạn còn ${params.daysLeft} ngày hiệu lực`,
    html: wrapEmailLayout("Nhắc nhở gia hạn Ôn IELTS Premium", body),
    tag: "premium_expiry_reminder",
    idempotencyKey: params.idempotencyKey,
  });
}
