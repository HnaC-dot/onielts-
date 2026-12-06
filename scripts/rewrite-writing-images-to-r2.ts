#!/usr/bin/env tsx
/**
 * Rewrites all 128 unique non-R2 Writing chart image URLs inside Supabase
 * `public.ielts_tests` (`skill = 'writing'`) using `/tmp/writing-r2-map.json`,
 * then verifies 100% of ALL image URLs across ALL 772 published tests are on R2
 * and probes every Writing R2 image URL for HTTP 200 `image/*`.
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const R2_HOST = "pub-25ba9e6e180a4b919d30eeb2d37e4b51.r2.dev";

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

function replaceExactUrls(
  node: unknown,
  urlMap: Record<string, string>,
  entries: Array<[string, string]>,
  stats: { count: number }
): unknown {
  if (typeof node === "string") {
    if (urlMap[node]) {
      stats.count += 1;
      return urlMap[node];
    }
    if (!node.includes("engnovate.com") && !node.includes("/images/")) return node;
    let out = node;
    for (const [oldUrl, newUrl] of entries) {
      if (out.includes(oldUrl)) {
        out = out.split(oldUrl).join(newUrl);
        stats.count += 1;
      }
    }
    return out;
  }
  if (Array.isArray(node)) {
    let changed = false;
    const arr = node.map((item) => {
      const next = replaceExactUrls(item, urlMap, entries, stats);
      if (next !== item) changed = true;
      return next;
    });
    return changed ? arr : node;
  }
  if (node && typeof node === "object") {
    const obj = node as Record<string, unknown>;
    let changed = false;
    const nextObj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      const next = replaceExactUrls(v, urlMap, entries, stats);
      if (next !== v) changed = true;
      nextObj[k] = next;
    }
    return changed ? nextObj : node;
  }
  return node;
}

function collectImageUrls(node: unknown, out: Set<string>): void {
  if (typeof node === "string") {
    const urlRe = /https?:\/\/[^\s"'<>\\)]+\.(?:png|jpe?g|webp|gif|svg)(?:\?[^\s"'<>\\)]*)?/gi;
    for (const m of node.matchAll(urlRe)) out.add(m[0]);
    if (node.startsWith("/images/")) out.add(node);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectImageUrls(item, out);
    return;
  }
  if (node && typeof node === "object") {
    for (const val of Object.values(node as Record<string, unknown>)) {
      collectImageUrls(val, out);
    }
  }
}

async function main() {
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const mapPath = "/tmp/writing-r2-map.json";
  const urlMap = JSON.parse(fs.readFileSync(mapPath, "utf-8")) as Record<string, string>;
  // Sort longest keys first so substring replacement never collides
  const entries = Object.entries(urlMap).sort((a, b) => b[0].length - a[0].length);
  console.log(`[rewrite-writing-r2] Loaded ${entries.length} verified Writing R2 mappings.`);

  const sb = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );

  // 1. Rewrite Writing tests
  const { data: wRows, error: wErr } = await sb
    .from("ielts_tests")
    .select("id, slug")
    .eq("skill", "writing")
    .order("slug");
  if (wErr) throw wErr;

  let updatedTests = 0;
  let totalReplacements = 0;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < (wRows || []).length; i += 25) {
    const ids = (wRows || []).slice(i, i + 25).map((r) => r.id);
    const { data: batch, error: bErr } = await sb
      .from("ielts_tests")
      .select("id, slug, test_data")
      .in("id", ids);
    if (bErr) throw bErr;

    for (const row of batch || []) {
      const stats = { count: 0 };
      const nextData = replaceExactUrls(row.test_data, urlMap, entries, stats);
      if (stats.count === 0) continue;

      const { error: upErr } = await sb
        .from("ielts_tests")
        .update({ test_data: nextData, updated_at: nowIso })
        .eq("id", row.id);
      if (upErr) throw upErr;

      updatedTests += 1;
      totalReplacements += stats.count;
    }
  }
  console.log(`[rewrite-writing-r2] Updated ${updatedTests} Writing tests (${totalReplacements} image URLs -> R2).`);

  // 2. Final full-DB audit across ALL 4 skills (772 tests)
  const { data: allRows, error: aErr } = await sb
    .from("ielts_tests")
    .select("id, slug, skill, audio_url")
    .eq("is_published", true);
  if (aErr) throw aErr;

  const nonR2AudioTop = (allRows || []).filter(
    (r) => r.audio_url && !String(r.audio_url).includes(R2_HOST)
  );
  const bySkillR2: Record<string, Set<string>> = {
    reading: new Set(),
    listening: new Set(),
    writing: new Set(),
    speaking: new Set(),
  };
  const nonR2Images: string[] = [];

  for (let i = 0; i < (allRows || []).length; i += 25) {
    const ids = (allRows || []).slice(i, i + 25).map((r) => r.id);
    const { data: batch, error: bErr } = await sb
      .from("ielts_tests")
      .select("slug, skill, test_data")
      .in("id", ids);
    if (bErr) throw bErr;

    for (const t of batch || []) {
      const urls = new Set<string>();
      collectImageUrls(t.test_data, urls);
      for (const u of urls) {
        if (u.includes(R2_HOST)) {
          bySkillR2[t.skill]?.add(u);
        } else {
          nonR2Images.push(`${t.skill}:${t.slug} -> ${u}`);
        }
      }
    }
  }

  // 3. Probe all Writing R2 images for HTTP 200 image/*
  const writingUrls = Array.from(bySkillR2.writing);
  let wOk = 0;
  const wBroken: string[] = [];
  for (let i = 0; i < writingUrls.length; i += 16) {
    const chunk = writingUrls.slice(i, i + 16);
    await Promise.all(
      chunk.map(async (u) => {
        try {
          const res = await fetch(u, { method: "HEAD" });
          const ct = res.headers.get("content-type") || "";
          if (res.status === 200 && ct.startsWith("image/")) wOk += 1;
          else wBroken.push(`${res.status} (${ct}) ${u}`);
        } catch (err) {
          wBroken.push(`ERR ${u}: ${String(err)}`);
        }
      })
    );
  }

  console.log("\n=== FINAL 772-TEST R2 MEDIA AUDIT ===");
  console.log(`Reading R2 unique images:   ${bySkillR2.reading.size}`);
  console.log(`Listening R2 unique images: ${bySkillR2.listening.size}`);
  console.log(`Writing R2 unique images:   ${bySkillR2.writing.size} (HTTP 200 image/*: ${wOk}/${writingUrls.length})`);
  console.log(`Speaking R2 unique images:  ${bySkillR2.speaking.size}`);
  console.log(`Non-R2 images across ALL 772 tests: ${nonR2Images.length}`, nonR2Images.slice(0, 10));
  console.log(`Non-R2 top-level audio_url across ALL 772 tests: ${nonR2AudioTop.length}`);
  if (wBroken.length > 0) {
    console.error("BROKEN WRITING R2 IMAGES:", wBroken);
    process.exit(1);
  }
  if (nonR2Images.length > 0 || nonR2AudioTop.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[rewrite-writing-r2] Fatal error:", err);
  process.exit(1);
});
