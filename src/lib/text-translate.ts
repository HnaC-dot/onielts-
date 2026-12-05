import {
  lookupFreeDictionary,
  type DictionaryAutofillResult,
} from "@/lib/dictionary-autofill";

export interface SelectionTranslateResult {
  text: string;
  mode: "word" | "sentence";
  translation: string;
  ipa?: string;
  partOfSpeech?: string;
  example?: string;
}

const FETCH_TIMEOUT_MS = 5500;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

const SERVER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const sentenceCache = new Map<string, { value: SelectionTranslateResult; expiresAt: number }>();

export function normalizeTranslateInput(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, 500);
}

export function isShortDictionaryQuery(text: string): boolean {
  const clean = normalizeTranslateInput(text);
  if (!clean || clean.length > 48) return false;
  if (/[.!?;\n]/.test(clean)) return false;
  const words = clean.split(" ").filter(Boolean);
  return words.length >= 1 && words.length <= 3;
}

function normalizeVietnamese(value: string): string {
  return value.normalize("NFC").replace(/\s+/g, " ").trim();
}

function normalizeCompare(value: string): string {
  return value
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

async function fetchJsonWithTimeout(
  url: string,
  fetchImpl: typeof fetch
): Promise<unknown | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (typeof window === "undefined") {
    headers["User-Agent"] = SERVER_USER_AGENT;
    headers["Accept-Language"] = "en-US,en;q=0.9,vi;q=0.8";
  }

  try {
    const res = await fetchImpl(url, {
      method: "GET",
      headers,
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

async function translateSentenceGoogle(
  text: string,
  fetchImpl: typeof fetch
): Promise<string> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=${encodeURIComponent(text)}`;
  const json = await fetchJsonWithTimeout(url, fetchImpl);
  if (!Array.isArray(json) || !Array.isArray(json[0])) return "";

  const parts: string[] = [];
  for (const seg of json[0]) {
    if (Array.isArray(seg) && typeof seg[0] === "string" && seg[0].trim()) {
      parts.push(seg[0]);
    }
  }
  const translated = normalizeVietnamese(parts.join(" "));
  if (!translated || normalizeCompare(translated) === normalizeCompare(text)) {
    return "";
  }
  return translated;
}

async function translateSentenceMyMemory(
  text: string,
  fetchImpl: typeof fetch
): Promise<string> {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|vi`;
  const json = await fetchJsonWithTimeout(url, fetchImpl);
  if (!json || typeof json !== "object") return "";
  const data = (json as Record<string, unknown>).responseData;
  if (!data || typeof data !== "object") return "";
  const raw = (data as Record<string, unknown>).translatedText;
  if (typeof raw !== "string") return "";
  const translated = normalizeVietnamese(raw);
  if (
    !translated ||
    /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(translated) ||
    normalizeCompare(translated) === normalizeCompare(text)
  ) {
    return "";
  }
  return translated;
}

export async function translateSelectionText(
  rawText: string,
  options?: { fetchImpl?: typeof fetch; bypassCache?: boolean }
): Promise<SelectionTranslateResult> {
  const text = normalizeTranslateInput(rawText);
  if (!text) {
    return { text: "", mode: "word", translation: "" };
  }

  const cacheKey = text.toLowerCase();
  if (!options?.bypassCache) {
    const cached = sentenceCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
    if (cached) {
      sentenceCache.delete(cacheKey);
    }
  }

  const fetchImpl = options?.fetchImpl ?? fetch;

  let result: SelectionTranslateResult;

  if (isShortDictionaryQuery(text)) {
    const dict: DictionaryAutofillResult = await lookupFreeDictionary(text, options);
    result = {
      text,
      mode: "word",
      translation: dict.meaningVi,
      ...(dict.ipa ? { ipa: dict.ipa } : {}),
      ...(dict.partOfSpeech ? { partOfSpeech: dict.partOfSpeech } : {}),
      ...(dict.example ? { example: dict.example } : {}),
    };
  } else {
    let translation = await translateSentenceGoogle(text, fetchImpl);
    if (!translation) {
      translation = await translateSentenceMyMemory(text, fetchImpl);
    }
    result = {
      text,
      mode: "sentence",
      translation,
    };
  }

  if (!options?.bypassCache && (result.translation || result.ipa)) {
    if (sentenceCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = sentenceCache.keys().next().value;
      if (oldestKey !== undefined) {
        sentenceCache.delete(oldestKey);
      }
    }
    sentenceCache.set(cacheKey, { value: result, expiresAt: Date.now() + CACHE_TTL_MS });
  }

  return result;
}
