// Run after a clean build without .env files. Both HTTP servers bind to loopback.
// Synthetic read-only catalog, no production cookies, live DB, payments or Onie requests.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";

for (const file of [".env", ".env.local", ".env.production", ".env.production.local"]) {
  assert(!existsSync(file), "Use a clean checkout without " + file);
}
assert(existsSync(".next/BUILD_ID"), "Run npm run build first");
const host = "127.0.0.1";
const routes = ["/tests/reading", "/tests/listening", "/writing", "/speaking", "/pricing", "/demo/writing"];
const fixtures = ["reading", "listening", "writing", "speaking"].flatMap(skill =>
  Array.from({ length: 200 }, (_, i) => {
    const slug = skill + "-fixture-" + (i + 1);
    const title = "IELTS " + skill + " practice test " + (i + 1);
    return { id: slug, slug, title_en: title, title_vi: title, skill, source: "Practice", is_published: true,
      module: "academic", duration_minutes: 60, question_count: 40, created_at: "2026-01-01T00:00:00Z" };
  }));
const plans = [1, 3, 6, 12].map(months => ({
  id: "p" + months, slug: "premium-" + months + "m", is_active: true, duration_months: months,
  name_vi: months + " tháng", name_en: months + " months", price_vnd: 100000 * months,
  features_vi: [], features_en: [],
}));
let reads = 0;
let writes = 0;
const db = createServer((req, res) => {
  if (!["GET", "HEAD"].includes(req.method)) {
    writes++;
    res.writeHead(405).end();
    return;
  }
  reads++;
  const url = new URL(req.url, "http://127.0.0.1");
  const table = url.pathname.split("/").at(-1);
  const rows = table === "ielts_tests" ? fixtures
    : table === "ielts_catalog_cards" ? fixtures.filter(t => "eq." + t.skill === url.searchParams.get("skill"))
    : table === "pricing_plans" ? plans : [];
  const offset = Number(url.searchParams.get("offset"));
  const size = Number(url.searchParams.get("limit") ?? rows.length);
  res.writeHead(200, { "content-type": "application/json", "content-range": "0-0/" + (rows.length || 1) });
  res.end(JSON.stringify(rows.slice(offset, offset + size)));
});
async function listen(server) {
  server.listen(0, host);
  await once(server, "listening");
  return server.address().port;
}
const portProbe = createServer();
const port = await listen(portProbe);
portProbe.close();
const origin = "http://" + host + ":" + port;
const fixtureUrl = "http://" + host + ":" + await listen(db);
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", host, "-p", String(port)], {
  env: {
    PATH: process.env.PATH, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
    NEXT_PUBLIC_SITE_URL: "https://example.test", NEXT_PUBLIC_SUPABASE_URL: fixtureUrl,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture", SUPABASE_SERVICE_ROLE_KEY: "fixture",
    UPSTASH_REDIS_REST_URL: fixtureUrl, UPSTASH_REDIS_REST_TOKEN: "fixture",
    DEEPSEEK_API_KEY: "fixture", PAYOS_CLIENT_ID: "fixture", PAYOS_API_KEY: "fixture",
    PAYOS_CHECKSUM_KEY: "fixture", CRON_SECRET: "fixture-not-a-real-key",
  },
  stdio: ["ignore", "ignore", "inherit"],
});
function shutdown() { app.kill(); db.close(); db.closeAllConnections(); }
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

async function measure(path) {
  const started = performance.now();
  const response = await fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(12000) });
  const html = await response.text();
  assert.equal(response.status, 200, path + " HTTP " + response.status);
  assert(html.includes("<h1") && !html.includes('id="__next_error__"'), path + " missing page content");
  if (path === "/pricing") assert(html.includes("premium-3m"), "Missing plans");
  else if (path === "/demo/writing") assert(html.includes("Task 2"), "Missing demo");
  else {
    assert(html.includes("-fixture-"), path + " missing synthetic tests");
    assert(html.includes('rel="canonical" href="https://example.test' + path + '"'), path + " canonical mismatch");
  }
  return performance.now() - started;
}

try {
  for (let i = 0; i < 50; i++) {
    assert.equal(app.exitCode, null, "Next exited");
    try { await fetch(origin + "/favicon.ico", { method: "HEAD", redirect: "manual" }); break; }
    catch { await sleep(100); }
  }
  for (const path of routes) await measure(path);
  for (const path of routes.slice(0, 4)) await measure(path + "?page=2");
  for (const concurrency of [1, 4, 8]) {
    const values = [];
    const failures = [];
    const count = 48;
    let cursor = 0;
    const before = reads;
    const started = performance.now();
    await Promise.all(Array.from({ length: concurrency }, async () => {
      while (cursor < count) {
        const route = routes[cursor++ % routes.length];
        try { values.push(await measure(route)); }
        catch (err) { failures.push(route + " " + err.message); }
      }
    }));
    values.sort((a, b) => a - b);
    const percentile = p => Math.round(values[Math.ceil(values.length * p) - 1]);
    console.log({ concurrency, requests: count, failures: failures.length, p50ms: percentile(.5), p95ms: percentile(.95),
      requestsPerSec: +(1000 * values.length / (performance.now() - started)).toFixed(1), fixtureReads: reads - before });
    assert.equal(failures.length, 0, failures[0]);
  }
  assert.equal(writes, 0, "Unexpected write attempt against local fixtures");
} finally {
  shutdown();
}
