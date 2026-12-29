/**
 * Strict safety guard ensuring destructive RLS integration tests NEVER connect
 * to a remote, staging, or production database (POST-026).
 */
const ALLOWED_LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function assertSafeRlsTestDatabaseUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("Refusing to run RLS integration tests: empty database URL.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Refusing to run RLS integration tests: invalid database URL syntax.");
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error(
      `Refusing to run RLS integration tests: unsupported protocol "${parsed.protocol}".`
    );
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_LOOPBACK_HOSTS.has(host)) {
    throw new Error(
      `Refusing to run RLS integration tests against non-local host "${host}". ` +
        `Only loopback Postgres (localhost / 127.0.0.1 / ::1) is permitted.`
    );
  }

  return parsed;
}
