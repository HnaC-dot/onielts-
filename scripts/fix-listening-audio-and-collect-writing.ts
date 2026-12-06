#!/usr/bin/env tsx
/**
 * 1. Audits ALL 242 Listening tests (exact JSON walk, no regex quirks) for any non-R2 audio URL
 *    and fixes `cambridge-ielts-21-academic-listening-test-4` top-level `audio_url` to its R2 Part 1 audio.
 * 2. Audits ALL Writing & Speaking tests (exact JSON walk) and writes every non-R2 Writing image
 *    URL to `/tmp/writing-images-to-migrate.json`.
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

function collectStrings(node: unknown, out: string[]): void {
  if (typeof node === "string") {
    out.push(node);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectStrings(item, out);
    return;
  }
  if (node && typeof node === "object") {
    for (const val of Object.values(node as Record<string, unknown>)) {
      collectStrings(val, out);
    }
  }
}

function extractUrlsFromStrings(strings: string[], exts: RegExp): string[] {
  const found = new Set<string>();
  const urlRe = /https?:\/\/[^\s"'<>\\)]+/gi;
  const imgTagRe = /<img[^>]+src=["']([^"']+)["']/gi;
  for (const s of strings) {
    for (const m of s.matchAll(urlRe)) {
      const clean = m[0].replace(/[.,;]+$/, "");
      if (exts.test(clean)) found.add(clean);
    }
    for (const m of s.matchAll(imgTagRe)) {
      found.add(m[1]);
    }
    if (s.startsWith("/images/") || s.startsWith("/audio/")) {
      found.add(s);
    }
  }
  return Array.from(found);
}

async function main() {
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const sb = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );

  // 1. Fix cambridge-ielts-21-academic-listening-test-4 top-level audio_url
  const { data: cam21t4, error: cErr } = await sb
    .from("ielts_tests")
    .select("id, slug, audio_url, test_data")
    .eq("slug", "cambridge-ielts-21-academic-listening-test-4")
    .single();
  if (cErr) throw cErr;

  const sections = ((cam21t4.test_data as Record<string, unknown>)?.sections as Array<Record<string, unknown>>) || [];
  const part1R2Audio = String(sections[0]?.audioUrl || sections[0]?.audio_url || "");
  if (part1R2Audio.includes(R2_HOST) && cam21t4.audio_url !== part1R2Audio) {
    // Verify Part 1 R2 audio returns HTTP 200 before updating
    const head = await fetch(part1R2Audio, { method: "HEAD" });
    if (head.status !== 200) {
      throw new Error(`Part 1 R2 audio HEAD returned ${head.status}: ${part1R2Audio}`);
    }
    const { error: upErr } = await sb
      .from("ielts_tests")
      .update({ audio_url: part1R2Audio, updated_at: new Date().toISOString() })
      .eq("id", cam21t4.id);
    if (upErr) throw upErr;
    console.log(`[listening] Updated cambridge-ielts-21-academic-listening-test-4 audio_url -> ${part1R2Audio}`);
  } else {
    console.log(`[listening] cambridge-ielts-21-academic-listening-test-4 audio_url already on R2: ${cam21t4.audio_url}`);
  }

  // 2. Full exact audit of ALL Listening tests for any remaining non-R2 audio or image URLs
  const { data: lisIds, error: lErr } = await sb
    .from("ielts_tests")
    .select("id, slug")
    .eq("skill", "listening");
  if (lErr) throw lErr;

  const nonR2LisAudio: string[] = [];
  const nonR2LisImg: string[] = [];
  const r2LisAudio = new Set<string>();
  const r2LisImg = new Set<string>();

  for (let i = 0; i < (lisIds || []).length; i += 25) {
    const ids = (lisIds || []).slice(i, i + 25).map((r) => r.id);
    const { data: batch, error: bErr } = await sb
      .from("ielts_tests")
      .select("slug, audio_url, test_data")
      .in("id", ids);
    if (bErr) throw bErr;

    for (const t of batch || []) {
      const strs: string[] = [];
      if (t.audio_url) strs.push(String(t.audio_url));
      collectStrings(t.test_data, strs);
      for (const u of extractUrlsFromStrings(strs, /\.(?:mp3|wav|m4a|ogg)(?:\?|$)/i)) {
        if (u.includes(R2_HOST)) r2LisAudio.add(u);
        else nonR2LisAudio.push(`${t.slug} -> ${u}`);
      }
      for (const u of extractUrlsFromStrings(strs, /\.(?:png|jpe?g|webp|gif|svg)(?:\?|$)/i)) {
        if (u.includes(R2_HOST)) r2LisImg.add(u);
        else nonR2LisImg.push(`${t.slug} -> ${u}`);
      }
    }
  }
  console.log(`[listening] R2 audio: ${r2LisAudio.size} | non-R2 audio: ${nonR2LisAudio.length}`, nonR2LisAudio.slice(0, 10));
  console.log(`[listening] R2 images: ${r2LisImg.size} | non-R2 images: ${nonR2LisImg.length}`, nonR2LisImg.slice(0, 10));

  // 3. Full exact audit of ALL Writing & Speaking tests
  const { data: wsIds, error: wErr } = await sb
    .from("ielts_tests")
    .select("id, slug, skill")
    .in("skill", ["writing", "speaking"])
    .order("slug");
  if (wErr) throw wErr;

  const toMigrate: Array<{ id: string; slug: string; skill: string; url: string }> = [];
  const alreadyR2 = new Set<string>();
  const uniqueExternal = new Set<string>();

  for (let i = 0; i < (wsIds || []).length; i += 25) {
    const ids = (wsIds || []).slice(i, i + 25).map((r) => r.id);
    const { data: batch, error: bErr } = await sb
      .from("ielts_tests")
      .select("id, slug, skill, test_data")
      .in("id", ids);
    if (bErr) throw bErr;

    for (const t of batch || []) {
      const strs: string[] = [];
      collectStrings(t.test_data, strs);
      const urls = extractUrlsFromStrings(strs, /\.(?:png|jpe?g|webp|gif|svg)(?:\?|$)/i);
      for (const u of urls) {
        if (u.includes(R2_HOST)) {
          alreadyR2.add(u);
        } else {
          uniqueExternal.add(u);
          toMigrate.push({ id: String(t.id), slug: String(t.slug), skill: String(t.skill), url: u });
        }
      }
    }
  }

  fs.writeFileSync("/tmp/writing-images-to-migrate.json", JSON.stringify(toMigrate, null, 2), "utf-8");
  console.log(`[writing/speaking] Already on R2: ${alreadyR2.size} | External/local to migrate: ${toMigrate.length} refs (${uniqueExternal.size} unique URLs)`);
  console.log(`  Sample to migrate:`, toMigrate.slice(0, 5));
}

main().catch((err) => {
  console.error("[audit-fix] Fatal error:", err);
  process.exit(1);
});
