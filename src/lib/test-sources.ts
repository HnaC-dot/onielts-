import type { IeltsTest } from "./types";

export const TEST_SOURCE_LABELS = {
  cambridge: { vi: "Cambridge", en: "Cambridge" },
  forecast: { vi: "Forecast", en: "Forecast" },
  "reading-basic": { vi: "IELTS Reading Basic", en: "IELTS Reading Basic" },
  "official-guide": { vi: "Official Guide to IELTS", en: "Official Guide to IELTS" },
  "recent-actual": { vi: "Recent Actual", en: "Recent Actual" },
  "practice-test-plus": { vi: "Practice Test Plus", en: "Practice Test Plus" },
  collins: { vi: "Collins", en: "Collins" },
  trainer: { vi: "IELTS Trainer", en: "IELTS Trainer" },
  "ielts-vol": { vi: "IELTS Vol", en: "IELTS Vol" },
  "road-to-ielts": { vi: "Road to IELTS", en: "Road to IELTS" },
  "official-practice": { vi: "Official IELTS Practice Materials", en: "Official IELTS Practice Materials" },
  achieve: { vi: "Achieve IELTS", en: "Achieve IELTS" },
  barrons: { vi: "Barrons Practice Exams", en: "Barrons Practice Exams" },
  expert: { vi: "Expert on Cambridge IELTS", en: "Expert on Cambridge IELTS" },
  mock: { vi: "IELTS Mock Tests", en: "IELTS Mock Tests" },
  "past-papers": { vi: "IELTS Past Papers", en: "IELTS Past Papers" },
  simulation: { vi: "IELTS Simulation Tests", en: "IELTS Simulation Tests" },
  oxford: { vi: "Oxford IELTS Practice Tests", en: "Oxford IELTS Practice Tests" },
  succeed: { vi: "Succeed in IELTS", en: "Succeed in IELTS" },
  other: { vi: "Nguồn khác", en: "Other sources" },
} as const;

export type TestSource = keyof typeof TEST_SOURCE_LABELS;
type CatalogTest = Pick<IeltsTest, "slug" | "title_vi" | "title_en">;

const sourcePatterns: readonly [Exclude<TestSource, "other">, RegExp][] = [
  ["forecast", /\b(?:forecasts?|theo quy|du doan|du bao)\b/],
  ["official-guide", /\bofficial (?:cambridge )?guide to ielts\b/],
  ["expert", /\bexpert (?:on )?cambridge ielts\b/],
  ["cambridge", /\bcambridge\b/],
  ["recent-actual", /\brecent actual\b/],
  ["practice-test-plus", /\bpractice tests? plus\b/],
  ["collins", /\bcollins\b/],
  ["trainer", /\bielts trainer\b/],
  ["ielts-vol", /\bielts vol(?:ume)?\b/],
  ["road-to-ielts", /\broad to ielts\b/],
  ["official-practice", /\bofficial ielts practice materials\b/],
  ["reading-basic", /\bielts reading basic\b/],
  ["achieve", /\bachieve ielts\b/],
  ["barrons", /\bbarron(?:s| s)?\b/],
  ["mock", /\bielts mock tests?\b/],
  ["past-papers", /\bielts past papers?\b/],
  ["simulation", /\bielts simulation tests?\b/],
  ["oxford", /\boxford ielts\b/],
  ["succeed", /\bsucceed in ielts\b/],
];

/**
 * The bulk import named the 2026 Q2/Q3 sets with these exact slugs.
 * Keep this mapping explicit so future unrelated "Custom" tests are not classified as quarterly sets.
 */
const quarterlyImportSlugs = new Set([
  "custom",
  "menu-unlock-patch",
  ...["1-1", "1-2", "1-3", "1-7", "1-8", "1-9", "1-10", "1-12", "4", "5", "6", "7", "8", "q3"]
    .map((suffix) => `custom-free-online-test-answers-${suffix}`),
]);

export function getTestSource(test: CatalogTest): TestSource {
  if (quarterlyImportSlugs.has(test.slug)) return "forecast";
  const names = [test.slug, test.title_en, test.title_vi].map((value) => value
    .normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " "));
  return sourcePatterns.find(([, pattern]) => names.some((name) => pattern.test(name)))?.[0] ?? "other";
}

export function parseTestSource(value: unknown): TestSource | "all" {
  return typeof value === "string" && Object.hasOwn(TEST_SOURCE_LABELS, value)
    ? value as TestSource : "all";
}

export const TEST_MODULE_LABELS = { academic: "Academic", general: "General" } as const;

export function parseTestModule(value: unknown): IeltsTest["module"] | "all" {
  return value === "academic" || value === "general" ? value : "all";
}
