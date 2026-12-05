import "server-only";
import crypto from "node:crypto";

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
]);

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    const lower = k.toLowerCase();
    if (REDACTED_KEYS.has(lower) || lower.includes("secret") || lower.includes("token")) {
      out[k] = "[REDACTED]";
      continue;
    }
    if (v instanceof Error) {
      out[k] = { name: v.name, message: v.message };
    } else if (typeof v === "string" && v.length > 500) {
      out[k] = `${v.slice(0, 500)}…`;
    } else {
      out[k] = v;
    }
  }
  return out;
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

export function logError(event: string, err?: unknown, meta?: Record<string, unknown>) {
  const errInfo =
    err instanceof Error
      ? { errorName: err.name, errorMessage: err.message }
      : err !== undefined
      ? { errorMessage: String(err) }
      : {};
  emit("error", event, { ...errInfo, ...(meta ?? {}) });

  if (err instanceof Error) {
    void captureSentryException(err, { event, ...(meta ?? {}) });
  }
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
            value: err.message || "Unhandled error",
          },
        ],
      },
      extra: sanitizeMeta(context),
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
