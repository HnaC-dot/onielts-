import "server-only";
import crypto from "node:crypto";
import { after } from "next/server";

export type LogLevel = "info" | "warn" | "error";

const REDACTED_KEYS = new Set([
  "password",
  "token",
  "access_token",
  "refresh_token",
  "authorization",
  "cookie",
  "secret",
  "api_key",
  "apikey",
  "service_role_key",
  "checksum",
  "signature",
  // MASTER-066: PII and learner content fields must never be logged
  "email",
  "buyer_email",
  "user_email",
  "ip",
  "client_ip",
  "phone",
  "full_name",
  "essay",
  "task1_essay",
  "task2_essay",
  "transcript",
  "answers",
]);

export function scrubSensitiveString(raw: string): string {
  const scrubbed = raw
    .replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_JWT]")
    .replace(/\bpostgres(?:ql)?:\/\/[^\s@]+@/gi, "postgresql://[REDACTED]@")
    .replace(/\b(?:sk_live|sk_test|sbp|re|sb_secret)_[A-Za-z0-9_-]{8,}\b/g, "[REDACTED_KEY]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]");
  return scrubbed.length > 500 ? `${scrubbed.slice(0, 500)}…` : scrubbed;
}

function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    REDACTED_KEYS.has(lower) ||
    lower.includes("secret") ||
    lower.includes("token") ||
    lower.includes("password") ||
    lower.includes("api_key") ||
    lower.includes("apikey") ||
    lower.endsWith("_email") ||
    lower.endsWith("_phone")
  );
}

function truncateStack(stack?: string, maxLines = 6, maxChars = 1200): string | undefined {
  if (!stack) return undefined;
  const trimmed = stack.split("\n").slice(0, maxLines).join("\n");
  const scrubbed = trimmed
    .replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_JWT]")
    .replace(/\bpostgres(?:ql)?:\/\/[^\s@]+@/gi, "postgresql://[REDACTED]@")
    .replace(/\b(?:sk_live|sk_test|sbp|re|sb_secret)_[A-Za-z0-9_-]{8,}\b/g, "[REDACTED_KEY]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]");
  return scrubbed.length > maxChars ? `${scrubbed.slice(0, maxChars)}…` : scrubbed;
}

function sanitizeValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return scrubSensitiveString(value);
  }
  if (typeof value !== "object") return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: scrubSensitiveString(value.message),
      ...(value.stack ? { stack: truncateStack(value.stack) } : {}),
    };
  }
  if (depth >= 5) return "[MAX_DEPTH]";
  if (seen.has(value)) return "[CIRCULAR]";
  seen.add(value);
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => sanitizeValue(item, depth + 1, seen));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (isSensitiveKey(k)) {
      out[k] = "[REDACTED]";
    } else {
      out[k] = sanitizeValue(v, depth + 1, seen);
    }
  }
  return out;
}

export function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  return sanitizeValue(meta, 0, new WeakSet<object>()) as Record<string, unknown>;
}

export function createRequestId(): string {
  return crypto.randomUUID();
}

function emit(level: LogLevel, event: string, meta?: Record<string, unknown>) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    service: "on-ielts",
    env: process.env.VERCEL_ENV || process.env.NODE_ENV || "development",
    event,
    ...(sanitizeMeta(meta) ?? {}),
  };
  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
}

export function logInfo(event: string, meta?: Record<string, unknown>) {
  emit("info", event, meta);
}

export function logWarn(event: string, meta?: Record<string, unknown>) {
  emit("warn", event, meta);
}

function buildErrorInfo(err?: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    return {
      errorName: err.name,
      errorMessage: err.message,
      ...(err.stack ? { errorStack: truncateStack(err.stack) } : {}),
    };
  }
  if (err !== undefined) {
    return { errorMessage: String(err) };
  }
  return {};
}

function scheduleSentryCapture(err: Error, context: Record<string, unknown>) {
  try {
    if (typeof after === "function") {
      after(async () => {
        await captureSentryException(err, context);
      });
      return;
    }
  } catch {
    // Outside Next.js request scope (e.g., startup instrumentation or tests); fall back below.
  }
  void captureSentryException(err, context);
}

function toSentryError(event: string, err?: unknown): Error {
  if (err instanceof Error) return err;
  const detail =
    err === undefined || err === null
      ? event
      : typeof err === "string"
      ? `${event}: ${err}`
      : `${event}: ${String(err)}`;
  const synthetic = new Error(detail.slice(0, 500));
  synthetic.name = "OperationalError";
  return synthetic;
}

export function logError(event: string, err?: unknown, meta?: Record<string, unknown>) {
  emit("error", event, { ...buildErrorInfo(err), ...(meta ?? {}) });
  // MASTER-046: Synthesize Error when called without an Error instance so Sentry receives event-only alerts
  scheduleSentryCapture(toSentryError(event, err), { event, ...(meta ?? {}) });
}

export async function logErrorAsync(
  event: string,
  err?: unknown,
  meta?: Record<string, unknown>
): Promise<void> {
  emit("error", event, { ...buildErrorInfo(err), ...(meta ?? {}) });
  await captureSentryException(toSentryError(event, err), { event, ...(meta ?? {}) });
}

/**
 * Lightweight zero-SDK Sentry HTTP envelope reporter for server/edge errors.
 * Activates automatically when `SENTRY_DSN` is configured in Production.
 */
export async function captureSentryException(
  err: Error,
  context?: Record<string, unknown>
): Promise<boolean> {
  const dsn = (process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN || "").trim();
  if (!dsn || process.env.NODE_ENV === "test" || process.env.VITEST) {
    return false;
  }

  try {
    const parsed = new URL(dsn);
    const publicKey = parsed.username;
    const projectId = parsed.pathname.replace(/^\/+/, "");
    if (!publicKey || !projectId) return false;

    const endpoint = `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`;
    const eventId = crypto.randomBytes(16).toString("hex");
    const sentAt = new Date().toISOString();

    const header = JSON.stringify({ event_id: eventId, sent_at: sentAt, dsn });
    const itemHeader = JSON.stringify({ type: "event" });
    const body = JSON.stringify({
      event_id: eventId,
      timestamp: Math.floor(Date.now() / 1000),
      level: "error",
      platform: "node",
      environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "production",
      exception: {
        values: [
          {
            type: err.name || "Error",
            value: scrubSensitiveString(err.message || "Unhandled error"),
          },
        ],
      },
      extra: {
        ...(sanitizeMeta(context) ?? {}),
        ...(err.stack ? { stack: truncateStack(err.stack, 12, 2000) } : {}),
      },
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-sentry-envelope",
          "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=onielts-logger/1.0`,
        },
        body: `${header}\n${itemHeader}\n${body}`,
        signal: controller.signal,
      });
      return res.ok;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}
