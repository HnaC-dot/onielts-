import "server-only";
import { logWarn } from "./logger";

const DEFAULT_GROQ_WHISPER_MODEL = "whisper-large-v3-turbo";
const GROQ_TRANSCRIPTIONS_ENDPOINT =
  "https://api.groq.com/openai/v1/audio/transcriptions";
const GROQ_WHISPER_TIMEOUT_MS = 10_000;
const MAX_CONTEXT_PROMPT_CHARS = 180;

const KNOWN_SILENCE_HALLUCINATIONS = new Set([
  "thank you",
  "thank you.",
  "thanks for watching",
  "thanks for watching.",
  "thank you for watching",
  "thank you for watching.",
  "please subscribe",
  "please subscribe.",
  "subscribe",
  "you",
  "bye",
  "bye.",
]);

export interface WhisperWordTimestamp {
  word: string;
  start: number;
  end: number;
}

export interface GroqWhisperResult {
  text: string;
  words: WhisperWordTimestamp[];
  model: string;
}

export interface AudioChunkRange {
  startSec: number;
  endSec: number;
}

export function isGroqWhisperConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

/**
 * Builds a short, natural topic hint for Whisper's `prompt` parameter so domain terms
 * (e.g. "cash", "card", "QR code", "bread", "hometown") are recognized accurately
 * even with strong non-native accents. Never includes meta-instructions.
 */
export function buildWhisperContextPrompt(questionPrompt?: string): string {
  if (!questionPrompt) return "";
  const cleaned = questionPrompt
    .replace(/\r\n/g, "\n")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\\?\*+/g, "")
    .replace(/^[•\-–—]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.slice(0, MAX_CONTEXT_PROMPT_CHARS).trim();
}

function normalizeForComparison(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Rejects empty transcripts, classic Whisper silence hallucinations ("Thank you for watching"),
 * and rare cases where Whisper echoes the question prompt verbatim on silent audio.
 */
export function isSuspiciousWhisperTranscript(
  transcript: string,
  contextPrompt?: string
): boolean {
  const trimmed = transcript.trim();
  if (!trimmed) return true;

  const lower = trimmed.toLowerCase();
  if (KNOWN_SILENCE_HALLUCINATIONS.has(lower)) return true;

  const normTranscript = normalizeForComparison(trimmed);
  const words = normTranscript ? normTranscript.split(" ") : [];
  if (words.length < 2) return true;

  if (contextPrompt) {
    const normPrompt = normalizeForComparison(contextPrompt);
    if (normPrompt.length >= 16 && normTranscript === normPrompt) {
      return true;
    }
  }

  return false;
}

/**
 * Maps a single full-audio Whisper transcription onto Azure's <=28s silence chunks
 * using word-level midpoint timestamps so every chunk receives its exact 1-to-1 ReferenceText.
 * Returns `null` if multi-chunk alignment cannot be safely computed (caller falls back cleanly).
 */
export function alignWhisperTranscriptToChunks(
  chunks: AudioChunkRange[],
  whisper: Pick<GroqWhisperResult, "text" | "words">
): string[] | null {
  if (chunks.length === 0) return null;

  const cleanText = whisper.text.replace(/\s+/g, " ").trim();
  if (!cleanText) return null;

  if (chunks.length === 1) {
    return [cleanText];
  }

  const validWords = whisper.words.filter(
    (w) =>
      typeof w.word === "string" &&
      w.word.trim().length > 0 &&
      Number.isFinite(w.start) &&
      Number.isFinite(w.end)
  );
  if (validWords.length === 0) {
    return null;
  }

  const perChunkWords: string[][] = chunks.map(() => []);
  for (const w of validWords) {
    const midpoint = (w.start + w.end) / 2;
    let targetIdx = chunks.findIndex(
      (c, idx) =>
        midpoint >= c.startSec &&
        (midpoint < c.endSec || idx === chunks.length - 1)
    );
    if (targetIdx === -1) {
      targetIdx = midpoint < chunks[0].startSec ? 0 : chunks.length - 1;
    }
    perChunkWords[targetIdx].push(w.word.trim());
  }

  const aligned = perChunkWords.map((arr) =>
    arr.join(" ").replace(/\s+/g, " ").trim()
  );

  // At least one chunk must carry aligned reference text
  if (aligned.every((chunkText) => chunkText.length === 0)) {
    return null;
  }
  return aligned;
}

interface GroqVerboseJsonRaw {
  text?: string;
  words?: Array<{
    word?: string;
    start?: number;
    end?: number;
  }>;
}

/**
 * Pass 1 of the 2-pass Speaking pipeline:
 * Transcribes English WAV audio via Groq's `whisper-large-v3-turbo` with IELTS question
 * topic context and word timestamps.
 *
 * Always fails OPEN (returns `null` on missing key, 429 rate limit, 5xx, timeout, or
 * suspicious silence hallucination) so the caller can seamlessly fall back to Azure's
 * built-in unscripted STT without ever breaking a learner's submission.
 */
export async function transcribeWithGroqWhisper(
  wavBuffer: Buffer,
  options?: {
    questionPrompt?: string;
    signal?: AbortSignal;
    timeoutMs?: number;
  }
): Promise<GroqWhisperResult | null> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;

  const model =
    process.env.GROQ_WHISPER_MODEL?.trim() || DEFAULT_GROQ_WHISPER_MODEL;
  const contextPrompt = buildWhisperContextPrompt(options?.questionPrompt);

  const form = new FormData();
  form.set(
    "file",
    new Blob([new Uint8Array(wavBuffer)], { type: "audio/wav" }),
    "recording.wav"
  );
  form.set("model", model);
  form.set("language", "en");
  form.set("temperature", "0");
  form.set("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  if (contextPrompt) {
    form.set("prompt", contextPrompt);
  }

  const controller = new AbortController();
  const timeoutMs = Math.max(
    2_000,
    Math.min(GROQ_WHISPER_TIMEOUT_MS, options?.timeoutMs ?? GROQ_WHISPER_TIMEOUT_MS)
  );
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(GROQ_TRANSCRIPTIONS_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
      signal: options?.signal
        ? AbortSignal.any([options.signal, controller.signal])
        : controller.signal,
    });

    if (!res.ok) {
      logWarn("groq_whisper.fallback_to_azure", {
        reason: `http_${res.status}`,
        model,
      });
      return null;
    }

    const raw = (await res.json().catch(() => null)) as GroqVerboseJsonRaw | null;
    const text = (raw?.text || "").replace(/\s+/g, " ").trim();
    if (isSuspiciousWhisperTranscript(text, contextPrompt)) {
      logWarn("groq_whisper.fallback_to_azure", {
        reason: "suspicious_or_empty_transcript",
        model,
      });
      return null;
    }

    const words: WhisperWordTimestamp[] = (raw?.words ?? [])
      .filter(
        (w): w is { word: string; start: number; end: number } =>
          typeof w?.word === "string" &&
          w.word.trim().length > 0 &&
          typeof w?.start === "number" &&
          Number.isFinite(w.start) &&
          typeof w?.end === "number" &&
          Number.isFinite(w.end)
      )
      .map((w) => ({
        word: w.word.trim(),
        start: w.start,
        end: w.end,
      }));

    return { text, words, model };
  } catch (err) {
    const isAbort =
      controller.signal.aborted ||
      options?.signal?.aborted ||
      (err instanceof Error &&
        (err.name === "AbortError" || err.name === "TimeoutError"));
    logWarn("groq_whisper.fallback_to_azure", {
      reason: isAbort ? "timeout" : "network_error",
      model,
    });
    return null;
  } finally {
    clearTimeout(timer);
  }
}
