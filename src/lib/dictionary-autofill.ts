export interface DictionaryAutofillResult {
  ipa: string;
  partOfSpeech: string;
  meaningVi: string;
  example?: string;
}

interface FreeDictionaryParsed {
  ipa: string;
  partOfSpeech: string;
  example?: string;
  found: boolean;
}

interface GoogleTranslateParsed {
  primaryTranslation: string;
  byPos: Array<{ pos: string; terms: string[] }>;
  allTerms: string[];
  hasDictEntries: boolean;
}

const FETCH_TIMEOUT_MS = 5000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

const lookupCache = new Map<string, { value: DictionaryAutofillResult; expiresAt: number }>();

export function normalizeLookupWord(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, " ");
}

function normalizeTextForCompare(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function isDoubleConsonantEnding(stem: string): boolean {
  if (stem.length < 3) return false;
  const last = stem[stem.length - 1];
  const prev = stem[stem.length - 2];
  return last === prev && /^[bcdfghjklmnpqrstvwxyz]$/.test(last);
}

/**
 * Generates basic English root-form candidates for common inflected suffixes
 * (-ies, -ied, -ing, -ed, -es, -s) to recover IPA when the inflected form is
 * missing from Free Dictionary API.
 */
export function getInflectionRootCandidates(word: string): string[] {
  const normalized = normalizeLookupWord(word);
  if (!normalized || normalized.includes(" ") || !/^[a-z'-]+$/.test(normalized)) {
    return [];
  }

  const candidates: string[] = [];
  const add = (candidate: string) => {
    const clean = candidate.trim();
    if (clean.length >= 2 && clean !== normalized && !candidates.includes(clean)) {
      candidates.push(clean);
    }
  };

  if (normalized.endsWith("ies") && normalized.length > 4) {
    add(`${normalized.slice(0, -3)}y`);
  }

  if (normalized.endsWith("ied") && normalized.length > 4) {
    add(`${normalized.slice(0, -3)}y`);
  }

  if (normalized.endsWith("ing") && normalized.length > 5) {
    const stem = normalized.slice(0, -3);
    if (stem.endsWith("y")) {
      // e.g. lying -> lie, dying -> die
      add(`${stem.slice(0, -1)}ie`);
    }
    if (isDoubleConsonantEnding(stem)) {
      const last = stem[stem.length - 1];
      // Words like falling/passing/stuffing keep doubled l/s/f/z; others like running/planning drop one.
      if (/[lsfz]/.test(last)) {
        add(stem);
        add(stem.slice(0, -1));
      } else {
        add(stem.slice(0, -1));
        add(stem);
      }
    } else {
      add(stem);
      add(`${stem}e`);
    }
  }

  if (normalized.endsWith("ed") && normalized.length > 4) {
    const stem = normalized.slice(0, -2);
    if (isDoubleConsonantEnding(stem)) {
      const last = stem[stem.length - 1];
      if (/[lsfz]/.test(last)) {
        add(stem);
        add(stem.slice(0, -1));
      } else {
        add(stem.slice(0, -1));
        add(stem);
      }
    } else {
      add(stem);
      add(normalized.slice(0, -1)); // e.g. created -> create
    }
  }

  if (normalized.endsWith("es") && normalized.length > 3) {
    // e.g. boxes -> box, changes -> change
    add(normalized.slice(0, -2));
    add(normalized.slice(0, -1));
  } else if (
    normalized.endsWith("s") &&
    normalized.length > 2 &&
    !normalized.endsWith("ss") &&
    !normalized.endsWith("us") &&
    !normalized.endsWith("is")
  ) {
    add(normalized.slice(0, -1));
  }

  return candidates.slice(0, 3);
}

function cleanIpa(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return trimmed;
}

export function extractDictionaryData(payload: unknown): FreeDictionaryParsed {
  if (!Array.isArray(payload) || payload.length === 0) {
    return { ipa: "", partOfSpeech: "", found: false };
  }

  let ipa = "";
  const posList: string[] = [];
  let example: string | undefined;

  for (const entry of payload) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;

    if (!ipa) {
      ipa = cleanIpa(record.phonetic);
    }

    if (!ipa && Array.isArray(record.phonetics)) {
      // Prefer phonetic entry that has both text and audio, otherwise first non-empty text
      let fallbackIpa = "";
      for (const item of record.phonetics) {
        if (!item || typeof item !== "object") continue;
        const p = item as Record<string, unknown>;
        const text = cleanIpa(p.text);
        if (!text) continue;
        if (!fallbackIpa) fallbackIpa = text;
        if (typeof p.audio === "string" && p.audio.trim()) {
          ipa = text;
          break;
        }
      }
      if (!ipa && fallbackIpa) {
        ipa = fallbackIpa;
      }
    }

    if (Array.isArray(record.meanings)) {
      for (const meaning of record.meanings) {
        if (!meaning || typeof meaning !== "object") continue;
        const m = meaning as Record<string, unknown>;
        if (typeof m.partOfSpeech === "string") {
          const pos = m.partOfSpeech.trim().toLowerCase();
          if (pos && !posList.includes(pos) && posList.length < 2) {
            posList.push(pos);
          }
        }
        if (!example && Array.isArray(m.definitions)) {
          for (const def of m.definitions) {
            if (!def || typeof def !== "object") continue;
            const d = def as Record<string, unknown>;
            if (typeof d.example === "string") {
              const ex = d.example.trim();
              if (ex.length >= 12 && ex.length <= 280) {
                example = ex;
                break;
              }
            }
          }
        }
      }
    }
  }

  const partOfSpeech = posList.join(" / ");
  const found = Boolean(ipa || partOfSpeech || example);
  return { ipa, partOfSpeech, example, found };
}

export function extractGoogleTranslateData(payload: unknown): GoogleTranslateParsed {
  if (!Array.isArray(payload)) {
    return {
      primaryTranslation: "",
      byPos: [],
      allTerms: [],
      hasDictEntries: false,
    };
  }

  let primaryTranslation = "";
  if (Array.isArray(payload[0])) {
    const parts: string[] = [];
    for (const seg of payload[0]) {
      if (Array.isArray(seg) && typeof seg[0] === "string" && seg[0].trim()) {
        parts.push(seg[0].trim());
      }
    }
    primaryTranslation = parts.join(" ").replace(/\s+/g, " ").trim();
  }

  const byPos: Array<{ pos: string; terms: string[] }> = [];
  const allTerms: string[] = [];
  const seenAll = new Set<string>();

  if (Array.isArray(payload[1])) {
    for (const block of payload[1]) {
      if (!Array.isArray(block)) continue;
      const pos = typeof block[0] === "string" ? block[0].trim().toLowerCase() : "";
      const rawTerms = Array.isArray(block[1]) ? block[1] : [];
      const terms: string[] = [];
      const seenInPos = new Set<string>();

      for (const item of rawTerms) {
        if (typeof item !== "string") continue;
        const clean = item.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (!seenInPos.has(key)) {
          seenInPos.add(key);
          terms.push(clean);
        }
        if (!seenAll.has(key)) {
          seenAll.add(key);
          allTerms.push(clean);
        }
      }

      if (pos || terms.length > 0) {
        byPos.push({ pos, terms });
      }
    }
  }

  return {
    primaryTranslation,
    byPos,
    allTerms,
    hasDictEntries: allTerms.length > 0,
  };
}

export function combineVietnameseMeanings(
  translate: GoogleTranslateParsed,
  originalWord: string,
  preferredPos: string,
  hasDictionaryHit: boolean
): string {
  const normalizedWord = normalizeTextForCompare(originalWord);
  const picked: string[] = [];
  const seen = new Set<string>();

  const pushTerm = (candidate: string, allowEcho: boolean) => {
    const clean = candidate.trim();
    if (!clean) return;
    const compareKey = normalizeTextForCompare(clean);
    if (!compareKey) return;
    if (!allowEcho && compareKey === normalizedWord) return;
    if (seen.has(compareKey)) return;
    seen.add(compareKey);
    picked.push(clean);
  };

  const allowEcho = hasDictionaryHit || translate.hasDictEntries;

  // Prefer dictionary terms matching the primary part of speech when available
  const primaryPos = preferredPos.split("/")[0]?.trim().toLowerCase() ?? "";
  if (primaryPos && translate.byPos.length > 0) {
    const matching = translate.byPos.find((group) => group.pos === primaryPos);
    if (matching) {
      for (const term of matching.terms) {
        pushTerm(term, allowEcho);
        if (picked.length >= 3) break;
      }
    }
  }

  // Include primary translation (dt=t) if not already covered
  if (picked.length < 3 && translate.primaryTranslation) {
    pushTerm(translate.primaryTranslation, allowEcho);
  }

  // Fill up to 3 common meanings from remaining dt=bd entries
  if (picked.length < 3) {
    for (const term of translate.allTerms) {
      pushTerm(term, allowEcho);
      if (picked.length >= 3) break;
    }
  }

  return picked.slice(0, 3).join(", ");
}

async function fetchJsonWithTimeout(
  url: string,
  fetchImpl: typeof fetch
): Promise<unknown | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchFreeDictionaryEntry(
  word: string,
  fetchImpl: typeof fetch
): Promise<FreeDictionaryParsed> {
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`;
  const json = await fetchJsonWithTimeout(url, fetchImpl);
  return extractDictionaryData(json);
}

async function fetchFreeDictionaryWithFallback(
  word: string,
  fetchImpl: typeof fetch
): Promise<FreeDictionaryParsed> {
  const direct = await fetchFreeDictionaryEntry(word, fetchImpl);
  if (direct.ipa) {
    return direct;
  }

  const candidates = getInflectionRootCandidates(word);
  if (candidates.length === 0) {
    return direct;
  }

  const settled = await Promise.allSettled(
    candidates.map((candidate) => fetchFreeDictionaryEntry(candidate, fetchImpl))
  );

  let fallbackIpa = "";
  let fallbackPos = "";
  let fallbackExample: string | undefined;

  for (const result of settled) {
    if (result.status !== "fulfilled" || !result.value.found) continue;
    if (!fallbackIpa && result.value.ipa) fallbackIpa = result.value.ipa;
    if (!fallbackPos && result.value.partOfSpeech) fallbackPos = result.value.partOfSpeech;
    if (!fallbackExample && result.value.example) fallbackExample = result.value.example;
    if (fallbackIpa && fallbackPos) break;
  }

  return {
    ipa: direct.ipa || fallbackIpa,
    partOfSpeech: direct.partOfSpeech || fallbackPos,
    example: direct.example || fallbackExample,
    found: direct.found || Boolean(fallbackIpa || fallbackPos || fallbackExample),
  };
}

async function fetchGoogleTranslate(
  word: string,
  fetchImpl: typeof fetch
): Promise<GoogleTranslateParsed> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&dt=bd&q=${encodeURIComponent(word)}`;
  const json = await fetchJsonWithTimeout(url, fetchImpl);
  return extractGoogleTranslateData(json);
}

export async function lookupFreeDictionary(
  rawWord: string,
  options?: { fetchImpl?: typeof fetch; bypassCache?: boolean }
): Promise<DictionaryAutofillResult> {
  const word = normalizeLookupWord(rawWord);
  if (!word) {
    return { ipa: "", partOfSpeech: "", meaningVi: "" };
  }

  if (!options?.bypassCache) {
    const cached = lookupCache.get(word);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
    if (cached) {
      lookupCache.delete(word);
    }
  }

  const fetchImpl = options?.fetchImpl ?? fetch;

  const [dictSettled, translateSettled] = await Promise.allSettled([
    fetchFreeDictionaryWithFallback(word, fetchImpl),
    fetchGoogleTranslate(word, fetchImpl),
  ]);

  const dict: FreeDictionaryParsed =
    dictSettled.status === "fulfilled"
      ? dictSettled.value
      : { ipa: "", partOfSpeech: "", found: false };

  const translate: GoogleTranslateParsed =
    translateSettled.status === "fulfilled"
      ? translateSettled.value
      : { primaryTranslation: "", byPos: [], allTerms: [], hasDictEntries: false };

  const fallbackPosFromTranslate = translate.byPos
    .map((group) => group.pos)
    .filter(Boolean)
    .slice(0, 2)
    .join(" / ");

  const partOfSpeech = dict.partOfSpeech || fallbackPosFromTranslate;
  const meaningVi = combineVietnameseMeanings(translate, word, partOfSpeech, dict.found);

  const result: DictionaryAutofillResult = {
    ipa: dict.ipa,
    partOfSpeech,
    meaningVi,
    ...(dict.example ? { example: dict.example } : {}),
  };

  // Only cache non-empty hits so transient network blips aren't cached for 24h
  if (!options?.bypassCache && (result.ipa || result.partOfSpeech || result.meaningVi)) {
    if (lookupCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = lookupCache.keys().next().value;
      if (oldestKey !== undefined) {
        lookupCache.delete(oldestKey);
      }
    }
    lookupCache.set(word, { value: result, expiresAt: Date.now() + CACHE_TTL_MS });
  }

  return result;
}
