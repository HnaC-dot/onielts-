/**
 * Shared client-side audio settings & vocabulary pronunciation player:
 * Free Dictionary API (human MP3 for single words) -> Google Translate TTS
 * (for phrases/sentences & missing words) via `/api/vocabulary/tts` with CDN
 * and in-memory Blob caching, plus smart browser TTS fallback.
 * Shared across /vocabulary and VocabLoop (/flashcards).
 */
export type VocabAudioAccent = "en-GB" | "en-US";
export type VocabAudioRate = 0.8 | 1;

export interface VocabAudioSettings {
  autoPlay: boolean;
  accent: VocabAudioAccent;
  rate: VocabAudioRate;
}

const SETTINGS_STORAGE_KEY = "onielts:vocab:audio-settings:v1";
const SETTINGS_EVENT = "onielts:vocab-audio-settings";
const MAX_BLOB_CACHE = 80;

const ALLOWED_DICTIONARY_AUDIO_HOSTS = new Set([
  "api.dictionaryapi.dev",
  "ssl.gstatic.com",
  "lex-audio.useremarkable.com",
  "upload.wikimedia.org",
  "media.merriam-webster.com",
]);

/**
 * Returns true when the text is a single English vocabulary word (including
 * hyphenated compounds or contractions like `well-known`), suitable for
 * Free Dictionary API human pronunciation lookup.
 */
export function isSingleDictionaryWord(text: string): boolean {
  return /^[A-Za-z]{2,40}(?:[-'][A-Za-z]{1,24})*$/.test(text.trim());
}

function normalizeAllowedDictionaryAudioUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "https:") return null;
    if (!ALLOWED_DICTIONARY_AUDIO_HOSTS.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Picks the best human pronunciation MP3 URL from a Free Dictionary API JSON
 * payload, prioritizing the requested UK (`en-GB`) or US (`en-US`) accent.
 */
export function pickDictionaryAudioUrl(
  payload: unknown,
  lang: VocabAudioAccent
): string | null {
  if (!Array.isArray(payload) || payload.length === 0) return null;

  const urls: string[] = [];
  const seen = new Set<string>();

  for (const entry of payload) {
    if (!entry || typeof entry !== "object") continue;
    const phonetics = (entry as { phonetics?: unknown }).phonetics;
    if (!Array.isArray(phonetics)) continue;
    for (const item of phonetics) {
      if (!item || typeof item !== "object") continue;
      const safeUrl = normalizeAllowedDictionaryAudioUrl((item as { audio?: unknown }).audio);
      if (safeUrl && !seen.has(safeUrl)) {
        seen.add(safeUrl);
        urls.push(safeUrl);
      }
    }
  }

  if (urls.length === 0) return null;

  const isUk = (u: string) => /(?:[-_/])(?:uk|gb)(?:[-_.]|$)/i.test(u);
  const isUs = (u: string) => /(?:[-_/])us(?:[-_.]|$)/i.test(u);
  const isOtherRegion = (u: string) => /(?:[-_/])(?:au|ca|nz|in)(?:[-_.]|$)/i.test(u);
  const isNeutral = (u: string) => !isUk(u) && !isUs(u) && !isOtherRegion(u);

  if (lang === "en-GB") {
    return urls.find(isUk) ?? urls.find(isNeutral) ?? urls[0];
  }
  return urls.find(isUs) ?? urls.find(isNeutral) ?? urls[0];
}

export const DEFAULT_VOCAB_AUDIO_SETTINGS: VocabAudioSettings = {
  autoPlay: true,
  accent: "en-GB",
  rate: 1,
};

const audioBlobCache = new Map<string, string>();
const dictionaryAudioCache = new Map<string, string | null>();
const MAX_DICTIONARY_CACHE = 200;
const DICTIONARY_CLIENT_TIMEOUT_MS = 2500;
let activeAudioEl: HTMLAudioElement | null = null;
let activePlaySeq = 0;

export function loadVocabAudioSettings(): VocabAudioSettings {
  if (typeof window === "undefined") return DEFAULT_VOCAB_AUDIO_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_VOCAB_AUDIO_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VocabAudioSettings>;
    return {
      autoPlay:
        typeof parsed.autoPlay === "boolean"
          ? parsed.autoPlay
          : DEFAULT_VOCAB_AUDIO_SETTINGS.autoPlay,
      accent: parsed.accent === "en-US" ? "en-US" : "en-GB",
      rate: parsed.rate === 0.8 ? 0.8 : 1,
    };
  } catch {
    return DEFAULT_VOCAB_AUDIO_SETTINGS;
  }
}

export function saveVocabAudioSettings(next: VocabAudioSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(SETTINGS_EVENT, { detail: next }));
  } catch {
    // Ignore storage quota errors
  }
}

export function subscribeVocabAudioSettings(
  cb: (settings: VocabAudioSettings) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const onCustom = (e: Event) => {
    const detail = (e as CustomEvent<VocabAudioSettings>).detail;
    cb(detail ?? loadVocabAudioSettings());
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === SETTINGS_STORAGE_KEY) {
      cb(loadVocabAudioSettings());
    }
  };
  window.addEventListener(SETTINGS_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(SETTINGS_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}

export function stopVocabAudio(): void {
  activePlaySeq++;
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function pickBestBrowserVoice(accent: VocabAudioAccent): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const targetLower = accent.toLowerCase();
  const preferredNames =
    accent === "en-GB"
      ? ["google uk english female", "google uk english male", "daniel", "serena", "martha", "sonia", "libby"]
      : ["google us english", "samantha", "ava", "allison", "alex", "jenny", "aria"];

  const exactLang = voices.filter((v) => v.lang.toLowerCase().replace("_", "-") === targetLower);
  for (const name of preferredNames) {
    const found = exactLang.find((v) => v.name.toLowerCase().includes(name));
    if (found) return found;
  }
  if (exactLang.length > 0) return exactLang[0];

  const anyEnglish = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  return anyEnglish[0] ?? null;
}

function speakBrowserFallback(
  text: string,
  accent: VocabAudioAccent,
  rate: VocabAudioRate
): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = accent;
    utter.rate = rate === 0.8 ? 0.8 : 0.95;
    const voice = pickBestBrowserVoice(accent);
    if (voice) utter.voice = voice;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speechSynthesis restrictions
  }
}

export function clearVocabAudioCachesForTest(): void {
  dictionaryAudioCache.clear();
  for (const url of audioBlobCache.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
  audioBlobCache.clear();
}

export async function resolveDictionaryAudioUrl(
  word: string,
  accent: VocabAudioAccent
): Promise<string | null> {
  if (!isSingleDictionaryWord(word)) return null;
  const normalizedWord = word.trim().toLowerCase();
  const cacheKey = `${accent}|${normalizedWord}`;
  if (dictionaryAudioCache.has(cacheKey)) {
    return dictionaryAudioCache.get(cacheKey) ?? null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DICTIONARY_CLIENT_TIMEOUT_MS);
  let resolved: string | null = null;

  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(normalizedWord)}`,
      { signal: controller.signal }
    );
    if (res.ok) {
      const payload: unknown = await res.json();
      resolved = pickDictionaryAudioUrl(payload, accent);
    }
  } catch {
    // Do not cache transient network/abort failures
    return null;
  } finally {
    clearTimeout(timer);
  }

  if (dictionaryAudioCache.size >= MAX_DICTIONARY_CACHE) {
    const oldestKey = dictionaryAudioCache.keys().next().value;
    if (oldestKey !== undefined) {
      dictionaryAudioCache.delete(oldestKey);
    }
  }
  dictionaryAudioCache.set(cacheKey, resolved);
  return resolved;
}

async function resolveTtsBlobUrl(
  text: string,
  accent: VocabAudioAccent
): Promise<string | null> {
  const cacheKey = `${accent}|${text}`;
  const cached = audioBlobCache.get(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(
      `/api/vocabulary/tts?lang=${encodeURIComponent(accent)}&text=${encodeURIComponent(text)}`
    );
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size < 100) return null;
    const objectUrl = URL.createObjectURL(blob);

    if (audioBlobCache.size >= MAX_BLOB_CACHE) {
      const oldestKey = audioBlobCache.keys().next().value;
      if (oldestKey !== undefined) {
        const oldUrl = audioBlobCache.get(oldestKey);
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        audioBlobCache.delete(oldestKey);
      }
    }
    audioBlobCache.set(cacheKey, objectUrl);
    return objectUrl;
  } catch {
    return null;
  }
}

export async function playVocabAudio(
  rawText: string,
  options?: {
    accent?: VocabAudioAccent;
    rate?: VocabAudioRate;
    audioUrl?: string;
    isAutoPlay?: boolean;
  }
): Promise<void> {
  if (typeof window === "undefined") return;
  const cleaned = rawText
    .replace(/\r\n/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 450);
  if (!cleaned) return;

  const settings = loadVocabAudioSettings();
  const accent = options?.accent ?? settings.accent;
  const rate = options?.rate ?? settings.rate;

  stopVocabAudio();
  const seq = activePlaySeq;

  const playUrl = async (src: string): Promise<boolean> => {
    if (seq !== activePlaySeq) return true;
    try {
      const audio = new Audio(src);
      audio.playbackRate = rate;
      activeAudioEl = audio;
      await audio.play();
      return true;
    } catch (err) {
      // If browser blocked autoplay before user gesture, stay silent instead of fallback storm
      if (options?.isAutoPlay && err instanceof DOMException && err.name === "NotAllowedError") {
        return true;
      }
      return false;
    }
  };

  // 1. Optional custom card audio_url if explicitly saved
  const trimmedUrl = (options?.audioUrl ?? "").trim();
  if (trimmedUrl && /^https?:\/\//i.test(trimmedUrl)) {
    const ok = await playUrl(trimmedUrl);
    if (ok) return;
  }

  // 2. Client-side Free Dictionary API (human MP3 directly in browser) for single words
  // (Called from the browser because api.dictionaryapi.dev blocks datacenter server MP3 fetches.)
  if (isSingleDictionaryWord(cleaned)) {
    const dictUrl = await resolveDictionaryAudioUrl(cleaned, accent);
    if (seq !== activePlaySeq) return;
    if (dictUrl) {
      const ok = await playUrl(dictUrl);
      if (ok) return;
    }
  }

  // 3. Google Translate TTS proxy (/api/vocabulary/tts) for phrases, sentences & missing dictionary words
  const blobUrl = await resolveTtsBlobUrl(cleaned, accent);
  if (seq !== activePlaySeq) return;
  if (blobUrl) {
    const ok = await playUrl(blobUrl);
    if (ok) return;
  }

  // 4. Smart browser TTS fallback
  if (seq !== activePlaySeq) return;
  speakBrowserFallback(cleaned, accent, rate);
}
