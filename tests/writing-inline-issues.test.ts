import { describe, expect, it } from "vitest";
import { detectWritingInlineIssues } from "@/lib/writing-inline-issues";

describe("detectWritingInlineIssues", () => {
  it("highlights accidental non-ASCII/Vietnamese characters like 'a â'", () => {
    const essay = "Write at least 150 words. a â";
    const issues = detectWritingInlineIssues(essay);
    expect(issues).toHaveLength(1);
    expect(issues[0].text.trim()).toBe("a â");
  });

  it("detects repeated words, lowercase 'i', typos, and informal phrases without overlapping", () => {
    const essay =
      "In the the chart, i think goverment spending went up very fast.";
    const issues = detectWritingInlineIssues(essay);
    const texts = issues.map((item) => item.text);
    expect(texts).toContain("the the");
    expect(texts).toContain("i");
    expect(texts).toContain("goverment");
    expect(texts).toContain("went up");
    expect(texts).toContain("very fast");
  });

  it("returns empty list for clean academic English prose", () => {
    const essay =
      "Overall, the chart illustrates a steady upward trend across all four categories between 2010 and 2020.";
    expect(detectWritingInlineIssues(essay)).toEqual([]);
  });
});
