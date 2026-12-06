#!/usr/bin/env tsx
/**
 * Rewrites all local `/images/reading-diagrams/<file>` URLs inside Supabase
 * `public.ielts_tests` (`skill = 'reading'`) to their verified Cloudflare R2 URLs
 * from `/tmp/reading-r2-map.json`.
 *
 * Usage:
 *   npx tsx scripts/rewrite-reading-diagrams-to-r2.ts --dry-run
 *   npx tsx scripts/rewrite-reading-diagrams-to-r2.ts
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(filename: string): void {
  const full = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(full)) return;
  for (const rawLine of fs.readFileSync(full, "utf-8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && !(key in process.env)) process.env[key] = val;
  }
}

function replaceInValue(
  value: unknown,
  urlMap: Record<string, string>,
  stats: { count: number; missing: Set<string> }
): unknown {
  if (typeof value === "string") {
    if (!value.includes("/images/reading-diagrams/")) return value;
    return value.replace(/\/images\/reading-diagrams\/[a-zA-Z0-9._-]+/g, (match) => {
      const target = urlMap[match];
      if (!target) {
        stats.missing.add(match);
        return match;
      }
      stats.count += 1;
      return target;
    });
  }
  if (Array.isArray(value)) {
    let changed = false;
    const out = value.map((item) => {
      const next = replaceInValue(item, urlMap, stats);
      if (next !== item) changed = true;
      return next;
    });
    return changed ? out : value;
  }
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      const next = replaceInValue(v, urlMap, stats);
      if (next !== v) changed = true;
      out[k] = next;
    }
    return changed ? out : value;
  }
  return value;
}

async function main() {
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const dryRun = process.argv.includes("--dry-run");
  const mapPath = "/tmp/reading-r2-map.json";
  if (!fs.existsSync(mapPath)) {
    throw new Error(`Missing ${mapPath}. Run scripts/upload-reading-diagrams-to-r2.py first.`);
  }
  const urlMap = JSON.parse(fs.readFileSync(mapPath, "utf-8")) as Record<string, string>;
  console.log(`[rewrite-r2] Loaded ${Object.keys(urlMap).length} verified Reading R2 mappings.`);

  const sb = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );

  const { data: idRows, error: idErr } = await sb
    .from("ielts_tests")
    .select("id, slug")
    .eq("skill", "reading")
    .order("slug");
  if (idErr) throw idErr;

  const list = idRows || [];
  let updatedTests = 0;
  let totalReplacements = 0;
  const missingPaths = new Set<string>();
  const nowIso = new Date().toISOString();

  for (let i = 0; i < list.length; i += 25) {
    const ids = list.slice(i, i + 25).map((r) => r.id);
    const { data: batch, error: bErr } = await sb
      .from("ielts_tests")
      .select("id, slug, test_data")
      .in("id", ids);
    if (bErr) throw bErr;

    for (const row of batch || []) {
      const stats = { count: 0, missing: missingPaths };
      const nextData = replaceInValue(row.test_data, urlMap, stats);
      if (stats.count === 0) continue;

      if (missingPaths.size > 0) {
        throw new Error(`Unmapped local reading diagram(s): ${Array.from(missingPaths).join(", ")}`);
      }

      totalReplacements += stats.count;
      updatedTests += 1;

      if (!dryRun) {
        const { error: upErr } = await sb
          .from("ielts_tests")
          .update({ test_data: nextData, updated_at: nowIso })
          .eq("id", row.id);
        if (upErr) throw upErr;
      }
      console.log(`  [${dryRun ? "DRY" : "UPDATED"}] ${row.slug} (${stats.count} diagram URL${stats.count > 1 ? "s" : ""} -> R2)`);
    }
  }

  console.log(
    `\n[rewrite-r2] ${dryRun ? "DRY-RUN" : "DONE"}: ${updatedTests} Reading tests updated, ${totalReplacements} diagram URLs migrated to Cloudflare R2.`
  );
}

main().catch((err) => {
  console.error("[rewrite-r2] Fatal error:", err);
  process.exit(1);
});
