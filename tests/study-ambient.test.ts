import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  AMBIENT_PRESETS,
  LOFI_TRACKS,
  RAIN_AUDIO_SRC,
  applyAmbientPreset,
  clampLevel,
  getCollapsedAmbientBadge,
  getNextLofiTrackId,
  hasActiveAudioChannel,
  levelToGain,
} from "@/lib/study-ambient";

const ROOT = process.cwd();

describe("Study ambient mixer assets & state logic", () => {
  it("ships all optimized v1 ambient MP3 assets under size budget", () => {
    const assetUrls = [RAIN_AUDIO_SRC, ...LOFI_TRACKS.map((t) => t.src)];
    for (const url of assetUrls) {
      expect(url.startsWith("/audio/ambient/v1/")).toBe(true);
      const filePath = path.join(ROOT, "public", url);
      expect(fs.existsSync(filePath)).toBe(true);
      const sizeBytes = fs.statSync(filePath).size;
      expect(sizeBytes).toBeGreaterThan(200_000);
      expect(sizeBytes).toBeLessThan(2_200_000);
    }
  });

  it("configures immutable Cache-Control header for versioned ambient audio", () => {
    const nextConfig = fs.readFileSync(path.join(ROOT, "next.config.ts"), "utf8");
    expect(nextConfig).toContain('source: "/audio/ambient/v1/:file"');
    expect(nextConfig).toContain("public, max-age=31536000, immutable");
  });

  it("defines 3 tailored presets (Rainy Night, Study Focus, Rain Only) and rotates Lofi tracks", () => {
    expect(AMBIENT_PRESETS.map((p) => p.id)).toEqual([
      "rainy_night",
      "study_focus",
      "rain_only",
    ]);

    const rainyNight = applyAmbientPreset("rainy_night");
    expect(rainyNight).toEqual({
      preset: "rainy_night",
      rainLevel: 30,
      musicLevel: 65,
      trackId: "rainy-night",
      muted: false,
    });

    const studyFocus = applyAmbientPreset("study_focus");
    expect(studyFocus.rainLevel).toBe(0);
    expect(studyFocus.musicLevel).toBe(65);
    expect(studyFocus.trackId).toBe("study-session");

    const rainOnly = applyAmbientPreset("rain_only");
    expect(rainOnly.rainLevel).toBe(55);
    expect(rainOnly.musicLevel).toBe(0);

    expect(getNextLofiTrackId("rainy-night")).toBe("study-session");
    expect(getNextLofiTrackId("study-session")).toBe("rainy-night");
  });

  it("clamps levels safely and computes monotonic perceptual gains", () => {
    expect(clampLevel(-15)).toBe(0);
    expect(clampLevel(142.8)).toBe(100);
    expect(clampLevel(Number.NaN)).toBe(0);

    expect(levelToGain(0)).toBe(0);
    const g30 = levelToGain(30, 0.85);
    const g65 = levelToGain(65, 0.85);
    const g100 = levelToGain(100, 0.85);
    expect(g30).toBeGreaterThan(0);
    expect(g30).toBeLessThan(g65);
    expect(g65).toBeLessThan(g100);
    expect(g100).toBe(0.85);
  });

  it("derives accurate collapsed pill labels and respects mute/idle state", () => {
    const mix = applyAmbientPreset("rainy_night");
    expect(hasActiveAudioChannel(mix)).toBe(true);
    expect(getCollapsedAmbientBadge(mix, false, false)).toBeNull();
    expect(getCollapsedAmbientBadge({ ...mix, muted: true }, true, false)).toBeNull();
    expect(getCollapsedAmbientBadge(mix, true, false)).toBe("Mưa + Lofi");
    expect(getCollapsedAmbientBadge(mix, true, true)).toBe("Rain + Lofi");

    const lofiOnly = applyAmbientPreset("study_focus");
    expect(getCollapsedAmbientBadge(lofiOnly, true, false)).toBe("Lofi");

    const rainOnly = applyAmbientPreset("rain_only");
    expect(getCollapsedAmbientBadge(rainOnly, true, false)).toBe("Mưa");
    expect(getCollapsedAmbientBadge(rainOnly, true, true)).toBe("Rain");
  });

  it("renders only Rain and Lofi channels (no Café) and uses lazy streaming engine", () => {
    const widget = fs.readFileSync(
      path.join(ROOT, "src/components/study-with-me-widget.tsx"),
      "utf8"
    );
    expect(widget).toContain("StudyAmbientEngine");
    expect(widget).toContain("study-ambient-rain-slider");
    expect(widget).toContain("study-ambient-lofi-slider");
    expect(widget).toContain("handleNextTrack");
    expect(widget).toContain("min-w-[66px] flex-col");
    expect(widget).toContain('role="tooltip"');
    expect(widget).not.toContain("Café");
    expect(widget).not.toContain("Math.random() * 2 - 1");
  });
});
