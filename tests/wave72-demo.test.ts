import SpeakingDemoPage from "@/app/demo/speaking/page";
import { getLocale } from "next-intl/server";
import { createElement } from "react";
import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getSpeakingSample, validateSample, type SpeakingSample } from "@/content/demo/speaking";
import { SpeakingDemo } from "@/components/demo/speaking-demo";
import { SpeakingPreview } from "@/components/demo/speaking-preview";
import { demoParams } from "@/components/demo/demo-events";

vi.mock("next-intl/server", () => ({ getLocale: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => null }));
vi.mock("@/lib/usage-limits", () => ({
  FREE_LIMITS: { speaking_eval: { limit: 2 } }, getPremiumDailyAiLimit: () => 9,
}));
vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());

// Test-only fixture. No recording or scores ship with this example.
const fixture: SpeakingSample = {
  question: "Do you prefer studying alone or with other people?",
  audio: "/audio/demo/test.mp3",
  scores: { accuracyScore: 80, fluencyScore: 75, prosodyScore: null },
  segments: [
    { text: "I prefer studying " },
    { text: "on my own", note: { vi: "Một mình", en: "By myself" } },
    { text: "." },
  ],
  nextStep: { vi: "Thêm lý do.", en: "Add a reason." },
};
const render = (member = false) => renderToStaticMarkup(createElement(SpeakingDemo, {
  sample: fixture, member, placement: "direct", en: member, daily: 9, free: 2,
}));

describe("Speaking demo", () => {
  it.each(["vi", "en"] as const)("uses Onie throughout the %s demo", async locale => {
    vi.stubEnv("SPEAKING_DEMO_ENABLED", "on");
    vi.mocked(getLocale).mockResolvedValueOnce(locale);
    const html = renderToStaticMarkup(await SpeakingDemoPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain(locale === "vi" ? "Onie phân tích" : "Onie analysed");
    expect(html).toContain(locale === "vi" ? "Phân tích giọng nói · Onie" : "Speech analysis · Onie");
    expect(html).not.toMatch(/azure|deepseek/i);
    expect(JSON.stringify(getSpeakingSample())).not.toMatch(/azure|deepseek/i);
  });


  it("pairs the approved audio with the verified Azure scores and transcript", () => {
    vi.stubEnv("SPEAKING_DEMO_ENABLED", undefined);
    const sample = getSpeakingSample();
    if (!sample) throw new Error("Missing approved recording");
    expect(existsSync("public" + sample.audio)).toBe(true);
    expect(sample.scores).toEqual({ accuracyScore: 90, fluencyScore: 68, prosodyScore: 71.5 });
    expect(sample.segments.filter(s => s.word).map(s => [s.text, s.word?.accuracy]))
      .toEqual([["learning", 41], ["someone", 57]]);
    const html = renderToStaticMarkup(createElement(SpeakingDemo, {
      sample, member: false, placement: "home", en: false, daily: 9, free: 2,
    }));
    expect(html).toContain("71,5 / 100");
    expect(html).toContain("Nghe lại từ cụm này");
    expect(html).not.toContain("for cousin");
    for (const placement of ["home", "pricing"] as const) {
      const link = renderToStaticMarkup(createElement(SpeakingPreview, { en: false, placement }));
      expect(link).toContain("/demo/speaking?from=" + placement);
      expect(link.includes('target="_blank"')).toBe(placement === "pricing");
      expect(link).not.toContain(sample.audio);
    }
  });
  it("hides both entry points and the sample when switched off", () => {
    vi.stubEnv("SPEAKING_DEMO_ENABLED", "off");
    expect(getSpeakingSample()).toBeNull();
    for (const placement of ["home", "pricing"] as const) {
      expect(renderToStaticMarkup(createElement(SpeakingPreview, { en: false, placement }))).toBe("");
    }
  });
  it("requires a local recording, a note and valid scores", () => {
    expect(validateSample(fixture)).toBe(fixture);
    expect(validateSample(null)).toBeNull();
    expect(validateSample({ ...fixture, audio: "/audio/demo/../private.wav" })).toBeNull();
    expect(validateSample({ ...fixture, segments: [] })).toBeNull();
    expect(validateSample({ ...fixture, scores: { ...fixture.scores, accuracyScore: 105 } })).toBeNull();
  });
  it("renders the full transcript before playback and omits unreported prosody", () => {
    const html = render();
    expect(html).toContain('preload="none"');
    expect(html).not.toMatch(/autoplay|<form|\/api\/|Ngữ điệu|IELTS Band/i);
    expect(html.replace(/<[^>]+>/g, "")).toContain("I prefer studying on my own.");
    expect(html).toContain("80 / 100");
    expect(html).toContain("Một mình");
  });
  it("keeps practice available to members without an upgrade link", () => {
    expect(render()).toContain('href="/pricing#compare"');
    const html = render(true);
    expect(html).toContain("By myself");
    expect(html).toContain('href="/speaking"');
    expect(html).not.toContain('href="/pricing');
  });
  it("tracks only the sample identifier and placement", () => {
    expect(demoParams("pricing", "speaking")).toEqual({
      placement: "pricing", skill: "speaking", sample_version: "study_v1", variant: "sample",
    });
  });
});
