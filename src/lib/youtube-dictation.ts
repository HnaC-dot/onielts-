/**
 * Pure, client- & server-safe utilities for YouTube Dictation:
 * - Default news channels (CNBC, CNN)
 * - YouTube URL / Video ID extraction
 * - Public YouTube RSS XML parsing
 * - News caption normalization (ALL CAPS -> natural sentence case) & sentence merging (5–12s)
 * - Manual SRT / WebVTT / YouTube transcript / plain text parser (fallback)
 * - Word-level dictation grading (case- & punctuation-insensitive) + next-word Hint
 * - LocalStorage progress helpers for guest users
 */

export interface DictationChannelConfig {
  id: string;
  slug: "cnbc" | "cnn";
  name: string;
  taglineVi: string;
  taglineEn: string;
}

export const DEFAULT_DICTATION_CHANNELS: readonly DictationChannelConfig[] = [
  {
    id: "UCvJJ_dzjViJCoLf5uKUTwoA",
    slug: "cnbc",
    name: "CNBC",
    taglineVi: "Tin kinh doanh, tài chính & thị trường",
    taglineEn: "Business, markets & finance news",
  },
  {
    id: "UCupvZG-5ko_eiXAupbDfxWw",
    slug: "cnn",
    name: "CNN",
    taglineVi: "Tin thế giới, chính trị & xã hội",
    taglineEn: "World news, politics & current affairs",
  },
] as const;

export interface YouTubeFeedVideo {
  videoId: string;
  title: string;
  thumbnail: string;
  publishedAt: string;
  channelName: string;
  channelId: string;
  channelSlug: "cnbc" | "cnn" | "custom";
}

export interface RawTranscriptCue {
  /** Start time in seconds. */
  start: number;
  /** Duration in seconds. */
  duration: number;
  text: string;
}

/**
 * Parses YouTube's `fmt=json3` caption payload while fixing rolling display overlap:
 * - For ASR tracks with word-level `tOffsetMs`, emits per-word cues whose `end` is derived
 *   from the next spoken word's start (capped on real pauses) instead of the overlapping
 *   on-screen display `dDurationMs`.
 * - For manual tracks without `tOffsetMs`, clamps each event's end against the next event's start.
 */
export function parseYouTubeJson3Captions(rawJson: string): RawTranscriptCue[] {
  try {
    const parsed = JSON.parse(rawJson) as {
      events?: Array<{
        tStartMs?: number;
        dDurationMs?: number;
        segs?: Array<{ utf8?: string; tOffsetMs?: number }>;
      }>;
    };
    const rawEvents = (parsed.events ?? [])
      .filter(
        (ev): ev is { tStartMs: number; dDurationMs?: number; segs: Array<{ utf8?: string; tOffsetMs?: number }> } =>
          typeof ev.tStartMs === "number" &&
          Number.isFinite(ev.tStartMs) &&
          Array.isArray(ev.segs) &&
          ev.segs.some((s) => Boolean((s.utf8 ?? "").trim()))
      )
      .sort((a, b) => a.tStartMs - b.tStartMs);

    if (rawEvents.length === 0) return [];

    const hasWordLevelOffsets = rawEvents.some(
      (ev) =>
        ev.segs.length > 1 &&
        ev.segs.some((s) => typeof s.tOffsetMs === "number" && s.tOffsetMs > 0)
    );

    if (hasWordLevelOffsets) {
      const words: Array<{ startSec: number; text: string; isSoundEffect: boolean }> = [];
      for (const ev of rawEvents) {
        for (const seg of ev.segs) {
          const rawText = (seg.utf8 ?? "").replace(/\r?\n/g, " ").trim();
          if (!rawText) continue;
          const offsetMs =
            typeof seg.tOffsetMs === "number" && Number.isFinite(seg.tOffsetMs)
              ? Math.max(0, seg.tOffsetMs)
              : 0;
          const startSec = (ev.tStartMs + offsetMs) / 1000;
          const isSoundEffect = /^\[[^\]]+\]$/.test(rawText);
          words.push({ startSec, text: rawText, isSoundEffect });
        }
      }
      words.sort((a, b) => a.startSec - b.startSec);

      const cues: RawTranscriptCue[] = [];
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        if (w.isSoundEffect) continue;
        const next = words[i + 1];
        const gapToNext = next ? next.startSec - w.startSec : 0.45;
        // Real speech words rarely exceed 0.65s; if next word is > 0.85s away, preserve the pause gap.
        const duration =
          gapToNext > 0 && gapToNext <= 0.85
            ? Math.max(0.12, gapToNext)
            : 0.48;
        cues.push({
          start: Math.round(w.startSec * 1000) / 1000,
          duration: Math.round(duration * 1000) / 1000,
          text: w.text,
        });
      }
      return cues;
    }

    // Manual caption track (line-level): clamp end against next event start to prevent rolling overlap
    const cues: RawTranscriptCue[] = [];
    for (let i = 0; i < rawEvents.length; i++) {
      const ev = rawEvents[i];
      const text = ev.segs
        .map((s) => s.utf8 ?? "")
        .join("")
        .replace(/\r?\n/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!text) continue;
      const startSec = ev.tStartMs / 1000;
      const rawEndSec =
        typeof ev.dDurationMs === "number" && ev.dDurationMs > 0
          ? (ev.tStartMs + ev.dDurationMs) / 1000
          : startSec + 2.5;
      const nextStartSec = rawEvents[i + 1] ? rawEvents[i + 1].tStartMs / 1000 : null;
      const clampedEnd =
        nextStartSec !== null && nextStartSec > startSec + 0.2
          ? Math.min(rawEndSec, nextStartSec)
          : rawEndSec;
      cues.push({
        start: Math.round(startSec * 1000) / 1000,
        duration: Math.round(Math.max(0.25, clampedEnd - startSec) * 1000) / 1000,
        text,
      });
    }
    return cues;
  } catch {
    return [];
  }
}

function normAlignWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9']/g, "");
}

/**
 * Dual-track alignment: snaps clean manual-caption sentences onto exact millisecond
 * word timestamps from YouTube's ASR track, combining human punctuation/spelling with
 * sub-100ms speech timing at 0 API cost.
 */
export function alignCuesWithAsrWords(
  cues: DictationCue[],
  asrWordCues: RawTranscriptCue[]
): DictationCue[] {
  if (cues.length === 0 || asrWordCues.length === 0) return cues;

  // Flatten ASR cues into individual normalized word slots
  const asrWords: Array<{ norm: string; start: number; end: number }> = [];
  for (const cue of asrWordCues) {
    const parts = cue.text.split(/\s+/).filter(Boolean);
    if (parts.length === 0) continue;
    const step = cue.duration / parts.length;
    for (let i = 0; i < parts.length; i++) {
      const norm = normAlignWord(parts[i]);
      if (!norm) continue;
      const start = cue.start + i * step;
      const end = start + Math.max(0.12, step);
      asrWords.push({ norm, start, end });
    }
  }
  if (asrWords.length === 0) return cues;

  const aligned: DictationCue[] = [];
  let cursor = 0;

  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const sentTokens = cue.text
      .split(/\s+/)
      .map(normAlignWord)
      .filter(Boolean);

    if (sentTokens.length === 0) {
      aligned.push({ ...cue, index: i });
      continue;
    }

    const windowMin = Math.max(0, cue.start - 2.5);
    const windowMax = cue.end + 2.5;

    // Advance cursor close to windowMin
    while (cursor < asrWords.length && asrWords[cursor].end < windowMin - 1.0) {
      cursor++;
    }

    // 1. Find best start anchor (prefer 2-word match [w0, w1], fallback to 1-word match w0)
    let startIdx = -1;
    let bestStartDist = Number.POSITIVE_INFINITY;
    const w0 = sentTokens[0];
    const w1 = sentTokens[1] ?? null;

    for (let j = cursor; j < asrWords.length; j++) {
      const aw = asrWords[j];
      if (aw.start > cue.end + 1.2) break;
      if (aw.start < windowMin) continue;

      if (w1 && j + 1 < asrWords.length && aw.norm === w0 && asrWords[j + 1].norm === w1) {
        const dist = Math.abs(aw.start - cue.start);
        if (dist < bestStartDist) {
          bestStartDist = dist;
          startIdx = j;
        }
      }
    }
    if (startIdx === -1) {
      for (let j = cursor; j < asrWords.length; j++) {
        const aw = asrWords[j];
        if (aw.start > cue.start + 1.8) break;
        if (aw.start < windowMin) continue;
        if (aw.norm === w0) {
          const dist = Math.abs(aw.start - cue.start);
          if (dist < bestStartDist) {
            bestStartDist = dist;
            startIdx = j;
          }
        }
      }
    }

    // 2. Find best end anchor (prefer 2-word match [w_{n-2}, w_{n-1}], fallback to 1-word w_{n-1})
    const searchEndFrom = startIdx !== -1 ? startIdx : cursor;
    let endIdx = -1;
    let bestEndDist = Number.POSITIVE_INFINITY;
    const wLast = sentTokens[sentTokens.length - 1];
    const wPrev = sentTokens.length >= 2 ? sentTokens[sentTokens.length - 2] : null;

    for (let j = searchEndFrom; j < asrWords.length; j++) {
      const aw = asrWords[j];
      if (aw.start > windowMax) break;

      if (wPrev && j > searchEndFrom && asrWords[j - 1].norm === wPrev && aw.norm === wLast) {
        const dist = Math.abs(aw.end - cue.end);
        if (dist < bestEndDist) {
          bestEndDist = dist;
          endIdx = j;
        }
      }
    }
    if (endIdx === -1) {
      for (let j = searchEndFrom; j < asrWords.length; j++) {
        const aw = asrWords[j];
        if (aw.start > windowMax) break;
        if (aw.norm === wLast && aw.end >= (startIdx !== -1 ? asrWords[startIdx].start + 0.3 : cue.start + 0.3)) {
          const dist = Math.abs(aw.end - cue.end);
          if (dist < bestEndDist) {
            bestEndDist = dist;
            endIdx = j;
          }
        }
      }
    }

    let nextStart = startIdx !== -1 ? asrWords[startIdx].start : cue.start;
    let nextEnd = endIdx !== -1 ? asrWords[endIdx].end : cue.end;

    // Keep boundaries monotonic and non-overlapping with previous sentence
    if (aligned.length > 0) {
      const prev = aligned[aligned.length - 1];
      if (nextStart < prev.end) {
        nextStart = Math.max(nextStart, prev.end);
      }
    }
    if (nextEnd < nextStart + 0.5) {
      nextEnd = Math.max(cue.end, nextStart + 0.6);
    }

    const roundedStart = Math.round(nextStart * 100) / 100;
    const roundedEnd = Math.round(nextEnd * 100) / 100;
    aligned.push({
      index: i,
      start: roundedStart,
      end: roundedEnd,
      duration: Math.round((roundedEnd - roundedStart) * 100) / 100,
      text: cue.text,
    });

    if (endIdx !== -1) {
      cursor = Math.max(cursor, endIdx + 1);
    } else if (startIdx !== -1) {
      cursor = Math.max(cursor, startIdx + 1);
    }
  }

  return aligned;
}

export interface DictationCue {
  index: number;
  /** Start time in seconds. */
  start: number;
  /** End time in seconds. */
  end: number;
  /** Duration in seconds. */
  duration: number;
  text: string;
}

export interface DictationProgressData {
  videoId: string;
  videoTitle?: string;
  channelName?: string;
  currentIndex: number;
  completedIndices: number[];
  /** Map from stringified sentence index ("0", "1", ...) -> user note. */
  notes: Record<string, string>;
  updatedAt: string;
  /** Optimistic revision counter incremented on each merged server save (MASTER-022). */
  revision?: number;
}

export const YOUTUBE_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extracts an 11-character YouTube video ID from any standard YouTube URL
 * (`watch?v=`, `youtu.be/`, `/shorts/`, `/embed/`, `/live/`) or raw video ID.
 */
export function extractYouTubeVideoId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (YOUTUBE_VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let candidateUrl = trimmed;
  if (!/^https?:\/\//i.test(candidateUrl)) {
    candidateUrl = `https://${candidateUrl}`;
  }

  try {
    const parsed = new URL(candidateUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");

    if (host === "youtu.be") {
      const seg = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
      return YOUTUBE_VIDEO_ID_REGEX.test(seg) ? seg : null;
    }

    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      const vParam = parsed.searchParams.get("v") ?? "";
      if (YOUTUBE_VIDEO_ID_REGEX.test(vParam)) return vParam;

      const parts = parsed.pathname.split("/").filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === "shorts" ||
          parts[0] === "embed" ||
          parts[0] === "live" ||
          parts[0] === "v")
      ) {
        return YOUTUBE_VIDEO_ID_REGEX.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function buildYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    });
}

function extractXmlTag(block: string, tagName: string): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = block.match(
    new RegExp(`<${escaped}[^>]*>([\\s\\S]*?)<\\/${escaped}>`, "i")
  );
  return match ? decodeHtmlEntities(match[1].trim()) : "";
}

/**
 * Parses YouTube's public Atom RSS feed (`https://www.youtube.com/feeds/videos.xml?channel_id=...`).
 */
export function parseYouTubeRssXml(
  xml: string,
  channel: Pick<DictationChannelConfig, "id" | "slug" | "name">
): YouTubeFeedVideo[] {
  if (!xml) return [];
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) ?? [];
  const videos: YouTubeFeedVideo[] = [];

  for (const entry of entries) {
    const videoId = extractXmlTag(entry, "yt:videoId");
    if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) continue;

    const title = extractXmlTag(entry, "title") || "Untitled video";
    const publishedAt =
      extractXmlTag(entry, "published") ||
      extractXmlTag(entry, "updated") ||
      new Date().toISOString();
    const authorName = extractXmlTag(entry, "name") || channel.name;
    const thumbMatch = entry.match(/<media:thumbnail[^>]+url="([^"]+)"/i);
    const thumbnail = thumbMatch?.[1]
      ? decodeHtmlEntities(thumbMatch[1])
      : buildYouTubeThumbnailUrl(videoId);

    videos.push({
      videoId,
      title,
      thumbnail,
      publishedAt,
      channelName: authorName || channel.name,
      channelId: channel.id,
      channelSlug: channel.slug,
    });
  }

  return videos;
}

const PRESERVED_ACRONYMS = new Set([
  "I",
  "US",
  "USA",
  "UK",
  "UN",
  "EU",
  "NATO",
  "GDP",
  "CPI",
  "PPI",
  "CEO",
  "CFO",
  "CTO",
  "COO",
  "AI",
  "IPO",
  "ETF",
  "FED",
  "IMF",
  "WHO",
  "CDC",
  "FDA",
  "FBI",
  "CIA",
  "DOJ",
  "SEC",
  "FTC",
  "IRS",
  "NASA",
  "OPEC",
  "CNN",
  "CNBC",
  "BBC",
  "NYT",
  "WSJ",
  "NYSE",
  "S&P",
  "TV",
  "EV",
  "EVs",
  "UK",
  "UAE",
  "G7",
  "G20",
  "COVID",
  "Q1",
  "Q2",
  "Q3",
  "Q4",
  "AM",
  "PM",
  "ET",
  "EST",
  "EDT",
  "GMT",
  "UTC",
]);

const PROPER_NOUN_FIXES: Record<string, string> = {
  "u.s.": "U.S.",
  "u.s.a.": "U.S.A.",
  "u.k.": "U.K.",
  "u.n.": "U.N.",
  "i'm": "I'm",
  "i've": "I've",
  "i'll": "I'll",
  "i'd": "I'd",
  "mr.": "Mr.",
  "mrs.": "Mrs.",
  "ms.": "Ms.",
  "dr.": "Dr.",
  "january": "January",
  "february": "February",
  "march": "March",
  "april": "April",
  "june": "June",
  "july": "July",
  "august": "August",
  "september": "September",
  "october": "October",
  "november": "November",
  "december": "December",
  "monday": "Monday",
  "tuesday": "Tuesday",
  "wednesday": "Wednesday",
  "thursday": "Thursday",
  "friday": "Friday",
  "saturday": "Saturday",
  "sunday": "Sunday",
  "america": "America",
  "american": "American",
  "washington": "Washington",
  "china": "China",
  "chinese": "Chinese",
  "europe": "Europe",
  "european": "European",
  "russia": "Russia",
  "russian": "Russian",
  "ukraine": "Ukraine",
  "britain": "Britain",
  "british": "British",
  "japan": "Japan",
  "india": "India",
  "english": "English",
};

/**
 * Checks whether a string is predominantly ALL CAPS (typical of CNN/CNBC broadcast captions).
 */
export function isMostlyAllCaps(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length < 12) return false;
  const upperCount = (letters.match(/[A-Z]/g) ?? []).length;
  return upperCount / letters.length >= 0.78;
}

/**
 * Converts ALL-CAPS broadcast captions into natural sentence case while keeping
 * acronyms (US, GDP, CEO, AI, CNN, CNBC...) and pronoun "I" capitalized.
 */
export function normalizeAllCapsText(text: string, force = false): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  if (!force && !isMostlyAllCaps(cleaned)) return cleaned;

  const lower = cleaned.toLowerCase();

  // Restore acronyms & common proper nouns token-by-token
  const restored = lower.replace(/[a-z0-9'.&-]+/gi, (token) => {
    if (PROPER_NOUN_FIXES[token]) {
      return PROPER_NOUN_FIXES[token];
    }
    const trailingDot = token.endsWith(".") && !token.slice(0, -1).includes(".");
    const core = trailingDot ? token.slice(0, -1) : token;
    const suffix = trailingDot ? "." : "";

    if (PROPER_NOUN_FIXES[core]) {
      return `${PROPER_NOUN_FIXES[core]}${suffix}`;
    }
    const upper = core.toUpperCase();
    if (PRESERVED_ACRONYMS.has(upper)) {
      return `${upper}${suffix}`;
    }
    // Preserve possessive acronyms like "CEO's", "US's"
    const possMatch = core.match(/^([a-z0-9]+)'s$/i);
    if (possMatch && PRESERVED_ACRONYMS.has(possMatch[1].toUpperCase())) {
      return `${possMatch[1].toUpperCase()}'s${suffix}`;
    }
    return token;
  });

  // Capitalize first letter of string and after sentence-ending punctuation (. ? !)
  return restored.replace(/(^|[.!?]\s+)(["'“‘(]?)([a-z])/g, (_, prefix: string, quote: string, ch: string) => {
    return `${prefix}${quote}${ch.toUpperCase()}`;
  });
}

function cleanCueFragment(raw: string): string {
  return decodeHtmlEntities(raw)
    .replace(/<[^>]+>/g, " ") // strip HTML/caption tags like <c> or <i>
    .replace(/\[(?:music|applause|laughter|cheering|inaudible|crosstalk|__+)\]/gi, " ")
    .replace(/>>+/g, " ")
    .replace(/\r?\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface MergeCueOptions {
  /** Minimum target duration before splitting at sentence punctuation (default: 4s). */
  minSentenceDurationSec?: number;
  /** Target chunk duration when punctuation is missing (default: 8.5s). */
  targetDurationSec?: number;
  /** Hard maximum duration per merged dictation sentence (default: 12s). */
  maxDurationSec?: number;
  /** Maximum word count per merged sentence (default: 26). */
  maxWords?: number;
  /** Silence gap in seconds that forces a sentence break (default: 1.8s). */
  gapBreakSec?: number;
  /** Optional title/description context used to repair phonetic ASR proper-noun typos. */
  contextText?: string;
}

const DANGLING_END_WORDS = new Set([
  "a",
  "an",
  "the",
  "to",
  "of",
  "in",
  "on",
  "at",
  "for",
  "with",
  "from",
  "by",
  "as",
  "and",
  "but",
  "or",
  "so",
  "that",
  "this",
  "these",
  "those",
  "my",
  "our",
  "your",
  "his",
  "her",
  "their",
  "its",
  "into",
  "about",
  "over",
  "under",
  "because",
  "if",
  "when",
  "while",
]);

const CAPTION_PROPER_NOUN_REPAIRS: ReadonlyArray<{
  canonical: string;
  canonicalPattern: RegExp;
  asrMisspellingPattern: RegExp;
}> = [
  {
    canonical: "Evie",
    canonicalPattern: /\bEvie\b/i,
    asrMisspellingPattern: /\bEevee\b/gi,
  },
];

/**
 * Returns true when a caption chunk has no ending punctuation and ends on an
 * article/preposition/conjunction that cannot naturally conclude a sentence.
 */
export function endsWithDanglingWord(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || /[.!?,;:]["'”’)\]]*$/.test(trimmed)) return false;
  const tokens = trimmed.split(/\s+/);
  const last = tokens[tokens.length - 1]
    ?.replace(/^["'“‘(\[]+|["'”’)\]]+$/g, "")
    .toLowerCase();
  return Boolean(last && DANGLING_END_WORDS.has(last));
}

/**
 * Repairs known auto-caption phonetic proper-noun errors (e.g. `Eevee` -> `Evie`)
 * strictly when the surrounding video title/description confirms the canonical name.
 */
export function repairCaptionProperNouns(text: string, contextText?: string): string {
  if (!text || !contextText) return text;
  let repaired = text;
  for (const rule of CAPTION_PROPER_NOUN_REPAIRS) {
    if (rule.canonicalPattern.test(contextText)) {
      repaired = repaired.replace(rule.asrMisspellingPattern, rule.canonical);
    }
  }
  return repaired;
}

const SENTENCE_ABBREVIATIONS = new Set([
  "mr",
  "mrs",
  "ms",
  "dr",
  "prof",
  "sr",
  "jr",
  "st",
  "vs",
  "etc",
  "inc",
  "ltd",
  "corp",
  "co",
  "gov",
  "sen",
  "rep",
  "gen",
  "col",
  "lt",
  "sgt",
  "capt",
  "jan",
  "feb",
  "mar",
  "apr",
  "jun",
  "jul",
  "aug",
  "sep",
  "sept",
  "oct",
  "nov",
  "dec",
  "no",
  "fig",
  "est",
  "approx",
  "u.s",
  "u.k",
  "u.n",
  "u.s.a",
  "e.g",
  "i.e",
  "a.m",
  "p.m",
]);

function isAbbreviationBeforePeriod(text: string, periodIdx: number): boolean {
  const before = text.slice(0, periodIdx);
  // Decimal numbers like 86.2 or 3.5%
  if (/\d$/.test(before) && /^\d/.test(text.slice(periodIdx + 1))) {
    return true;
  }
  // Multi-dot acronyms like U.S. / U.K. / a.m. / e.g.
  if (/(?:^|[\s("“‘])(?:[A-Za-z]\.){1,4}[A-Za-z]$/.test(before)) {
    return true;
  }
  const wordMatch = before.match(/([A-Za-z.]+)$/);
  if (!wordMatch) return false;
  const token = wordMatch[1].toLowerCase().replace(/^\.+/, "");
  if (token.length === 1 && /^[a-z]$/.test(token)) {
    // Single-letter middle initial like "J. Smith" unless standalone "I"
    return token !== "i";
  }
  return SENTENCE_ABBREVIATIONS.has(token);
}

/**
 * Splits text at true sentence boundaries (`.`, `?`, `!`) while preserving
 * abbreviations (`U.S.`, `Mr.`, `Dr.`, `a.m.`) and decimals (`86.2`).
 */
export function splitTextIntoSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];

  const sentences: string[] = [];
  let start = 0;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch !== "." && ch !== "?" && ch !== "!") continue;

    // Skip ellipsis ("..." or "..")
    if (ch === "." && (cleaned[i + 1] === "." || cleaned[i - 1] === ".")) {
      continue;
    }
    if (ch === "." && isAbbreviationBeforePeriod(cleaned, i)) {
      continue;
    }

    // Consume optional closing quotes/brackets immediately after punctuation
    let end = i + 1;
    while (end < cleaned.length && /["'”’)\]]/.test(cleaned[end])) {
      end++;
    }

    // Must be end-of-string or followed by whitespace
    if (end < cleaned.length && !/\s/.test(cleaned[end])) {
      continue;
    }

    const piece = cleaned.slice(start, end).trim();
    if (piece) sentences.push(piece);
    start = end;
    while (start < cleaned.length && /\s/.test(cleaned[start])) {
      start++;
    }
    i = start - 1;
  }

  if (start < cleaned.length) {
    const tail = cleaned.slice(start).trim();
    if (tail) sentences.push(tail);
  }

  return sentences.length > 0 ? sentences : [cleaned];
}

function splitRawCueBySentencePunctuation(cue: RawTranscriptCue): RawTranscriptCue[] {
  const parts = splitTextIntoSentences(cue.text);
  if (parts.length <= 1) return [cue];

  const weights = parts.map((p) => Math.max(1, p.replace(/\s+/g, "").length));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const out: RawTranscriptCue[] = [];
  let cursor = cue.start;

  for (let i = 0; i < parts.length; i++) {
    const frac = weights[i] / totalWeight;
    const isLast = i === parts.length - 1;
    const dur = isLast
      ? Math.max(0.35, cue.start + cue.duration - cursor)
      : Math.max(0.35, cue.duration * frac);
    out.push({
      start: Math.round(cursor * 100) / 100,
      duration: Math.round(dur * 100) / 100,
      text: parts[i],
    });
    cursor += dur;
  }

  return out;
}

/**
 * Splits an overly long single sentence (> maxWords or > maxDuration) cleanly at a
 * natural clause boundary (comma, semicolon, em-dash, or coordinating conjunction)
 * with proportional timestamps so dictation sentences stay crisp and bite-sized.
 */
function splitLongSentenceCue(
  cue: DictationCue,
  maxWords: number,
  maxDuration: number
): DictationCue[] {
  const words = cue.text.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords && cue.duration <= maxDuration + 1.5) {
    return [cue];
  }
  if (words.length < 12) return [cue];

  // Try splitting near the middle at a comma / semicolon / em-dash first
  const targetChar = cue.text.length / 2;
  let bestSplitIdx = -1;
  let bestDist = Number.POSITIVE_INFINITY;

  const clauseRegex = /[,;—–]\s+/g;
  let m: RegExpExecArray | null;
  while ((m = clauseRegex.exec(cue.text)) !== null) {
    const splitPos = m.index + m[0].length;
    const leftWords = cue.text.slice(0, splitPos).trim().split(/\s+/).filter(Boolean).length;
    const rightWords = cue.text.slice(splitPos).trim().split(/\s+/).filter(Boolean).length;
    if (leftWords < 5 || rightWords < 5) continue;
    const dist = Math.abs(splitPos - targetChar);
    if (dist < bestDist) {
      bestDist = dist;
      bestSplitIdx = splitPos;
    }
  }

  // Fallback: split before a major conjunction (and / but / because / which / while / so / when)
  if (bestSplitIdx === -1 && words.length > maxWords + 2) {
    const conjRegex = /\s+(?=(?:and|but|because|which|while|although|so|when|where|that)\b)/gi;
    while ((m = conjRegex.exec(cue.text)) !== null) {
      const splitPos = m.index + 1;
      const leftText = cue.text.slice(0, splitPos).trim();
      const rightText = cue.text.slice(splitPos).trim();
      const leftWords = leftText.split(/\s+/).filter(Boolean).length;
      const rightWords = rightText.split(/\s+/).filter(Boolean).length;
      if (leftWords < 6 || rightWords < 6 || endsWithDanglingWord(leftText)) continue;
      const dist = Math.abs(splitPos - targetChar);
      if (dist < bestDist) {
        bestDist = dist;
        bestSplitIdx = splitPos;
      }
    }
  }

  if (bestSplitIdx === -1) return [cue];

  const leftText = cue.text.slice(0, bestSplitIdx).trim();
  const rightText = cue.text.slice(bestSplitIdx).trim();
  if (!leftText || !rightText) return [cue];

  const leftWeight = Math.max(1, leftText.replace(/\s+/g, "").length);
  const rightWeight = Math.max(1, rightText.replace(/\s+/g, "").length);
  const ratio = leftWeight / (leftWeight + rightWeight);
  const splitTime = Math.round((cue.start + cue.duration * ratio) * 100) / 100;

  const leftCue: DictationCue = {
    index: cue.index,
    start: cue.start,
    end: Math.max(cue.start + 0.8, splitTime),
    duration: Math.round(Math.max(0.8, splitTime - cue.start) * 100) / 100,
    text: leftText,
  };
  const rightCue: DictationCue = {
    index: cue.index + 1,
    start: leftCue.end,
    end: Math.max(leftCue.end + 0.8, cue.end),
    duration: Math.round(Math.max(0.8, cue.end - leftCue.end) * 100) / 100,
    text: rightText,
  };

  return [
    ...splitLongSentenceCue(leftCue, maxWords, maxDuration),
    ...splitLongSentenceCue(rightCue, maxWords, maxDuration),
  ];
}

/**
 * Repairs pre-split dictation cues (for example cached or stored video transcripts)
 * that either:
 * 1) cut off mid-sentence (like `"reducing herd"` | `"sizes. According to..."` or `"buy a"` | `"new umbrella"`), OR
 * 2) cram multiple complete sentences into a single long 9–15s block,
 * turning them into crisp, natural sentence-by-sentence dictation cues while keeping
 * Vietnamese translations aligned and repairing context-confirmed proper-noun typos.
 */
export function repairDanglingDictationCues(
  cues: DictationCue[],
  translations: Record<number, string> = {},
  contextText?: string
): { cues: DictationCue[]; translations: Record<number, string> } {
  if (cues.length === 0) return { cues: [], translations: {} };

  const hasAnyTranslations = Object.values(translations).some((v) =>
    Boolean(v && v.trim())
  );

  // Fast-path when cues carry per-cue Vietnamese translations: preserve exact alignment
  // while repairing dangling article/preposition breaks and proper-noun typos.
  if (hasAnyTranslations) {
    const nextCues: DictationCue[] = [];
    const nextTranslations: Record<number, string> = {};

    for (let i = 0; i < cues.length; i++) {
      const current = cues[i];
      const start = current.start;
      let end = current.end;
      let text = repairCaptionProperNouns(current.text.trim(), contextText);
      const viParts: string[] = [];
      const currentVi = translations[current.index] ?? translations[i];
      if (currentVi?.trim()) viParts.push(currentVi.trim());

      while (i + 1 < cues.length && endsWithDanglingWord(text)) {
        const next = cues[i + 1];
        const nextText = repairCaptionProperNouns(next.text.trim(), contextText);
        const gap = next.start - end;
        const mergedDuration = Math.max(end, next.end) - start;
        const mergedWords =
          text.split(/\s+/).filter(Boolean).length +
          nextText.split(/\s+/).filter(Boolean).length;

        if (gap > 1.2 || mergedDuration > 16.0 || mergedWords > 32) {
          break;
        }

        text = `${text} ${nextText}`.replace(/\s+([.,!?;:])/g, "$1").trim();
        end = Math.max(end, next.end);
        const nextVi = translations[next.index] ?? translations[i + 1];
        if (nextVi?.trim()) viParts.push(nextVi.trim());
        i++;
      }

      const idx = nextCues.length;
      const roundedStart = Math.round(start * 100) / 100;
      const roundedEnd = Math.round(Math.max(end, roundedStart + 1.0) * 100) / 100;
      nextCues.push({
        index: idx,
        start: roundedStart,
        end: roundedEnd,
        duration: Math.round((roundedEnd - roundedStart) * 100) / 100,
        text,
      });
      if (viParts.length > 0) {
        nextTranslations[idx] = viParts.join(" ");
      }
    }

    return { cues: nextCues, translations: nextTranslations };
  }

  // Re-segment stored untranslated video cues (e.g. CNBC/CNN learn_videos) into
  // clean, short sentence-by-sentence cues matching IELTS Listening dictation rhythm.
  const rawCues: RawTranscriptCue[] = cues.map((c) => ({
    start: c.start,
    duration: Math.max(0.4, c.end - c.start),
    text: c.text,
  }));
  const resegmented = mergeTranscriptCues(rawCues, { contextText });
  return { cues: resegmented, translations: {} };
}

/**
 * Normalizes and segments YouTube captions into crisp, natural sentence-by-sentence
 * dictation cues (typically 2–8s, 6–18 words each) similar to IELTS Listening dictation:
 * - Splits mid-cue sentence boundaries (`. ? !`) with proportional timestamps
 * - Rejoins incomplete fragments split across caption lines (`reducing herd` + `sizes.`)
 * - Splits overly long single sentences cleanly at clause boundaries (`,` / `;` / conjunctions)
 */
export function mergeTranscriptCues(
  rawCues: RawTranscriptCue[],
  options: MergeCueOptions = {}
): DictationCue[] {
  const minSentenceDuration = options.minSentenceDurationSec ?? 0.9;
  const targetDuration = options.targetDurationSec ?? 6.0;
  const maxDuration = options.maxDurationSec ?? 9.5;
  const maxWords = options.maxWords ?? 18;
  const gapBreak = options.gapBreakSec ?? 1.6;
  const contextText = options.contextText;
  const danglingMaxDuration = maxDuration + 4.5;
  const danglingMaxWords = maxWords + 8;

  // 1. Clean raw fragments, drop sound-effect-only entries, and split mid-cue `. ? !`
  const cleaned: RawTranscriptCue[] = [];
  for (const cue of rawCues) {
    const text = cleanCueFragment(cue.text);
    if (!text) continue;
    const start = Number.isFinite(cue.start) ? Math.max(0, cue.start) : 0;
    const duration =
      Number.isFinite(cue.duration) && cue.duration > 0 ? cue.duration : 2.5;
    cleaned.push(...splitRawCueBySentencePunctuation({ start, duration, text }));
  }

  if (cleaned.length === 0) return [];

  // Detect if the overall transcript is ALL CAPS (e.g. CNN/CNBC broadcast CC)
  const fullSample = cleaned.map((c) => c.text).join(" ");
  const transcriptIsAllCaps = isMostlyAllCaps(fullSample);

  // 2. Re-join sentence fragments and flush promptly at each complete sentence
  const merged: DictationCue[] = [];
  let bufStart = cleaned[0].start;
  let bufEnd = cleaned[0].start + cleaned[0].duration;
  let bufParts: string[] = [];
  let bufWordCount = 0;

  const flush = () => {
    const joined = bufParts.join(" ").replace(/\s+([.,!?;:])/g, "$1").trim();
    if (!joined) {
      bufParts = [];
      bufWordCount = 0;
      return;
    }
    const normalized = repairCaptionProperNouns(
      normalizeAllCapsText(joined, transcriptIsAllCaps),
      contextText
    );
    const start = Math.round(bufStart * 100) / 100;
    const end = Math.round(Math.max(bufEnd, bufStart + 0.8) * 100) / 100;
    const baseCue: DictationCue = {
      index: merged.length,
      start,
      end,
      duration: Math.round((end - start) * 100) / 100,
      text: normalized,
    };
    const splitPieces = splitLongSentenceCue(baseCue, maxWords, maxDuration);
    merged.push(...splitPieces);
    bufParts = [];
    bufWordCount = 0;
  };

  for (let i = 0; i < cleaned.length; i++) {
    const cue = cleaned[i];
    const cueEnd = cue.start + cue.duration;
    const cueWords = cue.text.split(/\s+/).filter(Boolean).length;

    if (bufParts.length === 0) {
      bufStart = cue.start;
      bufEnd = cueEnd;
      bufParts.push(cue.text);
      bufWordCount = cueWords;
    } else {
      const gap = cue.start - bufEnd;
      const projectedDuration = cueEnd - bufStart;
      const projectedWords = bufWordCount + cueWords;
      const prevPiece = bufParts[bufParts.length - 1] ?? "";
      const prevEndedSentence = /[.!?]["'”’)]*$/.test(prevPiece);
      const bufEndsDangling = endsWithDanglingWord(prevPiece);

      // Allow short sentence-completing tails (e.g. "sizes." or "feel new.") to finish
      // the current sentence instead of starting a new cue with a stray tail word.
      const isShortSentenceCompletionTail =
        !prevEndedSentence &&
        /[.!?]["'”’)]*$/.test(cue.text) &&
        cueWords <= 7 &&
        gap < 1.2 &&
        projectedDuration <= danglingMaxDuration &&
        projectedWords <= danglingMaxWords;

      const allowDanglingExtension =
        (bufEndsDangling || isShortSentenceCompletionTail) &&
        gap < 1.2 &&
        projectedDuration <= danglingMaxDuration &&
        projectedWords <= danglingMaxWords;

      // Flush BEFORE adding if there's a noticeable pause (shorter pause threshold after a completed sentence)
      // or adding exceeds hard limits
      if (
        gap >= gapBreak ||
        (prevEndedSentence && gap >= 0.65) ||
        (!allowDanglingExtension &&
          (projectedDuration > maxDuration || projectedWords > maxWords))
      ) {
        flush();
        bufStart = cue.start;
        bufEnd = cueEnd;
        bufParts.push(cue.text);
        bufWordCount = cueWords;
      } else {
        bufEnd = Math.max(bufEnd, cueEnd);
        bufParts.push(cue.text);
        bufWordCount = projectedWords;
      }
    }

    const currentDuration = bufEnd - bufStart;
    const endsWithSentencePunct = /[.!?]["'”’)]*$/.test(cue.text);
    const endsWithClausePunct = /[,;:]["'”’)]*$/.test(cue.text);
    const nextCue = cleaned[i + 1];
    const nextCueWords = nextCue
      ? nextCue.text.split(/\s+/).filter(Boolean).length
      : 0;
    const nextCompletesSentenceSoon =
      !endsWithSentencePunct &&
      Boolean(nextCue) &&
      /[.!?]["'”’)]*$/.test(nextCue.text) &&
      nextCueWords <= 7 &&
      nextCue.start - bufEnd < 1.2 &&
      nextCue.start + nextCue.duration - bufStart <= danglingMaxDuration &&
      bufWordCount + nextCueWords <= danglingMaxWords;

    const shouldDeferDanglingFlush =
      !endsWithSentencePunct &&
      !endsWithClausePunct &&
      Boolean(nextCue) &&
      (endsWithDanglingWord(cue.text) || nextCompletesSentenceSoon) &&
      nextCue.start - bufEnd < 1.2 &&
      nextCue.start + nextCue.duration - bufStart <= danglingMaxDuration &&
      bufWordCount + nextCueWords <= danglingMaxWords;

    if (
      (endsWithSentencePunct && (currentDuration >= minSentenceDuration || bufWordCount >= 3)) ||
      (endsWithClausePunct && (currentDuration >= targetDuration || bufWordCount >= 12)) ||
      (!shouldDeferDanglingFlush &&
        (currentDuration >= maxDuration || bufWordCount >= maxWords))
    ) {
      flush();
    }
  }

  flush();

  // Ensure indices are sequential
  return merged.map((cue, idx) => ({
    ...cue,
    index: idx,
  }));
}

function parseTimestampToSeconds(raw: string): number | null {
  const normalized = raw.trim().replace(",", ".");
  const parts = normalized.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return null;
}

/**
 * Parses manually pasted transcripts in SRT, WebVTT, YouTube copy-paste timestamp format,
 * or plain text paragraphs as a fallback when YouTube blocks server-side caption fetching.
 */
export function parseManualTranscript(rawInput: string): DictationCue[] {
  const input = rawInput.replace(/^\uFEFF/, "").trim();
  if (!input) return [];

  // 1. Try SRT / WebVTT blocks (`HH:MM:SS,mmm --> HH:MM:SS,mmm` or `MM:SS.mmm --> MM:SS.mmm`)
  const timeRangeRegex =
    /(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)/;

  if (timeRangeRegex.test(input)) {
    const blocks = input.split(/\r?\n\s*\r?\n/);
    const rawCues: RawTranscriptCue[] = [];
    for (const block of blocks) {
      const lines = block
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const tsIdx = lines.findIndex((l) => timeRangeRegex.test(l));
      if (tsIdx === -1) continue;
      const match = lines[tsIdx].match(timeRangeRegex);
      if (!match) continue;
      const start = parseTimestampToSeconds(match[1]);
      const end = parseTimestampToSeconds(match[2]);
      if (start === null || end === null) continue;
      const text = lines.slice(tsIdx + 1).join(" ").trim();
      if (!text) continue;
      rawCues.push({
        start,
        duration: Math.max(0.8, end - start),
        text,
      });
    }
    if (rawCues.length > 0) {
      return mergeTranscriptCues(rawCues);
    }
  }

  // 2. Try YouTube copy-paste transcript (`0:01\nText...` or `0:01 Text...`)
  const lines = input
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const tsLineRegex = /^(\d{1,2}:\d{2}(?::\d{2})?)(?:\s+(.*))?$/;
  const tsEntries: Array<{ start: number; text: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(tsLineRegex);
    if (!m) continue;
    const start = parseTimestampToSeconds(m[1]);
    if (start === null) continue;
    let text = (m[2] ?? "").trim();
    if (!text && i + 1 < lines.length && !tsLineRegex.test(lines[i + 1])) {
      text = lines[i + 1];
      i += 1;
    }
    if (text) {
      tsEntries.push({ start, text });
    }
  }

  if (tsEntries.length >= 2) {
    const rawCues: RawTranscriptCue[] = tsEntries.map((item, idx) => {
      const next = tsEntries[idx + 1];
      const dur = next ? Math.max(1.2, Math.min(12, next.start - item.start)) : 5;
      return { start: item.start, duration: dur, text: item.text };
    });
    return mergeTranscriptCues(rawCues);
  }

  // 3. Plain text fallback: split into sentences with estimated timestamps (~2.4 words/sec)
  const cleanPlain = cleanCueFragment(input);
  if (!cleanPlain) return [];
  const normalized = normalizeAllCapsText(cleanPlain);
  const rawSentences = normalized
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const sentences = rawSentences.length > 0 ? rawSentences : [normalized];
  let cursor = 0;
  return sentences.map((text, index) => {
    const words = text.split(/\s+/).filter(Boolean).length;
    const duration = Math.round(Math.max(4, Math.min(12, words / 2.4)) * 10) / 10;
    const start = Math.round(cursor * 10) / 10;
    const end = Math.round((start + duration) * 10) / 10;
    cursor = end;
    return { index, start, end, duration, text };
  });
}

export interface DictationWordToken {
  word: string;
  status: "correct" | "wrong" | "missing";
  expected?: string;
}

export interface DictationEvalResult {
  isExactMatch: boolean;
  accuracyPercent: number;
  correctCount: number;
  totalExpected: number;
  tokens: DictationWordToken[];
}

export function normalizeDictationWord(word: string): string {
  return word
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "")
    .replace(/[^a-z0-9'-]/g, "");
}

/**
 * Compares user dictation input against the target sentence word-by-word,
 * ignoring case and punctuation.
 */
export function evaluateDictationInput(
  expectedSentence: string,
  userInput: string
): DictationEvalResult {
  const expectedWords = expectedSentence.trim().split(/\s+/).filter(Boolean);
  const typedWords = userInput.trim().split(/\s+/).filter(Boolean);

  const tokens: DictationWordToken[] = [];
  let correctCount = 0;
  let j = 0;

  for (let i = 0; i < expectedWords.length; i++) {
    const exp = expectedWords[i];
    const expClean = normalizeDictationWord(exp);
    const typed = typedWords[j];

    if (!expClean) {
      // Pure punctuation token (e.g. "—"), skip requirement
      continue;
    }

    if (typed && normalizeDictationWord(typed) === expClean) {
      tokens.push({ word: exp, status: "correct" });
      correctCount += 1;
      j += 1;
    } else if (
      typed &&
      typedWords[j + 1] &&
      normalizeDictationWord(typedWords[j + 1]) === expClean
    ) {
      tokens.push({ word: typed, status: "wrong" });
      tokens.push({ word: exp, status: "correct" });
      correctCount += 1;
      j += 2;
    } else if (
      typed &&
      expectedWords[i + 1] &&
      normalizeDictationWord(typed) === normalizeDictationWord(expectedWords[i + 1])
    ) {
      tokens.push({ word: exp, status: "missing" });
    } else if (typed) {
      tokens.push({ word: typed, status: "wrong", expected: exp });
      j += 1;
    } else {
      tokens.push({ word: exp, status: "missing" });
    }
  }

  while (j < typedWords.length) {
    tokens.push({ word: typedWords[j], status: "wrong" });
    j += 1;
  }

  const totalExpected = Math.max(
    1,
    expectedWords.filter((w) => Boolean(normalizeDictationWord(w))).length
  );
  const hasWrong = tokens.some((t) => t.status === "wrong" || t.status === "missing");
  const isExactMatch = !hasWrong && correctCount === totalExpected;
  const accuracyPercent = Math.round((correctCount / totalExpected) * 100);

  return {
    isExactMatch,
    accuracyPercent,
    correctCount,
    totalExpected,
    tokens,
  };
}

/**
 * Returns the next expected word to reveal when the learner clicks "Hint",
 * appending it neatly to the current input string.
 */
export function applyNextHintWord(
  expectedSentence: string,
  userInput: string
): { nextInput: string; revealedWord: string | null } {
  const expectedWords = expectedSentence.trim().split(/\s+/).filter(Boolean);
  const typedWords = userInput.trim().split(/\s+/).filter(Boolean);

  let matchedCount = 0;
  while (
    matchedCount < expectedWords.length &&
    matchedCount < typedWords.length &&
    normalizeDictationWord(typedWords[matchedCount]) ===
      normalizeDictationWord(expectedWords[matchedCount])
  ) {
    matchedCount += 1;
  }

  if (matchedCount >= expectedWords.length) {
    return { nextInput: userInput, revealedWord: null };
  }

  const nextWord = expectedWords[matchedCount];
  const prefix = expectedWords.slice(0, matchedCount);
  return {
    nextInput: [...prefix, nextWord].join(" "),
    revealedWord: nextWord,
  };
}

export function formatCueTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function buildLocalDictationStorageKey(
  videoId: string,
  ownerId?: string | null
): string {
  const cleanOwner = ownerId?.trim();
  const baseKey = `on-ielts:yt-dictation:${videoId}`;
  if (!cleanOwner) return baseKey;
  return `${baseKey}::owner:${cleanOwner}`;
}

export function readLocalDictationProgress(
  videoId: string,
  ownerId?: string | null
): DictationProgressData | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(
      buildLocalDictationStorageKey(videoId, ownerId)
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DictationProgressData>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      videoId,
      videoTitle: typeof parsed.videoTitle === "string" ? parsed.videoTitle : "",
      channelName: typeof parsed.channelName === "string" ? parsed.channelName : "",
      currentIndex:
        typeof parsed.currentIndex === "number" && Number.isFinite(parsed.currentIndex)
          ? Math.max(0, Math.floor(parsed.currentIndex))
          : 0,
      completedIndices: Array.isArray(parsed.completedIndices)
        ? parsed.completedIndices.filter(
            (n): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0
          )
        : [],
      notes:
        parsed.notes && typeof parsed.notes === "object"
          ? (parsed.notes as Record<string, string>)
          : {},
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function writeLocalDictationProgress(
  progress: DictationProgressData,
  ownerId?: string | null
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      buildLocalDictationStorageKey(progress.videoId, ownerId),
      JSON.stringify(progress)
    );
  } catch {
    // ignore quota errors
  }
}
