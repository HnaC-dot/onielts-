import { getImportedForecastPeriod, TEST_SOURCE_LABELS, type TestSource } from "./test-sources";

/**
 * Deterministic catalog ordering for IELTS tests (pure, client-safe).
 *
 * Rule:
 *   1. Cambridge tests first, by book number DESCENDING (Cambridge 21 → 20 → … → 10 → …),
 *      then Test 1 → 4, then skill (Listening → Reading → Writing → Speaking),
 *      then Passage/Part/Section 1 → 4, then natural title order.
 *   2. Every non-Cambridge test keeps its incoming relative order (stable sort), so the
 *      existing catalog/admin order of original & sample tests does not change.
 *
 * Recognised name formats (title_vi, title_en or slug — case-insensitive):
 *   "Cambridge IELTS 21 Academic Test 1", "Cambridge 20 - Test 2 - Passage 3",
 *   "Cam 19 Test 4", "CAM18 T1", "C17T2", "cambridge-ielts-16-test-3", "cam-15-test-1".
 */

export interface CambridgeOrderKey {
  /** Cambridge book / volume number, e.g. 21. */
  book: number;
  /** Test number inside the book (1–4); `Infinity` when not stated. */
  test: number;
  /** Passage / Part / Section number; `Infinity` when not stated. */
  part: number;
}

type OrderableTest = {
  slug: string;
  title_vi?: string | null;
  title_en?: string | null;
  skill?: string | null;
  created_at?: string | null;
};

const SKILL_RANK: Record<string, number> = {
  listening: 0,
  reading: 1,
  writing: 2,
  speaking: 3,
};

/** Normalise separators so "cambridge-ielts-21_test-1" behaves like a title. */
function normalise(raw: string): string {
  return raw
    .normalize("NFC")
    .toLowerCase()
    .replace(/[_\-–—/|:.,()[\]]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const BOOK_PATTERNS: RegExp[] = [
  // "cambridge ielts 21", "cambridge english ielts 18", "cambridge reading 20", "cambridge quyển 19"
  /\bcambridge\s+(?:(?:english|ielts|practice\s+tests?(?:\s+for)?|academic|general|training|reading|listening|writing|speaking|book|vol(?:ume)?|quyển|cuốn|tập)\s+)*(\d{1,2})\b/,
  // "cam 19", "cam19", "cam ielts 18", "cam reading 17"
  /\bcam\s*(?:(?:ielts|academic|general|reading|listening|writing|speaking|book|quyển|cuốn|tập)\s+)*(\d{1,2})\b/,
  // compact "c18t1" / "c18 t1" / "c18 test 1"
  /\bc(\d{1,2})\s*t(?:est)?\s*\d\b/,
];

const TEST_PATTERNS: RegExp[] = [
  /\btest\s*(\d{1,2})\b/,
  /\bc\d{1,2}\s*t(\d)\b/,
  /\bcam\s*\d{1,2}\s*t(\d)\b/,
  /(?:^|\s)đề\s*(?:số\s*|thi\s*)?(\d{1,2})\b/,
];

const PART_PATTERNS: RegExp[] = [
  /\b(?:passage|part|section|recording|task)\s*(\d)\b/,
  /(?:^|\s)bài\s*(?:đọc\s*|nghe\s*|thi\s*)?(\d{1,2})\b/,
  /\bp(\d)\b/,
];

function firstMatch(source: string, patterns: RegExp[]): number | null {
  for (const re of patterns) {
    const m = source.match(re);
    if (m && m[1]) {
      const n = Number(m[1]);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

/**
 * Extract the Cambridge ordering key from a test, or `null` when the test is not a
 * Cambridge test. Titles win over slug (slug is the fallback for slug-only naming).
 */
export function parseCambridgeOrderKey(test: OrderableTest): CambridgeOrderKey | null {
  const sources = [test.title_vi, test.title_en, test.slug]
    .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    .map(normalise);

  for (const src of sources) {
    const book = firstMatch(src, BOOK_PATTERNS);
    if (book === null || book < 1 || book > 99) continue;
    const matchingNames = sources.filter((name) => firstMatch(name, BOOK_PATTERNS) === book);
    const test = matchingNames.map((name) => firstMatch(name, TEST_PATTERNS)).find((number) => number !== null);
    const part = matchingNames.map((name) => firstMatch(name, PART_PATTERNS)).find((number) => number !== null);
    return {
      book,
      test: test ?? Number.POSITIVE_INFINITY,
      part: part ?? Number.POSITIVE_INFINITY,
    };
  }
  return null;
}

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
}

function compareNumbers(a: number, b: number): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * Comparator: Cambridge (book desc → test asc → skill → part asc → title) before
 * everything else; two non-Cambridge tests compare equal (keeps incoming order).
 */
export function compareIeltsTestsForCatalog(a: OrderableTest, b: OrderableTest): number {
  const ka = parseCambridgeOrderKey(a);
  const kb = parseCambridgeOrderKey(b);
  if (!ka && !kb) return 0;
  if (ka && !kb) return -1;
  if (!ka && kb) return 1;
  const x = ka as CambridgeOrderKey;
  const y = kb as CambridgeOrderKey;
  return (
    compareNumbers(y.book, x.book) ||
    compareNumbers(x.test, y.test) ||
    compareNumbers(SKILL_RANK[a.skill ?? ""] ?? 9, SKILL_RANK[b.skill ?? ""] ?? 9) ||
    compareNumbers(x.part, y.part) ||
    naturalCompare(a.title_vi || a.slug, b.title_vi || b.slug)
  );
}

/** Returns a NEW array sorted for catalog display (input is not mutated; stable). */
export function sortIeltsTestsForCatalog<T extends OrderableTest>(tests: readonly T[]): T[] {
  return tests
    .map((t, idx) => ({ t, idx }))
    .sort((a, b) => compareIeltsTestsForCatalog(a.t, b.t) || a.idx - b.idx)
    .map((entry) => entry.t);
}

const SOURCE_ORDER = Object.keys(TEST_SOURCE_LABELS) as TestSource[];

const VOLUME_PATTERNS: Partial<Record<TestSource, RegExp>> = {
  "recent-actual": /\brecent actual(?: test)?(?: vol(?:ume)?)? (\d{1,2})\b/,
  "practice-test-plus": /\bpractice tests? plus(?: vol(?:ume)?)? (\d{1,2})\b/,
  collins: /\bcollins(?: practice tests?(?: for)? ielts)?(?: vol(?:ume)?)? (\d{1,2})\b/,
  trainer: /\bielts trainer(?: vol(?:ume)?)? (\d{1,2})\b/,
  "ielts-vol": /\bielts vol(?:ume)? (\d{1,2})\b/,
  "reading-basic": /\bielts reading basic(?: vol(?:ume)?)? (\d{1,2})\b/,
  "official-guide": /\bofficial (?:cambridge )?guide to ielts(?: vol(?:ume)?)? (\d{1,2})\b/,
  "official-practice": /\bofficial ielts practice materials(?: vol(?:ume)?)? (\d{1,2})\b/,
  "road-to-ielts": /\broad to ielts(?: vol(?:ume)?)? (\d{1,2})\b/,
  achieve: /\bachieve ielts(?: vol(?:ume)?)? (\d{1,2})\b/,
  barrons: /\bbarron(?:s| s)?(?: practice exams?)?(?: vol(?:ume)?)? (\d{1,2})\b/,
  expert: /\bexpert (?:on )?cambridge ielts(?: vol(?:ume)?)? (\d{1,2})\b/,
  mock: /\bielts mock tests? vol(?:ume)? (\d{1,2})\b/,
  "past-papers": /\bielts past papers?(?: vol(?:ume)?)? (\d{1,4})\b/,
  simulation: /\bielts simulation tests? vol(?:ume)? (\d{1,2})\b/,
  oxford: /\boxford ielts(?: practice tests?)?(?: vol(?:ume)?)? (\d{1,2})\b/,
  succeed: /\bsucceed in ielts(?: vol(?:ume)?)? (\d{1,2})\b/,
};

function parseForecastPeriod(name: string): number | undefined {
  const year = Number(name.match(/\b(20\d{2})\b/)?.[1]);
  if (!year) return undefined;
  const quarter = Number(name.match(/\b(?:q|quarter|quy)\s*([1-4])\b/)?.[1]) || 0;
  return year * 10 + quarter;
}

function collectionOrderKey(test: OrderableTest, source: TestSource) {
  const names = [test.slug, test.title_en, test.title_vi]
    .filter((name): name is string => Boolean(name))
    .map(normalise);
  const volumePattern = VOLUME_PATTERNS[source];
  const importedPeriod = source === "forecast" ? getImportedForecastPeriod(test.slug) : undefined;
  const cambridge = source === "cambridge" ? parseCambridgeOrderKey(test) : null;
  const book = source === "forecast"
    ? importedPeriod ?? names
      .map((name) => parseForecastPeriod(name.normalize("NFD").replace(/\p{M}/gu, "")))
      .find((period) => period !== undefined)
    : names.map((name) => name.match(volumePattern ?? /\bvol(?:ume)? (\d{1,2})\b/)?.[1])
      .map(Number).find((number) => number > 0);
  const chapter = source === "other" ? undefined : names
    .map((name) => {
      const testName = source === "recent-actual" && volumePattern ? name.replace(volumePattern, "") : name;
      return [...testName.matchAll(/\btest\s*(\d{1,3})\b/g)].at(-1)?.[1];
    })
    .map(Number).find((number) => number > 0);

  return {
    book: cambridge?.book ?? book ?? 0,
    chapter: chapter ?? (cambridge && Number.isFinite(cambridge.test) ? cambridge.test : undefined) ??
      (importedPeriod ? Number(test.slug.match(/-(\d+)$/)?.[1]) || 0 : 0),
    part: cambridge?.part ?? Infinity,
    createdAt: Date.parse(test.created_at ?? "") || 0,
  };
}

/** Order public collections by newest volume or period, then highest test number. */
export function sortTestsByCollection<T extends { source: TestSource; test: OrderableTest }>(items: readonly T[]): T[] {
  return items.map((item) => ({ item, key: collectionOrderKey(item.test, item.source) }))
    .sort((a, b) => {
      const { source, test } = a.item;
      const sourceOrder = SOURCE_ORDER.indexOf(source) - SOURCE_ORDER.indexOf(b.item.source);
      if (sourceOrder) return sourceOrder;
      return compareNumbers(b.key.book, a.key.book) ||
        compareNumbers(b.key.chapter, a.key.chapter) ||
        (source === "cambridge"
          ? compareNumbers(SKILL_RANK[test.skill ?? ""] ?? 9, SKILL_RANK[b.item.test.skill ?? ""] ?? 9)
          : 0) ||
        compareNumbers(a.key.part, b.key.part) ||
        compareNumbers(b.key.createdAt, a.key.createdAt) ||
        naturalCompare(test.slug, b.item.test.slug);
    })
    .map(({ item }) => item);
}
