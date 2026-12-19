#!/usr/bin/env node
/**
 * Zero-dependency HTTP Smoke E2E runner for OnIELTS deployments.
 *
 * Usage:
 *   npm run test:smoke
 *   SMOKE_BASE_URL=https://onielts.vn npm run test:smoke
 *   SMOKE_BASE_URL=http://localhost:3000 SMOKE_ALLOW_LOCAL=1 npm run test:smoke
 */

const baseUrl = (process.env.SMOKE_BASE_URL || "https://onielts.vn").replace(/\/+$/, "");
const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS || 15_000);
const allowLocalFallback = process.env.SMOKE_ALLOW_LOCAL === "1";

const ROUTES = [
  "/",
  "/tests/reading",
  "/tests/listening",
  "/writing",
  "/writing/exercises",
  "/speaking",
  "/mock-test",
  "/mistakes",
  "/band-calculator",
  "/blog",
  "/pricing",
  "/tools/text-to-speech",
  "/conversations",
  "/auth",
  "/daily-exam",
  "/progress",
  "/flashcards",
];

const CRASH_MARKERS = [
  "Application error: a client-side exception",
  "NEXT_HTTP_ERROR_FALLBACK",
  "Internal Server Error",
];

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": "OnIELTS-Smoke-E2E/1.0",
        accept: "text/html,application/json;q=0.9,*/*;q=0.8",
      },
    });
    const text = await res.text();
    return { res, text, ms: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

async function checkHealth() {
  const url = `${baseUrl}/api/health`;
  try {
    const { res, text, ms } = await fetchWithTimeout(url);
    const data = JSON.parse(text);
    const dbOk =
      data?.checks?.database === "ok" ||
      (allowLocalFallback && data?.checks?.database === "local_fallback");
    const cronStatus = data?.checks?.cron?.status;
    const cronOk =
      cronStatus === "ok" ||
      (allowLocalFallback && cronStatus === "local_fallback");
    const passed = res.status === 200 && data?.ok === true && dbOk && cronOk;
    return {
      name: "GET /api/health",
      passed,
      status: res.status,
      ms,
      detail: passed
        ? `db=${data.checks.database} cron=${cronStatus} sentry=${Boolean(data.checks.sentryConfigured)} upstash=${Boolean(data.checks.upstashRateLimit)}`
        : `unexpected health payload: status=${res.status} ok=${data?.ok} db=${data?.checks?.database} cron=${cronStatus}`,
    };
  } catch (err) {
    return {
      name: "GET /api/health",
      passed: false,
      status: 0,
      ms: 0,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

async function checkRoute(route) {
  const url = `${baseUrl}${route}`;
  try {
    const { res, text, ms } = await fetchWithTimeout(url);
    const issues = [];

    if (res.status !== 200) {
      issues.push(`HTTP ${res.status}`);
    }

    for (const marker of CRASH_MARKERS) {
      if (text.includes(marker)) {
        issues.push(`found crash marker "${marker}"`);
      }
    }

    if (route === "/") {
      const nosniff = res.headers.get("x-content-type-options");
      if (nosniff?.toLowerCase() !== "nosniff") {
        issues.push(`missing x-content-type-options: nosniff (got ${nosniff ?? "none"})`);
      }
      const permissionsPolicy = res.headers.get("permissions-policy") || "";
      if (permissionsPolicy.includes("interest-cohort")) {
        issues.push("deprecated interest-cohort directive still present in Permissions-Policy");
      }
    }

    return {
      name: `GET ${route}`,
      passed: issues.length === 0,
      status: res.status,
      ms,
      detail: issues.length === 0 ? `${text.length} bytes` : issues.join("; "),
    };
  } catch (err) {
    return {
      name: `GET ${route}`,
      passed: false,
      status: 0,
      ms: 0,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

async function main() {
  console.log(`\nRunning OnIELTS Smoke E2E against ${baseUrl} (timeout=${timeoutMs}ms)\n`);

  const healthResult = await checkHealth();
  const routeResults = [];
  for (const route of ROUTES) {
    routeResults.push(await checkRoute(route));
  }

  const results = [healthResult, ...routeResults];
  const failures = results.filter((r) => !r.passed);

  for (const r of results) {
    const icon = r.passed ? "PASS" : "FAIL";
    console.log(
      `[${icon}] ${r.name.padEnd(26)} status=${String(r.status).padEnd(4)} ${String(r.ms).padStart(4)}ms  ${r.detail}`
    );
  }

  console.log(`\nSummary: ${results.length - failures.length}/${results.length} checks passed.`);
  if (failures.length > 0) {
    console.error(`\n${failures.length} smoke check(s) failed!`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Smoke runner crashed:", err);
  process.exit(1);
});
