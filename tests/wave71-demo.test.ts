import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { countWords } from "@/lib/writing-diff";
import { demoEnabled, essay, getFeedback, getNotes, prompt, revisions, wordCount } from "@/content/demo/writing";
import { WritingDemo } from "@/components/demo/writing-demo";
import { PricingDemoLink, WritingPreview } from "@/components/demo/writing-preview";
import { demoParams } from "@/components/demo/demo-events";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());

function renderDemo(en: boolean, member: boolean) {
  return renderToStaticMarkup(createElement(WritingDemo, {
    en, member, free: 2, placement: "direct", essay, prompt, notes: getNotes(en),
    feedback: getFeedback(en), revisions,
  }));
}

describe("Writing demo", () => {
  it("anchors all explanations to non-overlapping ranges of the submitted sample", () => {
    expect(wordCount).toBe(313);
    expect(essay).toHaveLength(4);
    for (const en of [true, false]) {
      const notes = getNotes(en);
      expect(notes).toHaveLength(14);
      for (const [i, paragraph] of essay.entries()) {
        let end = 0;
        for (const note of notes.filter(n => n.paragraph === i)) {
          expect(note.start).toBeGreaterThanOrEqual(end);
          end = note.start + note.text.length;
          expect(paragraph.slice(note.start, end)).toBe(note.text);
          expect(note.reason.length).toBeGreaterThan(15);
        }
      }
    }
  });

  it("keeps the complete original essay in the initial markup", () => {
    const text = renderDemo(false, false).replace(/<[^>]+>/g, "");
    expect(text).toContain(prompt);
    for (const paragraph of essay) expect(text).toContain(paragraph);
    expect(getFeedback(false).band).toBe(6);
    expect(getFeedback(true).criteria.map(c => c.score)).toEqual([6, 6, 5.5, 6]);
  });

  it("keeps revision paragraphs aligned and separates their text from the original", () => {
    expect(Object.keys(revisions)).toHaveLength(3);
    for (const version of Object.values(revisions)) {
      expect(version).toHaveLength(essay.length);
      expect(countWords(version.join(" "))).toBeGreaterThanOrEqual(250);
      expect(version.join(" ")).not.toMatch(/excercise|Futhermore|decifit/);
    }
  });

  it("links to real practice and uses the passed quota without upselling members", () => {
    const guest = renderDemo(true, false);
    expect(guest).toContain('href="/writing"');
    expect(guest).toContain('href="/pricing#compare"');
    expect(guest).toContain("2 Writing evaluations a month");
    expect(guest).not.toMatch(/\d+ Writing evaluations a day/);
    expect(renderDemo(false, false)).not.toMatch(/\d+ lượt chấm Writing mỗi ngày/);
    expect(renderDemo(false, true)).not.toContain('href="/pricing');
    expect(guest).not.toMatch(/<form|<textarea|<input/);
  });

  it("keeps the full essay out of the preview and preserves the current checkout tab", () => {
    const home = renderToStaticMarkup(createElement(WritingPreview, { en: false }));
    expect(home).toContain("/demo/writing?from=home");
    expect(home).not.toContain(essay[0]);
    const pricing = renderToStaticMarkup(createElement(PricingDemoLink, { en: true }));
    expect(pricing).toContain('target="_blank"');
    expect(pricing).toContain("/demo/writing?from=pricing");
  });

  it("supports switching off the demo and limits analytics fields to the public sample", () => {
    vi.stubEnv("WRITING_DEMO_ENABLED", "off");
    expect(demoEnabled()).toBe(false);
    expect(demoParams("home")).toEqual({
      skill: "writing", placement: "home", sample_version: "exercise_v1", variant: "sample",
    });
  });

  it("has no submission, storage or grading dependencies", () => {
    for (const file of ["app/demo/writing/page.tsx", "components/demo/writing-demo.tsx",
      "components/demo/demo-events.tsx", "components/demo/writing-preview.tsx", "content/demo/writing.ts"]) {
      const code = readFileSync("src/" + file, "utf8");
      expect(code).not.toMatch(/fetch\(|\/api\/|writing-service|localStorage|sessionStorage|dangerouslySetInnerHTML/);
    }
  });
});
