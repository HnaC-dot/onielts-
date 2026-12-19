import "server-only";

export interface EnvValidationReport {
  ok: boolean;
  isProduction: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validates required environment variables and detects unsafe Dev flags on Production boot.
 * Pass `env` explicitly in unit tests to verify every rule deterministically.
 */
export function validateProductionEnv(
  env: Record<string, string | undefined> = process.env
): EnvValidationReport {
  const isProduction = env.NODE_ENV === "production";
  const errors: string[] = [];
  const warnings: string[] = [];

  const get = (key: string) => (env[key] ?? "").trim();

  const siteUrl = get("NEXT_PUBLIC_SITE_URL") || get("NEXT_PUBLIC_APP_URL");
  if (isProduction) {
    if (!siteUrl) {
      errors.push("Missing NEXT_PUBLIC_SITE_URL (must be canonical https:// domain).");
    } else if (/localhost|127\.0\.0\.1/i.test(siteUrl) || !siteUrl.startsWith("https://")) {
      errors.push(`Invalid production NEXT_PUBLIC_SITE_URL: "${siteUrl}" (must be https:// and non-localhost).`);
    }

    const requiredKeys = [
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
      "DEEPSEEK_API_KEY",
      "PAYOS_CLIENT_ID",
      "PAYOS_API_KEY",
      "PAYOS_CHECKSUM_KEY",
    ];
    for (const k of requiredKeys) {
      if (!get(k)) errors.push(`Missing required production env: ${k}`);
    }

    const hasRedis = Boolean(
      (get("UPSTASH_REDIS_REST_URL") && get("UPSTASH_REDIS_REST_TOKEN")) ||
        (get("KV_REST_API_URL") && get("KV_REST_API_TOKEN"))
    );
    if (!hasRedis) {
      errors.push(
        "Missing Upstash Redis (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN) required for distributed rate limiting in production."
      );
    }

    const cronSecret = get("CRON_SECRET");
    if (!cronSecret || cronSecret.length < 16) {
      errors.push("Missing or weak CRON_SECRET (minimum 16 characters) for Vercel Cron jobs.");
    }

    if (get("ALLOW_AI_MOCK") === "true") {
      warnings.push("ALLOW_AI_MOCK=true is set in production (ignored by runtime, remove it).");
    }
    if (get("PAYOS_SANDBOX") === "true") {
      warnings.push("PAYOS_SANDBOX=true is set in production (ignored by runtime, remove it).");
    }
    if (get("ENABLE_AUTO_SEED") === "1" || get("ENABLE_AUTO_SEED") === "true") {
      warnings.push("ENABLE_AUTO_SEED is enabled in production — disable after initial seeding.");
    }
    if (get("AUTO_SEED_ON_BOOT") === "true") {
      warnings.push("AUTO_SEED_ON_BOOT=true is set in production (legacy unused flag, remove it).");
    }
    if (!get("RESEND_API_KEY")) {
      warnings.push("RESEND_API_KEY is unset — transactional emails (receipts, contact alerts, reminders) are disabled.");
    }
    if (!get("SENTRY_DSN") && !get("NEXT_PUBLIC_SENTRY_DSN")) {
      warnings.push("SENTRY_DSN is unset — errors will only be logged to stdout JSON.");
    }
    if (!get("AI_DAILY_BUDGET_USD")) {
      warnings.push("AI_DAILY_BUDGET_USD is unset — daily AI spend circuit breaker is disabled.");
    }
    if (!get("NEWSLETTER_UNSUBSCRIBE_SECRET")) {
      warnings.push("NEWSLETTER_UNSUBSCRIBE_SECRET is unset — unsubscribe links fall back to shared secret (MASTER-065/090).");
    }
    if (!get("MEDIA_SIGNING_SECRET")) {
      warnings.push("MEDIA_SIGNING_SECRET is unset — CMS media upload tickets fall back to SUPABASE_SERVICE_ROLE_KEY (MASTER-065).");
    }
  }

  // Azure Speech symmetry check applies in all environments (MASTER-090)
  const hasAzureKey = Boolean(get("AZURE_SPEECH_KEY"));
  const hasAzureRegion = Boolean(get("AZURE_SPEECH_REGION"));
  if (hasAzureKey !== hasAzureRegion) {
    errors.push(
      "Azure Speech misconfiguration: both AZURE_SPEECH_KEY and AZURE_SPEECH_REGION must be set together."
    );
  }

  // Turnstile symmetry check applies in all environments
  const hasTurnstileSite = Boolean(get("NEXT_PUBLIC_TURNSTILE_SITE_KEY"));
  const hasTurnstileSecret = Boolean(get("TURNSTILE_SECRET_KEY"));
  if (hasTurnstileSite !== hasTurnstileSecret) {
    errors.push(
      "Cloudflare Turnstile misconfiguration: both NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must be set together."
    );
  }

  return {
    ok: errors.length === 0,
    isProduction,
    errors,
    warnings,
  };
}
