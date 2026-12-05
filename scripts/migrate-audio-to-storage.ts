/**
 * Production Asset Migration Script: Upload `public/audio/listening/*.mp3` (9.5 MB)
 * to Supabase Storage (`cms-media/audio/listening/`) and optionally rewrite DB `audio_url`
 * references so large binary MP3 files do not inflate Git or Vercel Fast Data Transfer.
 *
 * Usage:
 *   npx tsx scripts/migrate-audio-to-storage.ts          # dry-run / upload + print mapping
 *   npx tsx scripts/migrate-audio-to-storage.ts --update-db
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const AUDIO_DIR = path.resolve(process.cwd(), "public/audio/listening");
const BUCKET = "cms-media";
const STORAGE_PREFIX = "audio/listening";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }

  if (!fs.existsSync(AUDIO_DIR)) {
    console.log("No local audio directory found at", AUDIO_DIR);
    return;
  }

  const files = fs
    .readdirSync(AUDIO_DIR)
    .filter((f) => f.toLowerCase().endsWith(".mp3"))
    .sort();

  if (files.length === 0) {
    console.log("No MP3 files to migrate.");
    return;
  }

  const sb = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const shouldUpdateDb = process.argv.includes("--update-db");
  const mapping: Record<string, string> = {};

  for (const file of files) {
    const absPath = path.join(AUDIO_DIR, file);
    const buf = fs.readFileSync(absPath);
    const storagePath = `${STORAGE_PREFIX}/${file}`;
    const { error } = await sb.storage.from(BUCKET).upload(storagePath, buf, {
      contentType: "audio/mpeg",
      cacheControl: "31536000",
      upsert: true,
    });
    if (error) {
      console.error(`Failed to upload ${file}:`, error.message);
      continue;
    }
    const { data: pub } = sb.storage.from(BUCKET).getPublicUrl(storagePath);
    const localPath = `/audio/listening/${file}`;
    mapping[localPath] = pub.publicUrl;
    console.log(`Uploaded ${localPath} -> ${pub.publicUrl}`);
  }

  if (shouldUpdateDb && Object.keys(mapping).length > 0) {
    const { data: tests, error } = await sb
      .from("ielts_tests")
      .select("id, slug, audio_url, test_data")
      .eq("skill", "listening");

    if (error) {
      console.error("Failed to fetch listening tests:", error.message);
      process.exit(1);
    }

    for (const t of tests ?? []) {
      let json = JSON.stringify(t.test_data ?? {});
      let changed = false;
      let nextAudioUrl = t.audio_url as string | null;

      for (const [oldPath, newUrl] of Object.entries(mapping)) {
        if (nextAudioUrl === oldPath) {
          nextAudioUrl = newUrl;
          changed = true;
        }
        if (json.includes(oldPath)) {
          json = json.split(oldPath).join(newUrl);
          changed = true;
        }
      }

      if (changed) {
        const { error: upErr } = await sb
          .from("ielts_tests")
          .update({ audio_url: nextAudioUrl, test_data: JSON.parse(json) })
          .eq("id", t.id);
        if (upErr) {
          console.error(`Failed to update test ${t.slug}:`, upErr.message);
        } else {
          console.log(`Updated DB audio URLs for test: ${t.slug}`);
        }
      }
    }
  }

  console.log("\nMigration complete. Once verified on Staging/Prod, you can remove `public/audio/listening/`.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
