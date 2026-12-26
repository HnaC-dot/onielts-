import "server-only";
import { logError } from "./logger";
import {
  alignWhisperTranscriptToChunks,
  isGroqWhisperConfigured,
  transcribeWithGroqWhisper,
} from "./groq-whisper";
import type { WordPronunciationToken } from "./speaking.types";

const DEFAULT_FEMALE_VOICE = "en-GB-SoniaNeural";
const DEFAULT_ASSESSMENT_LOCALE = "en-US";
const MAX_TTS_CHARS = 2500;
// Azure Speech REST API short-audio limit is 30s — keep chunks strictly <= 28s (MASTER-028).
const CHUNK_TARGET_SECONDS = 24;
const MAX_SINGLE_REQUEST_SECONDS = 28;
const CHUNK_SEARCH_MIN_SECONDS = 18;
const CHUNK_SEARCH_MAX_SECONDS = 27;
const AZURE_TIMEOUT_MS = 25_000;

export class AzureSpeechProviderError extends Error {
  readonly kind: "provider_error" | "timeout";
  readonly httpStatus?: number;
  readonly status = 503;

  constructor(
    kind: "provider_error" | "timeout",
    message: string,
    httpStatus?: number
  ) {
    super(message);
    this.name = "AzureSpeechProviderError";
    this.kind = kind;
    this.httpStatus = httpStatus;
  }
}

export type AzurePronunciationResult =
  | { status: "ok"; assessment: AzurePronunciationAssessment }
  | { status: "no_speech" }
  | { status: "unconfigured" }
  | { status: "invalid_audio" }
  | { status: "provider_error"; httpStatus?: number; reason: string }
  | { status: "timeout"; reason: string };

export interface AzurePhonemeScore {
  phoneme: string;
  accuracyScore: number;
}

export interface AzurePronunciationAssessment {
  transcript: string;
  accuracyScore: number; // 0..100
  fluencyScore: number; // 0..100
  prosodyScore: number | null; // 0..100
  completenessScore: number; // 0..100
  pronScore: number; // 0..100
  pronunciationBand: number; // 0.0..9.0 in 0.5 increments
  words: WordPronunciationToken[];
  weakSummary: string[];
  locale: string;
}

export function getAzureSpeechConfig(): {
  key: string;
  region: string;
  femaleVoice: string;
  assessmentLocale: string;
} | null {
  const key = process.env.AZURE_SPEECH_KEY?.trim() || "";
  const region = process.env.AZURE_SPEECH_REGION?.trim() || "";
  if (!key || !region) return null;
  return {
    key,
    region,
    femaleVoice: process.env.AZURE_SPEECH_TTS_VOICE_FEMALE?.trim() || DEFAULT_FEMALE_VOICE,
    assessmentLocale:
      process.env.AZURE_SPEECH_LOCALE?.trim() || DEFAULT_ASSESSMENT_LOCALE,
  };
}

export function isAzureSpeechConfigured(): boolean {
  return getAzureSpeechConfig() !== null;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Strips markdown bullets/bold markers so Neural TTS reads natural IELTS English.
 */
export function prepareTtsPlainText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\\?\*+/g, "")
    .replace(/^[•\-–—]\s+/gm, "")
    .replace(/\n+/g, ". ")
    .replace(/\s*\.\s*\./g, ".")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TTS_CHARS);
}

/**
 * Synthesizes crisp British English Neural Female speech (`en-GB-SoniaNeural` by default)
 * as MP3 via Azure AI Speech REST TTS.
 */
export async function synthesizeAzureSpeechMp3(rawText: string): Promise<Buffer> {
  const cfg = getAzureSpeechConfig();
  if (!cfg) {
    throw new Error("Azure Speech chưa được cấu hình (AZURE_SPEECH_KEY / AZURE_SPEECH_REGION).");
  }

  const text = prepareTtsPlainText(rawText);
  if (!text) {
    throw new Error("Nội dung cần đọc không được để trống.");
  }

  const voiceLang = cfg.femaleVoice.split("-").slice(0, 2).join("-") || "en-GB";
  const ssml = `<speak version="1.0" xml:lang="${escapeXml(voiceLang)}"><voice name="${escapeXml(cfg.femaleVoice)}"><prosody rate="0%">${escapeXml(text)}</prosody></voice></speak>`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AZURE_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://${encodeURIComponent(cfg.region)}.tts.speech.microsoft.com/cognitiveservices/v1`,
      {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": cfg.key,
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
          "User-Agent": "onielts-speaking-tts",
        },
        body: ssml,
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(
        `Azure TTS thất bại (HTTP ${res.status})${errBody ? `: ${errBody.slice(0, 140)}` : ""}`
      );
    }

    return Buffer.from(await res.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================================
// WAV PARSING & SILENCE-AWARE CHUNKING (> 52s Part 2 support for REST API)
// ============================================================================

interface ParsedWav {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcmData: Buffer;
}

export function parsePcmWav(buffer: Buffer): ParsedWav | null {
  if (buffer.length < 44) return null;
  if (
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return null;
  }

  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let pcmData: Buffer | null = null;

  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(buffer.length, dataStart + chunkSize);

    if (chunkId === "fmt " && dataEnd - dataStart >= 16) {
      audioFormat = buffer.readUInt16LE(dataStart);
      numChannels = buffer.readUInt16LE(dataStart + 2);
      sampleRate = buffer.readUInt32LE(dataStart + 4);
      bitsPerSample = buffer.readUInt16LE(dataStart + 14);
    } else if (chunkId === "data") {
      pcmData = buffer.subarray(dataStart, dataEnd);
      break;
    }

    // Chunks are word-aligned
    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  // Only accept uncompressed 16-bit mono PCM at 8kHz or 16kHz (standard Azure REST PCM)
  if (
    audioFormat !== 1 ||
    numChannels !== 1 ||
    bitsPerSample !== 16 ||
    (sampleRate !== 16000 && sampleRate !== 8000) ||
    !pcmData ||
    pcmData.length < sampleRate // < 0.5s
  ) {
    return null;
  }

  return { sampleRate, numChannels, bitsPerSample, pcmData };
}

export function wrapPcmAsWav(pcm: Buffer, sampleRate: number): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * 2;
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16); // PCM fmt size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(2, 32); // Block align
  header.writeUInt16LE(16, 34); // Bits per sample
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export interface WavSilenceChunk {
  buffer: Buffer;
  startSec: number;
  endSec: number;
}

/**
 * Splits mono 16-bit PCM WAV into <= 28s chunks at low-energy silence valleys
 * and returns exact [startSec, endSec] time bounds so external word-timestamped
 * transcripts (e.g. Whisper) can be aligned 1-to-1 with each chunk.
 */
export function splitWavIntoSilenceChunksWithRanges(
  wav: ParsedWav
): WavSilenceChunk[] {
  const bytesPerSecond = wav.sampleRate * 2;
  const totalSeconds = wav.pcmData.length / bytesPerSecond;
  if (totalSeconds <= MAX_SINGLE_REQUEST_SECONDS) {
    return [
      {
        buffer: wrapPcmAsWav(wav.pcmData, wav.sampleRate),
        startSec: 0,
        endSec: totalSeconds,
      },
    ];
  }

  const chunks: WavSilenceChunk[] = [];
  let cursor = 0;
  const totalBytes = wav.pcmData.length;
  const windowSamples = Math.max(1, Math.round(wav.sampleRate * 0.15)); // 150ms RMS window
  const windowBytes = windowSamples * 2;

  while (cursor < totalBytes) {
    const remainingBytes = totalBytes - cursor;
    if (remainingBytes <= MAX_SINGLE_REQUEST_SECONDS * bytesPerSecond) {
      chunks.push({
        buffer: wrapPcmAsWav(wav.pcmData.subarray(cursor), wav.sampleRate),
        startSec: cursor / bytesPerSecond,
        endSec: totalBytes / bytesPerSecond,
      });
      break;
    }

    // Search for the quietest pause between [18s, 27s] from cursor (always <= 28s)
    const searchStart = cursor + Math.round(CHUNK_SEARCH_MIN_SECONDS * bytesPerSecond);
    const searchEnd = Math.min(
      totalBytes - windowBytes,
      cursor + Math.round(CHUNK_SEARCH_MAX_SECONDS * bytesPerSecond)
    );
    let bestSplit = cursor + Math.round(CHUNK_TARGET_SECONDS * bytesPerSecond);
    let minEnergy = Number.POSITIVE_INFINITY;

    const stepBytes = Math.max(2, Math.round(wav.sampleRate * 0.05) * 2); // 50ms stride
    for (let pos = searchStart; pos < searchEnd; pos += stepBytes) {
      let energy = 0;
      for (let i = 0; i < windowBytes; i += 4) {
        const sample = wav.pcmData.readInt16LE(pos + i);
        energy += sample * sample;
      }
      if (energy < minEnergy) {
        minEnergy = energy;
        bestSplit = pos + Math.floor(windowBytes / 2);
      }
    }

    // Align to 2-byte sample boundary
    bestSplit = bestSplit - (bestSplit % 2);
    if (bestSplit <= cursor) {
      bestSplit = Math.min(totalBytes, cursor + Math.round(CHUNK_TARGET_SECONDS * bytesPerSecond));
      bestSplit = bestSplit - (bestSplit % 2);
    }

    chunks.push({
      buffer: wrapPcmAsWav(wav.pcmData.subarray(cursor, bestSplit), wav.sampleRate),
      startSec: cursor / bytesPerSecond,
      endSec: bestSplit / bytesPerSecond,
    });
    cursor = bestSplit;
  }

  return chunks;
}

/**
 * Splits mono 16-bit PCM WAV into <= 28s chunks at low-energy silence valleys
 * so long IELTS Part 2 answers (up to 150-180s) strictly respect Azure Speech REST's 30s cap.
 */
export function splitWavIntoSilenceChunks(wav: ParsedWav): Buffer[] {
  return splitWavIntoSilenceChunksWithRanges(wav).map((c) => c.buffer);
}

// ============================================================================
// AZURE PRONUNCIATION ASSESSMENT (UNSCRIPTED IELTS SPEAKING)
// ============================================================================

interface AzurePhonemeRaw {
  Phoneme?: string;
  AccuracyScore?: number;
}

interface AzureWordRaw {
  Word?: string;
  AccuracyScore?: number;
  ErrorType?: string;
  Phonemes?: AzurePhonemeRaw[];
}

interface AzureNBestRaw {
  Display?: string;
  Lexical?: string;
  AccuracyScore?: number;
  FluencyScore?: number;
  ProsodyScore?: number;
  CompletenessScore?: number;
  PronScore?: number;
  Words?: AzureWordRaw[];
}

interface AzureSttResponseRaw {
  RecognitionStatus?: string;
  DisplayText?: string;
  NBest?: AzureNBestRaw[];
}

function normalizeErrorType(
  raw?: string
): WordPronunciationToken["errorType"] {
  const lower = (raw || "").toLowerCase();
  if (lower === "mispronunciation") return "mispronunciation";
  if (lower === "omission") return "omission";
  if (lower === "insertion") return "insertion";
  return "none";
}

function buildVietnameseWordFeedback(
  word: string,
  score: number,
  errorType: WordPronunciationToken["errorType"],
  phonemes: AzurePhonemeScore[]
): string {
  const weakPhonemes = phonemes
    .filter((p) => p.accuracyScore < 72 && p.phoneme.trim())
    .sort((a, b) => a.accuracyScore - b.accuracyScore)
    .slice(0, 3)
    .map((p) => `/${p.phoneme}/`);

  if (errorType === "omission") {
    return `Từ "${word}" bị đọc lướt hoặc bỏ sót âm. Hãy đọc rõ đầy đủ các âm tiết.`;
  }
  if (errorType === "insertion") {
    return `Từ "${word}" có âm thừa so với phát âm chuẩn (${score}/100).`;
  }
  if (score >= 85) {
    return `Phát âm rõ ràng, chính xác (${score}/100).`;
  }
  if (score >= 70) {
    return weakPhonemes.length > 0
      ? `Phát âm khá rõ (${score}/100), chú ý làm nét hơn âm ${weakPhonemes.join(", ")}.`
      : `Phát âm khá rõ (${score}/100), chú ý giữ rõ âm cuối và trọng âm từ.`;
  }
  if (weakPhonemes.length > 0) {
    return `Cần luyện lại âm ${weakPhonemes.join(", ")} trong từ "${word}" (điểm ${score}/100). Bấm biểu tượng loa để nghe và lặp lại.`;
  }
  return `Từ "${word}" chưa rõ âm vị (${score}/100). Bấm biểu tượng loa để nghe phát âm chuẩn và đọc chậm lại.`;
}

/**
 * Maps Azure Speech Pronunciation Score (0..100) to an IELTS Speaking Pronunciation Band (0.0..9.0, 0.5 step).
 * Opens the full 0.0..9.0 range (removes legacy 3.5 floor and 8.5 cap — MASTER-032).
 */
export function azureScoreToIeltsBand(pronScore: number): number {
  const clamped = Math.max(0, Math.min(100, pronScore));
  if (clamped >= 96) return 9.0;
  if (clamped >= 91) return 8.5;
  if (clamped >= 86) return 8.0;
  if (clamped >= 80) return 7.5;
  if (clamped >= 74) return 7.0;
  if (clamped >= 67) return 6.5;
  if (clamped >= 59) return 6.0;
  if (clamped >= 51) return 5.5;
  if (clamped >= 43) return 5.0;
  if (clamped >= 34) return 4.5;
  if (clamped >= 25) return 4.0;
  if (clamped >= 18) return 3.5;
  if (clamped >= 12) return 3.0;
  if (clamped >= 7) return 2.5;
  if (clamped >= 3) return 2.0;
  if (clamped > 0) return 1.0;
  return 0.0;
}

type ChunkOutcome =
  | { status: "ok"; nbest: AzureNBestRaw }
  | { status: "no_speech" }
  | { status: "provider_error"; httpStatus?: number; reason: string }
  | { status: "timeout"; reason: string };

export interface AzurePronunciationOptions {
  /** Single reference text (used when audio fits in 1 chunk, or read-aloud mode). */
  referenceText?: string;
  /** Per-chunk reference texts aligned 1:1 with splitWavIntoSilenceChunksWithRanges. */
  referenceChunks?: string[];
  /** Override Azure EnableMiscue (default: true when referenceText is provided; false recommended for ASR-guided unscripted speaking). */
  enableMiscue?: boolean;
  /** Optional display transcript from Pass-1 ASR (e.g. Whisper) to preserve natural punctuation/casing. */
  overrideTranscript?: string;
  /** Optional IELTS question prompt used as Pass-1 Whisper topic context when GROQ_API_KEY is configured. */
  questionPrompt?: string;
}

async function callAzurePronunciationChunkOnce(
  wavChunk: Buffer,
  sampleRate: number,
  cfg: NonNullable<ReturnType<typeof getAzureSpeechConfig>>,
  referenceText = "",
  signal?: AbortSignal,
  enableMiscue?: boolean
): Promise<ChunkOutcome> {
  const cleanReference = referenceText.trim();
  const paConfig = {
    ReferenceText: cleanReference,
    GradingSystem: "HundredMark",
    Granularity: "Phoneme",
    Dimension: "Comprehensive",
    PhonemeAlphabet: "IPA",
    EnableMiscue:
      typeof enableMiscue === "boolean"
        ? enableMiscue && Boolean(cleanReference)
        : Boolean(cleanReference),
    EnableProsodyAssessment: true,
  };
  const paHeader = Buffer.from(JSON.stringify(paConfig)).toString("base64");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AZURE_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://${encodeURIComponent(cfg.region)}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=${encodeURIComponent(cfg.assessmentLocale)}&format=detailed`,
      {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": cfg.key,
          "Content-Type": `audio/wav; codecs=audio/pcm; samplerate=${sampleRate}`,
          "Pronunciation-Assessment": paHeader,
          Accept: "application/json",
        },
        body: new Uint8Array(wavChunk),
        signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
      }
    );

    if (!res.ok) {
      return {
        status: "provider_error",
        httpStatus: res.status,
        reason: `Azure STT HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as AzureSttResponseRaw;
    if (
      data.RecognitionStatus === "NoMatch" ||
      data.RecognitionStatus === "InitialSilenceTimeout" ||
      data.RecognitionStatus === "BabbleTimeout"
    ) {
      return { status: "no_speech" };
    }
    if (data.RecognitionStatus !== "Success" || !data.NBest?.[0]) {
      return {
        status: "provider_error",
        reason: `Unexpected RecognitionStatus: ${String(data.RecognitionStatus ?? "empty")}`,
      };
    }
    return { status: "ok", nbest: data.NBest[0] };
  } catch (err) {
    const isAbort =
      controller.signal.aborted ||
      signal?.aborted ||
      (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError"));
    if (isAbort) {
      return { status: "timeout", reason: "Azure STT request timed out" };
    }
    return {
      status: "provider_error",
      reason: err instanceof Error ? err.message : "Azure STT network error",
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callAzurePronunciationChunk(
  wavChunk: Buffer,
  sampleRate: number,
  cfg: NonNullable<ReturnType<typeof getAzureSpeechConfig>>,
  referenceText = "",
  signal?: AbortSignal,
  enableMiscue?: boolean
): Promise<ChunkOutcome> {
  const first = await callAzurePronunciationChunkOnce(
    wavChunk,
    sampleRate,
    cfg,
    referenceText,
    signal,
    enableMiscue
  );
  const retryable =
    first.status === "timeout" ||
    (first.status === "provider_error" &&
      (first.httpStatus === undefined || first.httpStatus === 429 || first.httpStatus >= 500));
  if (!retryable || signal?.aborted) {
    return first;
  }
  await new Promise((r) => setTimeout(r, 400));
  if (signal?.aborted) return first;
  return callAzurePronunciationChunkOnce(
    wavChunk,
    sampleRate,
    cfg,
    referenceText,
    signal,
    enableMiscue
  );
}

/**
 * Evaluates an IELTS Speaking WAV recording via Azure AI Speech Pronunciation Assessment
 * returning a structured discriminated union distinguishing `no_speech` from `provider_error`/`timeout`.
 * Fails closed if ANY chunk fails with a provider/timeout error so partial transcripts are never graded (MASTER-028/029).
 */
export async function assessPronunciationWithAzureDetailed(
  audioBuffer: Buffer,
  referenceOrOptions?: string | AzurePronunciationOptions,
  signal?: AbortSignal
): Promise<AzurePronunciationResult> {
  const cfg = getAzureSpeechConfig();
  if (!cfg) return { status: "unconfigured" };

  const parsed = parsePcmWav(audioBuffer);
  if (!parsed) return { status: "invalid_audio" };

  const opts: AzurePronunciationOptions =
    typeof referenceOrOptions === "string"
      ? { referenceText: referenceOrOptions }
      : referenceOrOptions ?? {};

  const cleanReference = opts.referenceText?.trim() || "";
  const wavChunks = splitWavIntoSilenceChunksWithRanges(parsed);

  let effectiveRefChunks: string[] | null =
    Array.isArray(opts.referenceChunks) &&
    opts.referenceChunks.length === wavChunks.length
      ? opts.referenceChunks
      : null;
  let effectiveEnableMiscue = opts.enableMiscue;
  let effectiveOverrideTranscript = opts.overrideTranscript?.trim() || "";

  // 2-pass Speaking pipeline: when unscripted and GROQ_API_KEY is configured,
  // run Pass 1 (Groq Whisper with IELTS question context) to get an accurate transcript,
  // then align it 1-to-1 to Azure chunks for guided phoneme-level Pronunciation Assessment.
  // Fails open to standard unscripted Azure STT if Groq is unconfigured, slow, or rate-limited.
  if (!cleanReference && !effectiveRefChunks && isGroqWhisperConfigured()) {
    const whisperResult = await transcribeWithGroqWhisper(audioBuffer, {
      questionPrompt: opts.questionPrompt,
      signal,
    });
    if (whisperResult) {
      const aligned = alignWhisperTranscriptToChunks(wavChunks, whisperResult);
      if (aligned && aligned.length === wavChunks.length) {
        effectiveRefChunks = aligned;
        if (typeof effectiveEnableMiscue !== "boolean") {
          effectiveEnableMiscue = false;
        }
        if (!effectiveOverrideTranscript) {
          effectiveOverrideTranscript = whisperResult.text;
        }
      }
    }
  }

  const hasPerChunkRefs =
    Array.isArray(effectiveRefChunks) &&
    effectiveRefChunks.length === wavChunks.length;

  const chunkResults = await Promise.all(
    wavChunks.map((chunk, idx) => {
      const chunkRef = hasPerChunkRefs
        ? (effectiveRefChunks![idx] || "").trim()
        : cleanReference;
      return callAzurePronunciationChunk(
        chunk.buffer,
        parsed.sampleRate,
        cfg,
        chunkRef,
        signal,
        effectiveEnableMiscue
      );
    })
  );

  // Fail closed on ANY chunk provider error or timeout (never silently drop chunks!)
  const failedChunk = chunkResults.find(
    (r): r is Extract<ChunkOutcome, { status: "provider_error" | "timeout" }> =>
      r.status === "provider_error" || r.status === "timeout"
  );
  if (failedChunk) {
    logError(
      "azure_speech.chunk_failed",
      new AzureSpeechProviderError(
        failedChunk.status,
        failedChunk.reason,
        failedChunk.status === "provider_error" ? failedChunk.httpStatus : undefined
      ),
      {
        chunkCount: wavChunks.length,
        kind: failedChunk.status,
        httpStatus: failedChunk.status === "provider_error" ? failedChunk.httpStatus ?? null : null,
      }
    );
    return failedChunk;
  }

  const validResults = chunkResults
    .filter((r): r is Extract<ChunkOutcome, { status: "ok" }> => r.status === "ok")
    .map((r) => r.nbest);
  if (validResults.length === 0) return { status: "no_speech" };

  const transcripts: string[] = [];
  const words: WordPronunciationToken[] = [];
  let totalWeight = 0;
  let accSum = 0;
  let fluSum = 0;
  let proSum = 0;
  let proWeight = 0;
  let compSum = 0;
  let pronSum = 0;

  for (const nbest of validResults) {
    const display = (nbest.Display || nbest.Lexical || "").trim();
    if (display) transcripts.push(display);

    const rawWords = nbest.Words ?? [];
    const weight = Math.max(1, rawWords.length);
    totalWeight += weight;

    accSum += (nbest.AccuracyScore ?? 0) * weight;
    fluSum += (nbest.FluencyScore ?? 0) * weight;
    compSum += (nbest.CompletenessScore ?? 100) * weight;
    pronSum += (nbest.PronScore ?? nbest.AccuracyScore ?? 0) * weight;
    if (typeof nbest.ProsodyScore === "number" && Number.isFinite(nbest.ProsodyScore)) {
      proSum += nbest.ProsodyScore * weight;
      proWeight += weight;
    }

    for (const rw of rawWords) {
      const wordText = (rw.Word || "").trim();
      if (!wordText) continue;
      const score = Math.min(100, Math.max(0, Math.round(rw.AccuracyScore ?? 0)));
      const errorType = normalizeErrorType(rw.ErrorType);
      const phonemes: AzurePhonemeScore[] = (rw.Phonemes ?? [])
        .filter((p) => typeof p.Phoneme === "string" && p.Phoneme.trim().length > 0)
        .map((p) => ({
          phoneme: p.Phoneme!.trim(),
          accuracyScore: Math.round(p.AccuracyScore ?? score),
        }));
      const ipa = phonemes.length > 0 ? `/${phonemes.map((p) => p.phoneme).join("")}/` : undefined;

      words.push({
        word: wordText,
        accuracyScore: score,
        ipa,
        errorType,
        feedback: buildVietnameseWordFeedback(wordText, score, errorType, phonemes),
      });
    }
  }

  const azureTranscript = transcripts.join(" ").replace(/\s+/g, " ").trim();
  const transcript = (effectiveOverrideTranscript || azureTranscript).trim();
  const hasAnyReference = Boolean(
    cleanReference || (hasPerChunkRefs && effectiveRefChunks!.some((r) => r.trim().length > 0))
  );
  const minWords = hasAnyReference ? 1 : 2;
  if (!transcript || words.length < minWords) return { status: "no_speech" };

  const accuracyScore = Math.round(accSum / totalWeight);
  const fluencyScore = Math.round(fluSum / totalWeight);
  const prosodyScore = proWeight > 0 ? Math.round(proSum / proWeight) : null;
  const completenessScore = Math.round(compSum / totalWeight);
  const pronScore = Math.round(pronSum / totalWeight);

  // Calibrate IELTS Pronunciation Band purely from acoustic pronunciation metrics
  // (accuracy + prosody) without double-counting Fluency & Coherence (MASTER-032).
  const composite =
    prosodyScore !== null
      ? accuracyScore * 0.65 + prosodyScore * 0.35
      : accuracyScore;
  const pronunciationBand = azureScoreToIeltsBand(composite);

  const weakSummary = words
    .filter((w) => w.accuracyScore < 75 || (w.errorType && w.errorType !== "none"))
    .sort((a, b) => a.accuracyScore - b.accuracyScore)
    .slice(0, 8)
    .map((w) => `${w.word} (${w.accuracyScore}/100${w.ipa ? ` ${w.ipa}` : ""})`);

  return {
    status: "ok",
    assessment: {
      transcript,
      accuracyScore,
      fluencyScore,
      prosodyScore,
      completenessScore,
      pronScore,
      pronunciationBand,
      words,
      weakSummary,
      locale: cfg.assessmentLocale,
    },
  };
}

/**
 * Evaluates an IELTS Speaking WAV recording via Azure AI Speech Pronunciation Assessment.
 * - Returns `AzurePronunciationAssessment` on success.
 * - Returns `null` ONLY on genuine `no_speech`, `invalid_audio`, or `unconfigured`.
 * - Throws `AzureSpeechProviderError` (HTTP 503) on Azure outage/5xx/429/401/timeout so callers
 *   never misclassify provider outages as learner microphone errors (MASTER-029).
 */
export async function assessPronunciationWithAzure(
  audioBuffer: Buffer,
  referenceOrOptions?: string | AzurePronunciationOptions,
  signal?: AbortSignal
): Promise<AzurePronunciationAssessment | null> {
  const outcome = await assessPronunciationWithAzureDetailed(
    audioBuffer,
    referenceOrOptions,
    signal
  );
  if (outcome.status === "ok") return outcome.assessment;
  if (outcome.status === "provider_error" || outcome.status === "timeout") {
    throw new AzureSpeechProviderError(
      outcome.status,
      outcome.reason,
      outcome.status === "provider_error" ? outcome.httpStatus : undefined
    );
  }
  return null;
}
