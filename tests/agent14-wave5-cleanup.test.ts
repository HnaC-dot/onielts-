import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

describe("Agent 14 · Wave 5 Verified Cleanup & Redesign Preservation", () => {
  it("POST-055: verified unused Speaking PartAnnouncementBar & dead 10 MB constant removed while Writing version preserved", () => {
    expect(
      fs.existsSync(path.join(process.cwd(), "src/components/speaking/PartAnnouncementBar.tsx"))
    ).toBe(false);
    expect(
      fs.existsSync(path.join(process.cwd(), "src/components/writing/PartAnnouncementBar.tsx"))
    ).toBe(true);
    expect(read("src/lib/audio-recorder.ts")).not.toContain("MAX_AUDIO_BYTES");
  });

  it("POST-046, POST-035, POST-052 & POST-054: Orphaned roast removed, Speaking Pilot converts WAV, Admin legacy JSON Zod check, TTS char refund on 502, parallel exam detail loaders & scoped Flashcards STARRED key", () => {
    expect(
      fs.existsSync(path.join(process.cwd(), "src/app/api/onie/roast/route.ts"))
    ).toBe(false);
    expect(
      fs.existsSync(path.join(process.cwd(), "src/components/onie-roast-panel.tsx"))
    ).toBe(false);
    expect(read("src/components/speaking/SpeakingTestWorkspace.tsx")).toContain(
      "convertAudioBlobToWav(audioBlob, 3_500_000 - 64_000)"
    );
    expect(read("src/app/api/admin/route.ts")).toContain("legacyCreateTestSchema");
    expect(read("src/app/api/speaking/tts/route.ts")).toContain("refund_speaking_tts_characters");
    expect(read("src/app/writing/[slug]/page.tsx")).toContain(
      "const [rawRow, allPublished] = await Promise.all(["
    );
    expect(read("src/app/speaking/[slug]/page.tsx")).toContain(
      "const [rawRow, allPublished] = await Promise.all(["
    );
    const fc = read("src/components/flashcards-client.tsx");
    expect(fc).toContain("onielts:vocabloop:starred:v2:${ownerId");
    expect(fc).toContain("useAuthOwnerId()");
  });

  it("POST-053 & UI Redesign Protection: MascotSlot, TimerSlot, SiteFooter & vocabulary.css header offset preserved", () => {
    const widgets = read("src/components/site-widgets.tsx");
    expect(widgets).toContain("MascotSlot");
    expect(widgets).toContain("TimerSlot");
    expect(read("src/app/vocabulary/vocabulary.css")).toContain("--public-header-offset");
    expect(read("next.config.ts")).toContain("path: /\\.module\\.css$/");
  });
});
