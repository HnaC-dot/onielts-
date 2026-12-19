import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  AMBIENT_PRESETS,
  BREAK_PRESET_MINUTES,
  FOCUS_PRESET_MINUTES,
  LOFI_TRACKS,
  RAIN_AUDIO_SRC,
  applyAmbientPreset,
  clampDurationMinutes,
  clampLevel,
  getCollapsedAmbientBadge,
  getNextLofiTrackId,
  getOnieStudyGreeting,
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

  it("returns honest, compact time-of-day Onie greetings across day, night, and break", () => {
    const cases: Array<[number, "focus" | "break", boolean, string]> = [
      [1, "focus", false, "Onie thức cày cùng bạn"],
      [23, "focus", false, "Onie thức cày cùng bạn"],
      [6, "focus", false, "Sáng sớm"],
      [10, "focus", false, "Sáng nay"],
      [13, "focus", false, "buổi trưa"],
      [15, "focus", false, "chiều"],
      [20, "focus", false, "Tối nay"],
      [20, "break", false, "Nghỉ 5p"],
      [1, "focus", true, "up late"],
      [10, "break", true, "Take 5m"],
    ];
    for (const [hour, phase, en, expected] of cases) {
      const msg = getOnieStudyGreeting(hour, phase, en);
      expect(msg).toContain(expected);
      // Keep every greeting compact enough to never truncate inside the 258px card
      expect(msg.length).toBeLessThanOrEqual(27);
    }
  });

  it("supports customizable Pomodoro focus/break durations with safe clamping", () => {
    expect([...FOCUS_PRESET_MINUTES]).toEqual([15, 25, 45, 60]);
    expect([...BREAK_PRESET_MINUTES]).toEqual([5, 10, 15]);

    expect(clampDurationMinutes("focus", 0)).toBe(1);
    expect(clampDurationMinutes("focus", 45)).toBe(45);
    expect(clampDurationMinutes("focus", 250)).toBe(180);
    expect(clampDurationMinutes("focus", Number.NaN)).toBe(25);

    expect(clampDurationMinutes("break", 0)).toBe(1);
    expect(clampDurationMinutes("break", 10)).toBe(10);
    expect(clampDurationMinutes("break", 90)).toBe(60);
    expect(clampDurationMinutes("break", Number.NaN)).toBe(5);

    expect(getOnieStudyGreeting(14, "break", false, 10)).toBe(
      "Nghỉ 10p uống nước chút nhé"
    );
    expect(getOnieStudyGreeting(14, "break", true, 15)).toBe(
      "Take 15m to recharge"
    );
  });

  it("shows HomeMascot alongside StudyWithMeWidget across all study routes (hidden in exam rooms)", () => {
    const siteWidgets = fs.readFileSync(
      path.join(ROOT, "src/components/site-widgets.tsx"),
      "utf8"
    );
    expect(siteWidgets).not.toContain('pathname === "/" && !effectivePopupOpen');
    expect(siteWidgets).toMatch(
      /shouldShowStudyWithMeWidget\(pathname\)[\s\S]{0,120}<HomeMascot[\s\S]{0,120}<StudyWithMeWidget/
    );
  });

  it("renders only Rain and Lofi channels (no Café) and uses lazy streaming engine", () => {
    const widget = fs.readFileSync(
      path.join(ROOT, "src/components/study-with-me-widget.tsx"),
      "utf8"
    );
    expect(widget).toContain("StudyAmbientEngine");
    expect(widget).toContain("study-ambient-rain-slider");
    expect(widget).toContain("study-ambient-lofi-slider");
    expect(widget).toContain("study-pomodoro-minutes-input");
    expect(widget).toContain("applyCustomMinutes");
    expect(widget).toContain("handleNextTrack");
    expect(widget).toContain("min-w-[66px] flex-col");
    expect(widget).toContain('role="tooltip"');
    expect(widget).not.toContain("Café");
    expect(widget).not.toContain("Math.random() * 2 - 1");
  });
});
