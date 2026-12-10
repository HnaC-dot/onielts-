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
  ])("orders %s by volume descending, then Test descending", (series) => {
    const named = (book: number, test: number) => item(`${series}-${book}-academic-reading-test-${test}`);
    const input = [named(1, 1), named(2, 10), named(2, 2), named(2, 1)];
    expect(sortTestsByCollection(input)).toEqual([input[1], input[2], input[3], input[0]]);
  });

  it("orders unnumbered collections by test number and unrelated tests by date added", () => {
    const first = item("official-cambridge-guide-to-ielts-academic-reading-test-1");
    const second = item("official-cambridge-guide-to-ielts-academic-reading-test-2");
    const older = item("older", "Custom Set", "2025-01-01");
    const newer = item("newer", "Custom Set", "2026-01-01");
    expect(sortTestsByCollection([second, older, newer, first])).toEqual([second, first, newer, older]);
  });

  it("uses the source quarter for imported and explicitly dated Forecast sets", () => {
    const early = item("custom-free-online-test-answers-1-1");
    const late = item("custom-free-online-test-answers-1-10");
    const q3 = item("custom-free-online-test-answers-4");
    const q4 = item("forecast-reading-test-1", "Forecast Quý 4 2026 Reading Test 1");
    const next = item("forecast-2027-q1-reading-test-1");
    expect(sortTestsByCollection([early, q4, next, late, q3])).toEqual([next, q4, q3, late, early]);
  });

  it.each(["listening", "reading", "writing", "speaking"])(
    "orders Cambridge tests from 21 Test 4 to 20 Test 4 for %s",
    (skill) => {
      const test = (volume: number, number: number) => item(
        skill === "listening" && volume === 21
          ? `cam21-academic-listening-test${number}`
          : `cambridge-ielts-${volume}-academic-${skill}-test-${number}`,
        `Cambridge IELTS ${volume} ${skill} Test ${number}`,
      );
      const expected = [test(21, 4), test(21, 3), test(21, 2), test(21, 1), test(20, 4)];
      expect(sortTestsByCollection([...expected].reverse())).toEqual(expected);
    }
  );

  it.each(["official-cambridge-guide-to-ielts", "official-ielts-practice-materials", "road-to-ielts"])(
    "orders the unnumbered %s collection by test number",
    (series) => {
      const first = item(`${series}-academic-reading-test-1`);
      const second = item(`${series}-academic-reading-test-2`);
      expect(sortTestsByCollection([first, second])).toEqual([second, first]);
    }
  );

  it("places Cambridge entries without a test number after numbered tests", () => {
    const unnumbered = item("cambridge-ielts-21-academic-reading");
    const fourth = item("cambridge-ielts-21-academic-reading-test-4", "Cambridge IELTS 21 Reading");
    expect(sortTestsByCollection([unnumbered, fourth])).toEqual([fourth, unnumbered]);
  });
});
