#!/usr/bin/env node
/**
 * Idempotent Supabase SQL migration runner for Ôn IELTS.
 *
 * Usage:
 *   npm run db:migrate -- --dry-run          # list pending migrations without applying
 *   npm run db:migrate -- --baseline         # record already-applied migrations without re-running SQL
 *   npm run db:migrate -- --file 0028        # apply a specific migration prefix
 *   npm run db:migrate                       # apply all pending migrations tracked in schema_migrations_applied
 *
 * Requires `SUPABASE_DB_URL` in environment or `.env.local`.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const repoDir = process.cwd();
const migrationsDir = path.join(repoDir, "supabase/migrations");

function resolveDbUrl() {
  if (process.env.SUPABASE_DB_URL?.trim()) {
    return process.env.SUPABASE_DB_URL.trim();
  }
  const envLocalPath = path.join(repoDir, ".env.local");
  if (fs.existsSync(envLocalPath)) {
    const content = fs.readFileSync(envLocalPath, "utf-8");
    for (const line of content.split(/\r?\n/)) {
      const m = line.match(/^SUPABASE_DB_URL=(.+)$/);
      if (m) return m[1].trim().replace(/^["']|["']$/g, "");
    }
  }
  return "";
}

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const baseline = args.includes("--baseline");
const fileFlagIdx = args.indexOf("--file");
const fileFilter = fileFlagIdx >= 0 ? (args[fileFlagIdx + 1] ?? "").trim() : "";

const allFiles = fs
  .readdirSync(migrationsDir)
  .filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f))
  .sort();

const targetFiles = fileFilter
  ? allFiles.filter((f) => f.startsWith(fileFilter) || f.includes(fileFilter))
  : allFiles;

if (targetFiles.length === 0) {
  console.error(`No migration files matched filter "${fileFilter}".`);
  process.exit(1);
}

const dbUrl = resolveDbUrl();
if (!dbUrl) {
  console.error("Missing SUPABASE_DB_URL in environment or .env.local.");
  process.exit(1);
}

const require = createRequire(path.join(repoDir, "package.json"));
const { Client } = require("pg");

// MASTER-047: Enforce TLS certificate verification on remote Postgres connections by default.
// Only disable TLS for loopback local Postgres (localhost / 127.0.0.1) or explicit --insecure-ssl.
const isLoopbackDb = /^postgres(?:ql)?:\/\/[^/]*@(?:localhost|127\.0\.0\.1|\[::1\])(?::|\/)/i.test(dbUrl);
const allowInsecureSsl = args.includes("--insecure-ssl") || process.env.PG_ALLOW_INSECURE_SSL === "1";

const client = new Client({
  connectionString: dbUrl,
  ssl: isLoopbackDb ? false : { rejectUnauthorized: !allowInsecureSsl },
});

await client.connect();
try {
  let appliedSet = new Set();

  if (dryRun) {
    const existsRes = await client.query(
      `SELECT to_regclass('public.schema_migrations_applied') IS NOT NULL AS exists`
    );
    if (existsRes.rows[0]?.exists) {
      const appliedRes = await client.query(
        `SELECT filename FROM public.schema_migrations_applied`
      );
      appliedSet = new Set(appliedRes.rows.map((r) => String(r.filename)));
    }
  } else {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations_applied (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE public.schema_migrations_applied ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON TABLE public.schema_migrations_applied FROM anon, authenticated;
    `);
    const appliedRes = await client.query(
      `SELECT filename FROM public.schema_migrations_applied`
    );
    appliedSet = new Set(appliedRes.rows.map((r) => String(r.filename)));
  }

  const pending = fileFilter
    ? targetFiles
    : targetFiles.filter((f) => !appliedSet.has(f));

  if (pending.length === 0) {
    console.log("All migrations are already recorded as applied.");
    process.exit(0);
  }

  console.log(
    `${dryRun ? "[DRY-RUN] " : baseline ? "[BASELINE] " : ""}Pending migrations (${pending.length}):`,
    pending
  );
  if (dryRun) process.exit(0);

  if (baseline) {
    for (const file of pending) {
      await client.query(
        `INSERT INTO public.schema_migrations_applied (filename)
         VALUES ($1)
         ON CONFLICT (filename) DO NOTHING`,
        [file]
      );
    }
    console.log(`✓ Baselined ${pending.length} migration(s) without executing SQL.`);
    process.exit(0);
  }

  for (const file of pending) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
    console.log(`Applying ${file}...`);
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query(
        `INSERT INTO public.schema_migrations_applied (filename)
         VALUES ($1)
         ON CONFLICT (filename) DO NOTHING`,
        [file]
      );
      await client.query("COMMIT");
      console.log(`✓ Applied ${file}`);
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw new Error(
        `Failed applying ${file}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  console.log("Migration run completed cleanly.");
} finally {
  await client.end();
}
