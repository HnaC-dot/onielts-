import { describe, expect, it } from "vitest";
import { sortTestsByCollection } from "@/lib/test-ordering";
import { getTestSource } from "@/lib/test-sources";

function item(slug: string, title = slug, created_at?: string) {
  const test = { slug, title_vi: title, title_en: title, skill: "reading", created_at };
  return { test, source: getTestSource(test) };
}

describe("public test collection order", () => {
  it.each([
    "cambridge-ielts", "ielts-recent-actual-test", "ielts-practice-test-plus",
    "collins-practice-tests-for-ielts", "ielts-trainer", "ielts-vol",
  ])("orders %s by volume descending, then Test ascending", (series) => {
    const named = (book: number, test: number) => item(`${series}-${book}-academic-reading-test-${test}`);
    const input = [named(1, 1), named(2, 10), named(2, 2), named(2, 1)];
    expect(sortTestsByCollection(input)).toEqual([input[3], input[2], input[1], input[0]]);
  });

  it("orders unnumbered collections by test number and unrelated tests by date added", () => {
    const first = item("official-cambridge-guide-to-ielts-academic-reading-test-1");
    const second = item("official-cambridge-guide-to-ielts-academic-reading-test-2");
    const older = item("older", "Custom Set", "2025-01-01");
    const newer = item("newer", "Custom Set", "2026-01-01");
    expect(sortTestsByCollection([second, older, newer, first])).toEqual([first, second, newer, older]);
  });

  it("uses the source quarter for imported and explicitly dated Forecast sets", () => {
    const early = item("custom-free-online-test-answers-1-1");
    const late = item("custom-free-online-test-answers-1-10");
    const q3 = item("custom-free-online-test-answers-4");
    const q4 = item("forecast-reading-test-1", "Forecast Quý 4 2026 Reading Test 1");
    const next = item("forecast-2027-q1-reading-test-1");
    expect(sortTestsByCollection([early, q4, next, late, q3])).toEqual([next, q4, q3, early, late]);
  });
});
